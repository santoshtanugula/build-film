import { describe, expect, it } from "vitest";
import { COLUMNS, knit } from "./knit";
import { endingOf, momentsOf, span } from "./moments";
import { busiestDay, creditOf, DAY, isAgent, isBot, longestSilence, madeWithAgent, plainTitle, without, type Change, type Project } from "./project";

const T0 = Date.UTC(2020, 0, 10);
const change = (day: number, who: string | null, merge = false): Change => ({ at: T0 + day * DAY, who, merge });

function project(changes: Change[], own: Partial<Project> = {}): Project {
  const names = [...new Set(changes.flatMap(({ who }) => who ?? []))];
  const weeks = changes.flatMap(({ at, who }) => (who ? [{ at, who, changes: 1, added: 0, removed: 0 }] : []));
  return {
    name: "leela-cakes", about: "", stars: 0, made: [], year: null, from: changes[0]!.at, to: changes.at(-1)!.at, changes: changes.length, credit: creditOf(changes), before: 0,
    people: names.map((name) => ({ name, account: name !== "No Account", face: null, changes: changes.filter(({ who }) => who === name).length })),
    complete: true, weeks, lines: [], start: { at: changes[0]!.at, who: changes[0]!.who, files: 3 }, joined: null,
    busiest: busiestDay(changes), quietYear: null, silence: longestSilence(changes), versions: [], newcomers: [], ...own,
  };
}

describe("what is counted", () => {
  it("finds the busiest day, without merges", () => {
    expect(busiestDay([change(0, "asha"), change(3, "ravi"), change(3, "asha"), change(3, "ravi"), change(5, null, true)])).toMatchObject({ at: T0 + 3 * DAY, changes: 3, who: "ravi", own: 2 });
  });
  it("finds the longest silence and who ended it", () => {
    expect(longestSilence([change(9, "asha"), change(0, "ravi"), change(100, "ravi")])).toEqual({ from: T0 + 9 * DAY, to: T0 + 100 * DAY, who: "ravi" });
  });
  it("leaves out bots, not people", () => {
    expect(["dependabot[bot]", "greenkeeperio-bot", "renovate", "claude"].map((name) => isBot(name))).toEqual([true, true, true, true]);
    expect(["abbott", "claudette", "robothrishi", "Copper"].some((name) => isBot(name))).toBe(false);
    expect(isBot("helpful", "Bot")).toBe(true);
  });
  it("says time as people do, and never too much", () => {
    expect([1, 20, 21, 59, 60, 729, 800].map((days) => span(days * DAY))).toEqual(["1 day", "20 days", "3 weeks", "8 weeks", "1 month", "23 months", "2 years"]);
  });
});

describe("titles", () => {
  it("keeps what anyone understands", () => {
    expect(plainTitle("feat(cart): add a basket that remembers (#12)\n\nmore")).toBe("Add a basket that remembers");
    expect(plainTitle("Add the Today screen: morning brief, spend and limits (#5)")).toBe("Add the Today screen");
    for (const title of ["fix: a crash", "Add tests for the basket", "Add useBasket hook", "add src/basket.ts to it", "Merge branch main", "build: show sizes in ci", "Add asha@example.com to team"]) expect(plainTitle(title)).toBeNull();
  });
});

