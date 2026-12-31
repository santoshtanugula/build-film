/** Reads a public project from GitHub's own API, in the browser: no server, no account. Sixty requests an hour. */
import { busiestDay, creditOf, DAY, group, isAgent, isBot, longestSilence, madeWithAgent, plainTitle, yearOf, type Change, type Person, type Project, type Version, type Week } from "./project";

const API: string = import.meta.env.VITE_GITHUB ?? "https://api.github.com";
/** Up to here every change is read, a hundred a request. */
const READ_ALL = 1000;

export class GitHubError extends Error {
  constructor(
    readonly kind: "missing" | "limit" | "busy" | "empty" | "failed",
    /** When GitHub answers again. */
    readonly until = 0,
  ) {
    super(kind);
  }
}

interface Account {
  login: string;
  type: string;
  avatar_url: string;
}
interface CommitAnswer {
  sha: string;
  parents: unknown[];
  author: Account | null;
  commit: { message?: string; author: { name: string; date: string } | null; committer: { date: string } | null };
}
interface StatsAnswer {
  author: Account | null;
  weeks: Array<{ w: number; a: number; d: number; c: number }>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const iso = (at: number) => new Date(at).toISOString().replace(/\.\d+Z$/, "Z");

async function ask<T>(path: string, query: Record<string, string | number> = {}): Promise<{ body: T; last: number }> {
  const search = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
  for (let tries = 0; ; tries++) {
    const response = await fetch(`${API}/repos/${path}${search.size ? `?${search}` : ""}`, { headers: { accept: "application/vnd.github+json" } });
    // GitHub counts the numbers of a project nobody asked about lately first.
    if (response.status === 202) {
      if (tries >= 12) throw new GitHubError("busy");
      await wait(Math.min(5000, 1200 + tries * 500));
      continue;
    }
    if ((response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0")
      throw new GitHubError("limit", Number(response.headers.get("x-ratelimit-reset")) * 1000);
    if (response.status === 404 || response.status === 451) throw new GitHubError("missing");
    if (response.status === 409) throw new GitHubError("empty");
    if (!response.ok) throw new GitHubError("failed");
    const last = /[?&]page=(\d+)[^>]*>; rel="last"/.exec(response.headers.get("link") ?? "");
    return { body: (await response.json()) as T, last: last ? Number(last[1]) : 1 };
  }
}

export interface Reader {
  name: string;
  /** The year it started. */
  since: number;
  /** Years with a story of their own, latest first. */
  years: number[];
  read: (year: number | null) => Promise<Project>;
}

export async function openProject(repo: string, onProgress: (share: number) => void): Promise<Reader> {
  const people = new Map<string, Person>();
  const names = new Map<string, string>();
  const bots = new Set<string>();

  function account({ login, type, avatar_url }: Account, changes = 0): string | null {
    if (isBot(login, type)) {
      bots.add(login);
      return null;
    }
    const known = people.get(login);
    if (known) known.changes = Math.max(known.changes, changes);
    else people.set(login, { name: login, account: true, face: avatar_url, changes });
    return login;
  }
  function changeOf({ author, parents, commit }: CommitAnswer): Change {
    const at = Date.parse(commit.committer?.date ?? commit.author?.date ?? "");
    const name = commit.author?.name.trim() ?? "";
    let who = author ? account(author) : null;
    if (who) names.set(name, who);
    // Some people changed their address: their name still tells who it was. An address is never shown.
    else if (!author && name && !name.includes("@") && !isBot(name)) who = name;
    const machine = author ? isBot(author.login, author.type) : isBot(name);
    const title = commit.message ?? "";
    return { at, who, merge: parents.length > 1, machine, ai: machine ? isAgent(author?.login ?? "") || isAgent(name) : madeWithAgent(title), title };
  }
  /** Names without an account that belong to one after all, and people seen only here. */
  function settle(changes: Change[]): Change[] {
    for (const change of changes) {
      if (!change.who) continue;
      change.who = names.get(change.who) ?? change.who;
      if (!people.has(change.who)) people.set(change.who, { name: change.who, account: false, face: null, changes: 0 });
    }
    return changes;
  }
  const page = async (query: Record<string, string | number>) => {
    const { body, last } = await ask<CommitAnswer[]>(`${repo}/commits`, { per_page: 100, ...query });
    return { changes: body.map(changeOf), answers: body, last };
  };
  async function changesOf(query: Record<string, string | number>, most: number): Promise<Change[] | null> {
    const first = await page(query);
    if (first.last > most) return null;
    const rest = await Promise.all(Array.from({ length: first.last - 1 }, (_, i) => page({ ...query, page: i + 2 })));
    return settle([first, ...rest].flatMap(({ changes }) => changes));
  }
  const count = async (since: number, until: number) => {
    const { body, last } = await ask<CommitAnswer[]>(`${repo}/commits`, { per_page: 1, since: iso(since), until: iso(until - 1000) });
    return body.length ? last : 0;
  };

  const info = (await ask<{ name: string; full_name: string; description: string | null; stargazers_count: number }>(repo)).body;
  repo = info.full_name;
  onProgress(0.1);
  const [total, stats, everybody, tags] = await Promise.all([
    ask<CommitAnswer[]>(`${repo}/commits`, { per_page: 1 }).then(({ last }) => last),
    ask<StatsAnswer[]>(`${repo}/stats/contributors`).then(({ body }) => (Array.isArray(body) ? body : [])),
    ask<Array<Account & { contributions: number }>>(`${repo}/contributors`, { per_page: 100 }).then(async ({ body, last }) => [
      ...body,
      ...(await Promise.all(Array.from({ length: Math.min(last, 5) - 1 }, (_, i) => ask<typeof body>(`${repo}/contributors`, { per_page: 100, page: i + 2 })))).flatMap((own) => own.body),
    ]),
    ask<Array<{ name: string; commit: { sha: string } }>>(`${repo}/tags`, { per_page: 100 }).then(async ({ body, last }) => [
      ...body,
      ...(await Promise.all(Array.from({ length: Math.min(last, 5) - 1 }, (_, i) => ask<typeof body>(`${repo}/tags`, { per_page: 100, page: i + 2 })))).flatMap((own) => own.body),
    ]),
  ]);
  onProgress(0.4);
  for (const own of everybody) account(own, own.contributions);
  const agents = everybody.reduce((sum, own) => sum + (isBot(own.login, own.type) && isAgent(own.login) ? own.contributions : 0), 0);
  const ever = new Map(everybody.map((own) => [own.login, own.contributions]));
  const weeks: Week[] = stats.flatMap(({ author, weeks: own }) => {
    const who = author && account(author);
    return who ? own.filter((week) => week.c).map((week) => ({ at: week.w * 1000, who, changes: week.c, added: week.a, removed: week.d })) : [];
  });

  const all = total <= READ_ALL ? await changesOf({}, READ_ALL / 100) : null;
  onProgress(0.6);
  // The beginning: from the oldest page up, until a second person appears.
  const last = Math.ceil(total / 100);
  const oldest: Change[] = [];
  let start: Project["start"] | null = null;
  let joined: Project["joined"] = null;
  for (let n = last; n >= 1 && n > last - 4 && !joined; n--) {
    const { answers, changes } = await page({ page: n });
    settle(changes);
    oldest.push(...changes.toReversed());
    if (!start) {
      const files = await ask<{ tree: Array<{ type: string }>; truncated: boolean }>(`${repo}/git/trees/${answers.at(-1)!.sha}`, { recursive: 1 })
        .then(({ body }) => (body.truncated ? null : body.tree.filter((entry) => entry.type === "blob").length))
        .catch(() => null);
      start = { at: oldest[0]!.at, who: oldest[0]!.who, files };
    }
    const second = oldest.find((change) => change.who && start!.who && change.who !== start!.who);
    if (second) joined = { at: second.at, who: second.who! };
  }
  if (!start) throw new GitHubError("empty");
  if (all) {
    // A template laid down by a machine long before anyone began isn't the beginning.
    const line = all.toSorted((a, b) => a.at - b.at);
    let first = 0;
    while (line[first + 1] && line[first]!.machine && line[first + 1]!.at - line[first]!.at > 30 * DAY) first++;
    if (first) start = { at: line[first]!.at, who: line[first]!.who, files: null };
  }
  const told = all?.filter((change) => change.at >= start!.at) ?? null;
  onProgress(0.7);

  const numbered = tags.flatMap((tag) => {
    const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(tag.name);
    return match ? [{ name: tag.name.replace(/^v/, ""), sha: tag.commit.sha, parts: [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)] as const }] : [];
  }).toSorted((a, b) => a.parts[0] - b.parts[0] || a.parts[1] - b.parts[1] || a.parts[2] - b.parts[2]);
  // A major version is one with nothing after its first number. Years as versions say nothing.
  const majors = numbered.filter(({ parts }) => parts[0] >= 1 && parts[0] < 1000 && !parts[1] && !parts[2]);
  const wanted = [...new Set([numbered[0], majors[0], ...majors.slice(-2)])].filter((tag) => tag !== undefined);
  const versions: Version[] = (
    await Promise.all(wanted.map(async ({ name, sha }) => {
      const { body } = await ask<CommitAnswer>(`${repo}/commits/${sha}`);
      return { name, at: changeOf(body).at };
    }))
  ).toSorted((a, b) => a.at - b.at);
  onProgress(0.8);

  const weekly = new Map<number, number>();
  for (const week of weeks) weekly.set(week.at, (weekly.get(week.at) ?? 0) + week.changes);
  const now = Date.now();
  const thisYear = yearOf(now);

  /** The busiest day: read week by week, until no week left has as many changes as the best day. */
  async function busiest(): Promise<Project["busiest"]> {
    if (all) return busiestDay(all);
    let best: Project["busiest"] = null;
    let read = 0;
    for (const [at, changes] of [...weekly].toSorted((a, b) => b[1] - a[1])) {
      if (best && changes <= best.changes) return best;
      if (++read > 8) return null;
      const own = await changesOf({ since: iso(at), until: iso(at + 7 * DAY - 1000) }, 5);
      const day = own && busiestDay(own);
      if (day && (!best || day.changes > best.changes)) best = day;
    }
    return best;
  }

  async function quietYear(): Promise<Project["quietYear"]> {
    const years = new Map<number, number>();
    for (let year = yearOf(start!.at) + 1; year < thisYear; year++) years.set(year, 0);
    if (years.size < 4) return null;
    for (const [at, changes] of weekly) if (years.has(yearOf(at))) years.set(yearOf(at), years.get(yearOf(at))! + changes);
    const lowest = [...years].toSorted((a, b) => a[1] - b[1]).slice(0, 3);
    const exact = await Promise.all(lowest.map(async ([year]) => ({ year, changes: await count(Date.UTC(year, 0), Date.UTC(year + 1, 0)) })));
    return exact.toSorted((a, b) => a.changes - b.changes)[0]!;
  }

  async function silence(): Promise<Project["silence"]> {
    if (told) return longestSilence(told);
    const busy = [...weekly.keys()].toSorted((a, b) => a - b);
    let gap = [0, 0];
    for (let i = 1; i < busy.length; i++) if (busy[i]! - busy[i - 1]! > gap[1]! - gap[0]!) gap = [busy[i - 1]!, busy[i]!];
    if (gap[1]! - gap[0]! < 60 * DAY) return null;
    // Changes by people outside the first hundred may fill it: read what is there.
    const around = await changesOf({ since: iso(gap[0]!), until: iso(gap[1]! + 7 * DAY) }, 3);
    return around && longestSilence(around);
  }

  const lastPeople = () => [...people.values()].filter((person) => person.changes > 0).toSorted((a, b) => b.changes - a.changes);
  const tally = (changes: readonly Change[]) => {
    const own = new Map<string, number>();
    for (const { who } of changes) if (who) own.set(who, (own.get(who) ?? 0) + 1);
    return own;
  };
  const weeksOf = (changes: readonly Change[]): Week[] => changes.flatMap(({ at, who }) => (who ? [{ at, who, changes: 1, added: 0, removed: 0 }] : []));

  const madeIn = (changes: readonly Change[]) =>
    changes.toSorted((a, b) => a.at - b.at).flatMap(({ at, title, merge }, i) => {
      const plain = merge ? null : plainTitle(title ?? "");
      return plain ? [{ at, title: plain, nth: i + 1 }] : [];
    });
  const about = { name: info.name, about: info.description?.trim() ?? "", stars: info.stargazers_count ?? 0 };
  const active = new Set([...weekly.keys()].map(yearOf));
  return {
    name: info.name,
    since: yearOf(start.at),
    years: [thisYear, thisYear - 1].filter((year) => active.has(year) || all?.some((change) => yearOf(change.at) === year)),
    async read(year) {
      if (year === null) {
        const [day, quiet, gap] = await Promise.all([busiest(), quietYear(), silence()]);
        if (all) for (const [who, changes] of tally(all)) people.get(who)!.changes = Math.max(people.get(who)!.changes, changes);
        onProgress(1);
        const listed = lastPeople();
        return {
          ...about,
          year,
          from: start!.at,
          to: all ? Math.max(...all.map((change) => change.at)) : Math.min(now, Math.max(...weekly.keys()) + 7 * DAY - 1),
          changes: total,
          credit: all ? creditOf(all) : { ...creditOf([]), ai: agents },
          before: 0,
          people: listed,
          complete: all !== null,
          weeks: told ? weeksOf(told) : weeks,
          lines: weeks,
          start: start!,
          joined,
          busiest: day,
          quietYear: quiet,
          silence: gap,
          versions,
          made: madeIn(all ?? []),
          newcomers: [],
        };
      }
      const [from, to] = [Date.UTC(year, 0), Math.min(now, Date.UTC(year + 1, 0))];
      const own = all ? all.filter((change) => change.at >= from && change.at < to) : await changesOf({ since: iso(from), until: iso(to - 1000) }, 10);
      const before = all ? all.filter((change) => change.at < from).length : await count(0, from);
      onProgress(1);
      if (own && !own.length) throw new GitHubError("empty");
      const inYear = own ? weeksOf(own) : weeks.filter((week) => week.at >= from && week.at < to);
      const counts = own ? tally(own) : new Map([...group(inYear, (week) => week.who)].map(([who, list]) => [who, list.reduce((sum, week) => sum + week.changes, 0)]));
      const line = (own ?? []).toSorted((a, b) => a.at - b.at);
      return {
        ...about,
        year,
        from,
        to,
        changes: own ? own.length : await count(from, to),
        credit: creditOf(own ?? []),
        before,
        people: [...counts].map(([who, changes]) => ({ ...people.get(who)!, changes })).toSorted((a, b) => b.changes - a.changes),
        complete: own !== null,
        weeks: inYear,
        lines: weeks.filter((week) => week.at >= from && week.at < to),
        start: line[0] ? { at: line[0].at, who: line[0].who, files: null } : { at: from, who: null, files: null },
        joined: null,
        busiest: own ? busiestDay(own) : null,
        quietYear: null,
        silence: own ? longestSilence(own) : null,
        versions: versions.filter((version) => version.at >= from && version.at < to),
        made: madeIn(own ?? []),
        // As many changes ever as this year: the first one was this year too.
        newcomers: before === 0 ? [] : [...counts].filter(([who, changes]) => ever.has(who) && ever.get(who)! <= changes).map(([who]) => who),
      };
    },
  };
}
