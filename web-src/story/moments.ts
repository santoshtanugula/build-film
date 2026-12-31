/** Picks the turning points of a project and puts them in plain words. Every number in them is counted. */
import { DAY, dayOf, group, yearOf, type Project, type Week } from "./project";

export interface Moment {
  kind: string;
  at: number;
  when: string;
  head: string;
  text: string;
  /** Whose faces to show. */
  who: string[];
}

const number = (n: number) => n.toLocaleString("en");
const some = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const dayText = (at: number) => new Date(at).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthText = (at: number) => new Date(at).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });

/** "3 weeks": as people say it, rounded down. */
export function span(ms: number): string {
  const days = Math.max(1, Math.floor(ms / DAY));
  if (days < 21) return some(days, "day");
  if (days < 60) return some(Math.floor(days / 7), "week");
  if (days < 730) return some(Math.floor(days / 30.44), "month");
  return some(Math.floor(days / 365.25), "year");
}

const tally = (weeks: readonly Week[]) => {
  const own = new Map<string, number>();
  for (const week of weeks) own.set(week.who, (own.get(week.who) ?? 0) + week.changes);
  return [...own].toSorted((a, b) => b[1] - a[1]);
};

export function momentsOf(project: Project, most = 5): { start: Moment; middle: Moment[] } {
  const { name, year, weeks, start, joined, busiest, quietYear, silence, versions, newcomers } = project;
  const accounts = new Set(project.people.filter((person) => person.account).map((person) => person.name));
  /** Only names of accounts are shown. */
  const at = (who: string) => (accounts.has(who) ? `@${who}` : "one person");
  const At = (who: string) => at(who).replace(/^o(?=ne person$)/, "O");
  const found: Array<Moment & { worth: number }> = [];
  const add = (worth: number, kind: string, time: number, when: string, head: string, text: string, who: Array<string | null> = []) =>
    found.push({ worth, kind, at: time, when, head, text, who: who.filter((one) => one !== null) });

  if (joined && accounts.has(joined.who))
    add(100, "joined", joined.at, dayText(joined.at), `${At(joined.who)} joins in`, `${span(joined.at - start.at)} in, the first change by someone else.`, [joined.who]);

  if (busiest && busiest.changes >= 5) {
    const { who, own, changes, people } = busiest;
    // One person's day, or everybody's.
    const shared = own < changes * 0.4 && people.length > 2;
    const whose = shared ? `${number(people.length)} people have a hand in it.` : !who ? "" : own === changes ? `${At(who)} makes them all.` : `${At(who)} makes ${number(own)} of them.`;
    add(90, "busiest", busiest.at + DAY / 2, dayText(busiest.at), `${number(changes)} changes in a single day`, `The busiest day ${year ? `of ${year}` : "ever"}. ${whose}`.trim(), shared ? people : [who]);
  }

  if (!busiest) {
    // Too much to read day by day. GitHub's weeks count the hundred busiest people, so it is at least this much.
    const top = [...group(weeks, (week) => week.at)].map(([time, list]) => ({ time, list, sum: list.reduce((sum, week) => sum + week.changes, 0) })).toSorted((a, b) => b.sum - a.sum)[0];
    if (top && top.sum >= 100) {
      const who = tally(top.list).map(([one]) => one);
      add(88, "busiest", top.time + 3 * DAY, monthText(top.time), `More than ${number(Math.floor((top.sum - 1) / 10) * 10)} changes in one week`, `At least ${some(who.length, "person", "people")} at work.`, who);
    }
  }

  const first = versions[0];
  if (!year && first && first.at > start.at)
    add(70, "version", first.at, dayText(first.at), "The first release", `Version ${first.name}, ${span(first.at - start.at)} after the first line.`);
  for (const [i, version] of versions.entries()) {
    if (!year && i === 0) continue;
    const last = i === versions.length - 1;
    const big = version.name.replace(/(?:\.0)+$/, "") || version.name;
    add(last ? 80 : 45, "version", version.at, dayText(version.at), `Version ${big} is out`, year ? `The big release of ${year}.` : `${span(version.at - start.at)} after the start.`);
  }

  if (!year) {
    // Who makes most of a year's changes, and who takes over from them.
    const years = group(weeks, (week) => yearOf(week.at));
    const leads = [...years].toSorted((a, b) => a[0] - b[0]).map(([y, list]) => ({ y, who: tally(list)[0]! }));
    const long = new Map<string, number>();
    for (const { who } of leads) long.set(who[0], (long.get(who[0]) ?? 0) + who[1]);
    const seen = new Set(leads.slice(0, 1).map(({ who }) => who[0]));
    const turns = leads.flatMap(({ y, who }, i) => {
      if (!i || seen.has(who[0]) || who[1] < 10) return [];
      seen.add(who[0]);
      return [{ y, who: who[0], from: leads[i - 1]!.who[0], weight: long.get(who[0])! }];
    });
    for (const [i, turn] of turns.toSorted((a, b) => b.weight - a.weight).slice(0, 2).entries()) {
      const top = tally(years.get(turn.y)!);
      const all = top.reduce((sum, [, n]) => sum + n, 0);
      if (top[0]![1] < all / 4 || top[0]![1] === top[1]?.[1]) continue;
      const firstWeek = Math.min(...weeks.filter((week) => week.who === turn.who && yearOf(week.at) === turn.y).map((week) => week.at));
      if (accounts.has(turn.who)) add(i ? 60 : 88, "lead", Math.max(firstWeek, Date.UTC(turn.y, 0, 2)), String(turn.y), `${At(turn.who)} takes the lead`, `The most changes of anyone in ${turn.y}.`, [turn.who]);
    }
  } else {
    const top = project.people[0];
    if (top && accounts.has(top.name) && project.people.length > 2 && top.changes > project.people[1]!.changes)
      add(65, "lead", Date.UTC(year, 6, 1), String(year), `${At(top.name)} leads the year`, `${some(top.changes, "change")} in ${year}, more than anyone else.`, [top.name]);
    if (newcomers.length) {
      const firsts = newcomers.map((who) => Math.min(...weeks.filter((week) => week.who === who).map((week) => week.at))).toSorted((a, b) => a - b);
      const when = firsts[Math.floor(firsts.length / 2)]!;
      add(95, "new", when, String(year), newcomers.length === 1 ? "One new face" : `${number(newcomers.length)} new faces`, newcomers.length === 1 ? `${At(newcomers[0]!)} makes a first change to ${name}.` : `People who had never changed ${name} before ${year}.`, newcomers);
    }
  }

  const quiet = silence && silence.to - silence.from;
  const whole = project.to - project.from;
  if (silence && quiet! >= (year ? 21 : 90) * DAY && quiet! > whole / 25) {
    const back = silence.who ? `Then ${at(silence.who)} brings it back.` : "Then it goes on.";
    add(quiet! > 180 * DAY ? 85 : 55, "silence", silence.to, monthText(silence.from), `Silence for ${span(quiet!)}`, `Not one change. ${back}`, [silence.who]);
  }
  if (quietYear && !(silence && quietYear.changes === 0 && yearOf(silence.from) <= quietYear.year && yearOf(silence.to) >= quietYear.year)) {
    const text = quietYear.changes ? `${some(quietYear.changes, "change")} in twelve months.` : "Nobody changes anything.";
    add(75, "quiet", Date.UTC(quietYear.year, 11, 20), String(quietYear.year), "The quietest year", `${text} But it isn't over.`);
  }

  const lines = [...group(project.lines, (week) => week.at)].map(([time, list]) => ({
    at: time,
    added: list.reduce((sum, week) => sum + week.added, 0),
    removed: list.reduce((sum, week) => sum + week.removed, 0),
  }));
  const rework = lines.toSorted((a, b) => Math.min(b.added, b.removed) - Math.min(a.added, a.removed))[0];
  // About as many out as in is the same code, tidied up or moved.
  const kept = rework && Math.min(rework.added, rework.removed) / Math.max(rework.added, rework.removed);
  if (rework && kept! < 0.85 && Math.min(rework.added, rework.removed) >= 1500)
    add(54, "rework", rework.at + 3 * DAY, monthText(rework.at), `${number(rework.removed)} old lines go out`, `${number(rework.added)} new ones come in. No other week swaps more.`);

  // The busiest month, when it stands out.
  if (project.complete) {
    const months = [...group(weeks, (week) => monthText(week.at))].toSorted((a, b) => b[1].length - a[1].length);
    if (months.length > 2 && months[0]![1].length >= 10) {
      const [month, list] = months[0]!;
      const helpers = new Set(list.map((week) => week.who)).size;
      add(50, "month", list[Math.floor(list.length / 2)]!.at, month, `${number(list.length)} changes in a month`, `${some(helpers, "person", "people")} at work. No other month ${year ? "this year " : ""}has more.`);
    }
    // Days in a row with a change, and round numbers.
    const days = [...new Set(weeks.map((week) => dayOf(week.at)))].toSorted((a, b) => a - b);
    let run = { from: 0, days: 0 };
    for (let i = 0, from = 0; i < days.length; i++) {
      if (i && days[i]! - days[i - 1]! !== DAY) from = i;
      if (i - from + 1 > run.days) run = { from: days[from]!, days: i - from + 1 };
    }
    if (run.days >= 4) {
      const own = weeks.filter((week) => dayOf(week.at) >= run.from && dayOf(week.at) < run.from + run.days * DAY);
      add(46, "streak", run.from + (run.days - 1) * DAY, dayText(run.from), `${run.days} days in a row`, `${some(own.length, "change")} without a day off. The longest run ${year ? `of ${year}` : "so far"}.`, new Set(own.map((week) => week.who)).size === 1 ? [own[0]!.who] : []);
    }
    const line = weeks.toSorted((a, b) => a.at - b.at);
    const round = [1000, 500, 100, 50].find((n) => project.changes >= n && line.length >= n);
    if (round && !year) add(40, "round", line[round - 1]!.at, dayText(line[round - 1]!.at), `Change number ${number(round)}`, `${At(line[round - 1]!.who)} makes it, ${span(line[round - 1]!.at - start.at)} in.`, [line[round - 1]!.who]);
    const order = [...group(weeks.toSorted((a, b) => a.at - b.at), (week) => week.who)].map(([who, list]) => ({ who, at: list[0]!.at }));
    const mark = [100, 50, 25, 10].find((n) => order.length >= n);
    if (mark && !year) add(72, "crowd", order[mark - 1]!.at, dayText(order[mark - 1]!.at), `${mark} people now`, `${span(order[mark - 1]!.at - start.at)} after one person started.`, order.slice(0, mark).map(({ who }) => who));
  }

  // With few people, the story is what they made.
  const few = project.people.length <= 3;
  if (few) {
    const same = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    // "Leela Cakes: a shop on one page. More words."
    const what = project.about.split(/[.;:!?](?:\s|$)| [-–—] /).map((part) => part.trim()).find((part) => part && same(part) !== same(name))?.replace(/^(.{12,90}?),.*$/, (whole, first: string) => (whole.length > 90 ? first : whole)) ?? "";
    if (!year && what.length >= 12 && what.length <= 90) add(78, "about", start.at + 1, "What it is", what, "");
    const seen = new Set<string>();
    for (const { at: time, title, nth } of project.made) {
      if (seen.has(title)) continue;
      seen.add(title);
      add(/^(?:add|new|introduce|create|build|show|let|make|launch|open|check|keep|warn|say|compare|export|preview|remember|see|choose|play|send|save|share|search|record|read|write|ask|tell|speak|draw)\b/i.test(title) ? 58 : 43, "made", time, dayText(time), title, `Change ${number(nth)} of ${number(project.changes)}.`, []);
    }
  }

  // The best ones, not two of a kind, spread over the time there was, in the order they happened.
  const middle: Moment[] = [];
  const left = found.filter((moment) => moment.at >= start.at);
  // A few people's work comes in bursts: what counts there is how far along it was, not when.
  const times = weeks.map((week) => week.at).toSorted((a, b) => a - b);
  const place = (time: number) => (few ? times.filter((one) => one <= time).length / times.length : (time - start.at) / whole);
  const worthNow = (moment: Moment & { worth: number }) =>
    middle.reduce((worth, other) => {
      const twin = other.kind !== moment.kind ? 0 : moment.kind === "version" ? 25 : moment.kind === "made" ? 6 : 200;
      return worth - twin - 30 * Math.max(0, 1 - Math.abs(place(other.at) - place(moment.at)) / 0.12);
    }, moment.worth);
  while (middle.length < most && left.length) {
    const best = left.reduce((a, b) => (worthNow(b) > worthNow(a) ? b : a));
    if (worthNow(best) < 0) break;
    left.splice(left.indexOf(best), 1);
    middle.push(best);
  }

  return {
    start: year
      ? { kind: "start", at: project.from, when: String(year), head: `${name} in ${year}`, text: [project.before ? `${number(project.before)} changes came before.` : "", start.who ? `${At(start.who)} makes the first one of the year.` : ""].filter(Boolean).join(" "), who: start.who ? [start.who] : [] }
      : { kind: "start", at: start.at, when: dayText(start.at), head: start.who ? `One person starts ${name}` : `${name} begins`, text: [start.who && accounts.has(start.who) && at(start.who), start.files && some(start.files, "file")].filter(Boolean).join(", with ").replace(/.$/, "$&."), who: start.who ? [start.who] : project.people.length === 1 ? [project.people[0]!.name] : [] },
    middle: middle.toSorted((a, b) => a.at - b.at),
  };
}