describe("moments", () => {
  it("tells them in order, the start first", () => {
    const { start, middle } = momentsOf(project([change(0, "asha"), change(2, "ravi"), ...Array.from({ length: 6 }, () => change(10, "asha")), change(400, "ravi")], { joined: { at: T0 + 2 * DAY, who: "ravi" } }));
    expect(start).toMatchObject({ head: "One person starts leela-cakes", text: "@asha, with 3 files." });
    expect(middle.map(({ head }) => head)).toEqual(["@ravi joins in", "6 changes in a single day", "Silence for 12 months"]);
  });
  it("never shows a name that isn't an account", () => {
    const changes = [change(0, "No Account"), change(1, "asha"), ...Array.from({ length: 6 }, () => change(300, "No Account"))];
    const { start, middle } = momentsOf(project(changes));
    expect(JSON.stringify([start, middle].map((moments) => [moments].flat().map(({ head, text }) => head + text)))).not.toContain("No Account");
  });
  it("doesn't call a shared first place the most", () => {
    const { middle } = momentsOf(project([change(0, "asha"), change(1, "ravi"), change(2, "mei")], { year: 2020 }));
    expect(middle.some(({ kind }) => kind === "lead")).toBe(false);
  });
  it("leaves out whoever asks, and still counts them", () => {
    const changes = [change(0, "asha"), change(1, "ravi"), ...Array.from({ length: 6 }, () => change(30, "ravi")), change(60, "mei")];
    const own = without(project(changes, { joined: { at: T0 + DAY, who: "ravi" } }), new Set(["ravi"]));
    const { start, middle } = momentsOf(own);
    expect(JSON.stringify([start, middle].map((moments) => [moments].flat().map(({ head, text }) => head + text)))).not.toContain("ravi");
    expect(endingOf(own).head).toBe("3 people made leela-cakes");
  });
  it("tells what one person made, in their words", () => {
    const changes = Array.from({ length: 40 }, (_, day) => change(day * 3, "asha"));
    const made = [{ at: changes[10]!.at, title: "Add a basket that remembers", nth: 11 }, { at: changes[30]!.at, title: "Show today's cakes first", nth: 31 }];
    const { middle } = momentsOf(project(changes, { made, about: "A cake shop on one page. Made in Pune." }));
    expect(middle.map(({ head }) => head)).toEqual(expect.arrayContaining(["A cake shop on one page", "Add a basket that remembers", "Show today's cakes first"]));
    expect(middle.find(({ kind }) => kind === "made")!.text).toBe("Change 11 of 40.");
  });
  it("names AI beside the people when it made a good part", () => {
    const by = (day: number, own: Partial<Change>): Change => ({ ...change(day, own.machine ? null : "asha"), ...own });
    const agent = by(1, { machine: true, ai: true });
    expect(endingOf(project([change(0, "asha"), agent, by(1, { merge: true }), by(2, { ai: true })]))).toEqual({ head: "One person and AI made leela-cakes", text: "4 changes on 3 days. 1 by AI, 1 made with AI, 1 merge." });
    expect(endingOf(project([agent, agent])).head).toBe("AI made leela-cakes");
    // Merges don't water it down, and one in twenty isn't a good part.
    expect(endingOf(project([agent, by(2, { ai: true }), ...Array.from({ length: 30 }, () => by(3, { merge: true }))])).head).toBe("One person and AI made leela-cakes");
    expect(endingOf(project([agent, ...Array.from({ length: 19 }, () => change(3, "asha"))]))).toEqual({ head: "One person made leela-cakes", text: "20 changes in 2 days." });
  });
  it("doesn't call ordinary bots AI", () => {
    const own = endingOf(project([change(0, "asha"), change(1, "asha"), { ...change(2, null), machine: true }]));
    expect(own).toEqual({ head: "One person made leela-cakes", text: "3 changes on 2 days. 1 by a bot." });
    expect(["dependabot[bot]", "renovate[bot]", "github-actions", "claudette"].some(isAgent)).toBe(false);
    expect(["Claude", "claude[bot]", "gpt-engineer-app[bot]", "Copilot", "Lovable"].every(isAgent)).toBe(true);
  });
  it("knows a change made with AI by its signature, not by a person's name", () => {
    expect(madeWithAgent("Add a basket\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>")).toBe(true);
    expect(madeWithAgent("Add a basket\n\nCo-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>")).toBe(true);
    expect(madeWithAgent("Add a basket\n\nCo-authored-by: Claude Monet <claude@example.com>")).toBe(false);
    expect(madeWithAgent("Add a basket\n\nCo-authored-by: dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>")).toBe(false);
  });
  it("says at least when not every change was read", () => {
    const own = project([change(0, "asha"), change(900, "ravi")], { complete: false, changes: 9000, credit: { ai: 2000, withAi: 0, bots: 0, merges: 0 } });
    expect(endingOf(own)).toEqual({ head: "2 people and AI made leela-cakes", text: "9,000 changes in 2 years. At least 2,000 by AI." });
  });
  it("passes over lines that were only tidied up", () => {
    const week = (added: number, removed: number) => ({ at: T0 + 30 * DAY, who: "asha", changes: 1, added, removed });
    const kinds = (own: ReturnType<typeof week>) => momentsOf(project([change(0, "asha"), change(90, "ravi")], { lines: [own] })).middle.map(({ kind }) => kind);
    expect(kinds(week(10_238, 9_552))).not.toContain("rework");
    expect(kinds(week(9_000, 4_000))).toContain("rework");
  });
  it("doesn't claim everyone when GitHub didn't name everyone", () => {
    const people = Array.from({ length: 347 }, (_, i) => ({ name: `p${i}`, account: true, face: null, changes: 1 }));
    expect(endingOf(project([change(0, "p1")], { people, complete: false })).head).toBe("More than 340 people made leela-cakes");
  });
});

describe("scarf", () => {
  it("grows with time and has only yarns there are", () => {
    const scarf = knit(project([change(0, "asha"), change(50, "ravi"), change(900, "asha")]));
    const rows = [0, 40, 500, 900].map((day) => scarf.rowAt(T0 + day * DAY));
    expect(rows).toEqual(rows.toSorted((a, b) => a - b));
    expect(rows[0]).toBeGreaterThanOrEqual(scarf.title);
    expect(scarf.rows.every((row) => row.length === COLUMNS && row.every((yarn) => yarn >= -1 && yarn < 8))).toBe(true);
  });
  it("takes a name it cannot write, and a project of one moment", () => {
    expect(knit(project([change(0, "asha")], { name: "蛋糕" })).rows.length).toBeGreaterThan(5);
  });
});
