import { describe, expect, it } from "vitest";
import { highlight } from "./highlight";
import { mainLine, plainTitle, readHistory, runs, type Commit } from "./history";
import { folders, squarify } from "./map";
import { isSite, localFile, pageSvg, partialPage } from "./pages";
import { gitPath, parsePatch, textsAlong, undo } from "./patch";
import { isGenerated, isPrivateFile, redact } from "./privacy";
import type { Step } from "./story";
import { FILM_SECONDS, storyboard, type FilmFile, type FilmRow } from "./storyboard";

const added = (path: string, lines: string[]) =>
  `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}`).join("\n")}\n`;

const commit = (id: string, parents: string[], title = id): Commit => ({ id: id.padEnd(40, "0"), at: 1, title, parents: parents.map((p) => p.padEnd(40, "0")) });

describe("patches", () => {
  const patch = `diff --git a/a.txt b/a.txt
index 1..2 100644
--- a/a.txt
+++ b/a.txt
@@ -1,3 +1,4 @@
 one
-two
+TWO
+--- not a header
 three
@@ -9 +10,0 @@ tail
-gone
\\ No newline at end of file
diff --git a/old name.md b/new name.md
similarity index 100%
rename from old name.md
rename to new name.md
diff --git a/logo.png b/logo.png
new file mode 100644
Binary files /dev/null and b/logo.png differ
diff --git a/dead.js b/dead.js
deleted file mode 100644
--- a/dead.js
+++ /dev/null
@@ -1 +0,0 @@
-x
`;
  it("reads changes, moves, pictures and deletions", () => {
    const files = parsePatch(patch);
    expect(files.map(({ path, from, created, deleted, added, removed }) => [path, from, created, deleted, added, removed])).toEqual([
      ["a.txt", null, false, false, 2, 2],
      ["new name.md", "old name.md", false, false, 0, 0],
      ["logo.png", null, true, false, 0, 0],
      ["dead.js", null, false, true, 0, 1],
    ]);
  });
  it("takes a change back, and says when it can't", () => {
    const [change] = parsePatch(patch);
    const now = ["one", "TWO", "--- not a header", "three", "5", "6", "7", "8", "9", "10"].join("\n");
    expect(undo(now, change!)).toBe(["one", "two", "three", "5", "6", "7", "8", "9", "10", "gone"].join("\n"));
    expect(undo("something else", change!)).toBeNull();
  });
  it("reads names Git escapes", () => {
    expect(gitPath('"a/caf\\303\\251 \\"x\\".md"')).toBe('a/café "x".md');
  });
  it("tells a file's text after each step, through a move", async () => {
    const steps: Step[] = [
      { title: "", at: 0, files: parsePatch(added("a.html", ["1"])) },
      { title: "", at: 1, files: parsePatch("diff --git a/a.html b/b.html\nrename from a.html\nrename to b.html\n--- a/a.html\n+++ b/b.html\n@@ -1 +1,2 @@\n 1\n+2\n") },
    ];
    const texts = await textsAlong(steps, () => true, async (path) => (path === "b.html" ? "1\n2\n" : null));
    expect([...texts]).toEqual([["1:b.html", "1\n2\n"], ["0:a.html", "1\n"]]);
  });
});

describe("history", () => {
  it("follows the main line and lets a merge tell what its branch did", async () => {
    const log = [commit("m", ["b", "f2"], "Merge branch 'x'"), commit("f2", ["f1"], "chore: lint"), commit("f1", ["b"], "feat(cart): add totals (#12)"), commit("b", [])];
    const line = mainLine(log);
    expect(line.map((c) => c.id[0])).toEqual(["b", "m"]);
    const { steps, changes } = await readHistory(line, log, async (_, to) => parsePatch(added(`${to.slice(0, 2)}.ts`, ["a", "b"])));
    expect(changes).toBe(2);
    expect(steps[1]).toMatchObject({ title: "Add totals", files: [{ path: "m0.ts" }], shown: [{ path: "f1.ts" }] });
  });
  it("gives quiet years a place beside a busy start", () => {
    const line = Array.from({ length: 1000 }, (_, i) => ({ ...commit(String(i), []), at: i < 900 ? i : 900 + (i - 900) * 100 }));
    const all = runs(line);
    expect(all.flat()).toEqual(line);
    expect(all.length).toBeLessThanOrEqual(26);
    expect(all.filter((run) => run[0]!.at > 900).length).toBeGreaterThan(8);
  });
  it("stays honest when a part can't be read", async () => {
    const log = [commit("b", ["a"]), commit("a", ["lost"])];
    const { steps, partial } = await readHistory(mainLine(log), log, async (from) => {
      if (from.startsWith("lost")) throw new Error("unknown revision");
      return parsePatch(added("b.ts", ["x"]));
    });
    expect([steps.length, partial]).toEqual([1, true]);
  });
  it("shows only the project's folder of a larger repository", async () => {
    const log = [commit("a", [])];
    const { steps } = await readHistory(log, log, async () => parsePatch(added("app/a.ts", ["x"]) + added("other/b.ts", ["x"])), (path) =>
      path.startsWith("app/") ? path.slice(4) : null,
    );
    expect(steps[0]!.files.map((file) => file.path)).toEqual(["a.ts"]);
  });
  it("drops what only developers read from titles", () => {
    expect(plainTitle("fix(ui)!: keep focus (#1234)")).toBe("Keep focus");
    expect(plainTitle("Note: read this")).toBe("Note: read this");
  });
});

describe("storyboard", () => {
  const steps = Array.from({ length: 26 }, (_, i): Step => ({
    title: `Step ${i}`,
    at: i,
    files: parsePatch(added(`src/f${i}.ts`, Array.from({ length: 1 + i * 9 }, (_l, n) => `line ${n}`)) + added("package-lock.json", ["{}"]) + added(".env", ["A=1"])),
  }));
  it("fits any story in 30 seconds, counts all of it and shows all parts of it", () => {
    const film = storyboard({ steps, changes: 900, partial: false })!;
    expect(film.duration).toBeLessThanOrEqual(FILM_SECONDS);
    expect(film.totals).toMatchObject({ changes: 900, files: 26, added: steps.reduce((sum, _, i) => sum + 1 + i * 9, 0) });
    const shown = film.shots.map((shot) => shot.edit.step);
    expect(shown[0]).toBeLessThan(3);
    expect(shown.at(-1)).toBeGreaterThan(23);
    expect(film.files.every((file) => file.path.startsWith("src/"))).toBe(true);
  });
  it("is null without a line to show", () => {
    expect(storyboard({ steps: [{ title: "", at: 0, files: parsePatch(added(".env", ["A=1"])) }], changes: 1, partial: false })).toBeNull();
  });
});

describe("map", () => {
  const file = (path: string, lines: number) => ({ path, name: path, added: lines, removed: 0, at: 0, again: [], gone: null }) as FilmFile;
  it("fills the box without overlaps", () => {
    const tiles = squarify([5, 3, 2, 1, 1], { x: 10, y: 20, w: 300, h: 200 });
    expect(tiles.reduce((sum, tile) => sum + tile.w * tile.h, 0)).toBeCloseTo(60000);
    for (const { x, y, w, h } of tiles) {
      expect(x).toBeGreaterThanOrEqual(10);
      expect(y + h).toBeLessThanOrEqual(220.001);
      expect(x + w).toBeLessThanOrEqual(310.001);
    }
  });
  it("opens the folder that has nearly everything and loses no file", () => {
    const files = [file("src/a/x.ts", 100), file("src/b/y.ts", 100), file("src/z.ts", 50), file("README.md", 40)];
    const groups = folders(files);
    expect(groups.map((group) => group.name).toSorted()).toEqual(["", "src", "src/a", "src/b"]);
    expect(groups.flatMap((group) => group.files)).toHaveLength(4);
  });
});

describe("privacy", () => {
  it("keeps secrets, addresses and home folders out of the film", () => {
    expect(isPrivateFile("app/.env.local")).toBe(true);
    expect(isPrivateFile(".env.example")).toBe(false);
    expect(redact('apiKey: "abcdef123"')).not.toContain("abcdef123");
    expect(redact("author_email='maya@example.com'")).not.toContain("maya");
    expect(redact("/home/maya/shop")).not.toContain("maya");
  });
  it("knows files nobody wrote", () => {
    expect(["Cargo.lock", "web/dist/a.js", "a.min.js"].every(isGenerated)).toBe(true);
    expect(isGenerated("src/distance.ts")).toBe(false);
  });
});

describe("pages", () => {
  it("draws the pages of a site, not the one page of an app", () => {
    const step = (...files: string[]): Step[] => [{ title: "", at: 0, files: parsePatch(files.map((path) => added(path, ["a", "b"])).join("")) }];
    expect(isSite(step("index.html", "css/site.css", "js/basket.js"))).toBe(true);
    expect(isSite(step("index.html", "src/a.tsx", "src/b.tsx", "src/c.tsx"))).toBe(false);
  });
  it("finds a page's files inside the project only", () => {
    expect(localFile("docs/a/index.html", "../css/site.css?v=2")).toBe("docs/css/site.css");
    expect(localFile("index.html", "/img/a%20b.png")).toBe("img/a b.png");
    expect(localFile("index.html", "../../etc/passwd")).toBeNull();
    expect(localFile("index.html", "https://example.com/a.css")).toBeNull();
  });
  it("draws a page without its scripts, and none that only a script fills in", async () => {
    const none = async () => null;
    const svg = await pageSvg('<link rel="stylesheet" href="a.css"><p>Hi</p><script>x()</script>', async () => ":root{color:red}", none);
    expect(svg).toContain("html{color:red}");
    expect(svg).not.toContain("script");
    expect(await pageSvg('<div id="root"></div><script src="main.js"></script>', none, none)).toBeNull();
  });
  it("never cuts a page inside a tag", () => {
    expect(partialPage("<body>\n<p>one</p>\n<img\nsrc='a'>\n</body>", 0.6)).toBe("<body>\n<p>one</p>\n");
  });
});

it("colours rows as one text", () => {
  const rows: FilmRow[] = ["/* a", "b */ const x = '<';"].map((text) => ({ sign: "+", text, tokens: [] }));
  highlight("a.ts", rows);
  expect(rows[1]!.tokens.map(({ from, to, kind }) => [rows[1]!.text.slice(from, to), kind])).toEqual([
    ["b */", "comment"],
    ["const", "keyword"],
    ["'<'", "string"],
  ]);
});