export function endingOf(project: Project): { head: string; text: string } {
  const { people, complete, year, name, changes, from, to, credit } = project;
  const crowd = people.length === 1 ? "One person" : complete || people.length < 20 ? some(people.length, "person", "people") : `More than ${number(Math.floor((people.length - 1) / 10) * 10)} people`;
  // Bringing work in is not making it: a tenth of what was made is enough to be named beside the people.
  const withAi = credit.ai + credit.withAi > 0 && credit.ai + credit.withAi >= (changes - credit.merges) / 10;
  const whose = !withAi ? crowd : people.length ? `${crowd} and AI` : "AI";
  const parts = [
    withAi && credit.ai && `${complete ? "" : "at least "}${number(credit.ai)} by AI`,
    withAi && credit.withAi && `${number(credit.withAi)} made with AI`,
    credit.bots >= changes / 10 && credit.bots && `${number(credit.bots)} by ${credit.bots === 1 ? "a bot" : "bots"}`,
    withAi && credit.merges && some(credit.merges, "merge"),
  ].filter(Boolean);
  const days = new Set(project.weeks.map((week) => dayOf(week.at))).size;
  const stars = !year && project.stars >= 10 ? ` ${number(project.stars)} stars.` : "";
  const time = year ? "" : complete && people.length <= 3 && days > 1 ? ` on ${some(days, "day")}` : ` in ${span(to - from)}`;
  return {
    head: `${whose} made ${year ? `${name}'s ${year}` : name}`,
    text: `${some(changes, "change")}${time}.${parts.length ? ` ${parts.join(", ").replace(/^a/, "A")}.` : ""}${stars}`,
  };
}
