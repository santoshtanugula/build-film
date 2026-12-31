/** The project as a knitted scarf: time runs along it, busy months are patterned, quiet ones plain, and everyone has a yarn of their own. */
import { yearOf, type Project } from "./project";

export const COLUMNS = 45;
export const STITCH = { w: 24, h: 20 };

export interface Look {
  back: string;
  text: string;
  soft: string;
  wool: string;
  yarns: string[];
}

const YARNS = ["#e23b2e", "#f0a312", "#2a78dc", "#1c9a68", "#e4569a", "#7850d2", "#12a0b4", "#e8702a"];
export const LOOKS: Look[] = [
  { back: "#1b2a6b", text: "#ffffff", soft: "#b9c6ff", wool: "#f1eee8", yarns: YARNS },
  { back: "#0c4f45", text: "#ffffff", soft: "#a4ddcc", wool: "#f1eee8", yarns: YARNS },
  { back: "#5c1540", text: "#ffffff", soft: "#f3b3d3", wool: "#f1eee8", yarns: YARNS },
  { back: "#b3261b", text: "#ffffff", soft: "#ffc9bf", wool: "#f1eee8", yarns: ["#1b2a6b", "#f0a312", "#2a78dc", "#1c9a68", "#e4569a", "#7850d2", "#12a0b4", "#b3261b"] },
];

/** Patterns to repeat along a row, small to large. */
const MOTIFS = {
  small: [
    ["x..", ".x.", "..x"],
    [".x..", "xxx.", ".x.."],
    ["xx..", "....", "..xx"],
    ["x.x.", ".x..", "x.x."],
  ],
  medium: [
    ["...x....", "..xxx...", ".xxxxx..", "..xxx...", "...x...."],
    [".x.x....", "xxxxx...", "xxxxx...", ".xxx....", "..x....."],
    ["x.....", ".x...x", "..x.x.", ".x...x", "x....."],
    ["xx..", "xx..", "....", "..xx", "..xx"],
  ],
  large: [
    ["....x.....", "...xxx....", "x..xxx..x.", ".xxx.xxx..", "x..xxx..x.", "...xxx....", "....x....."],
    ["....x.....", "...xxx....", "..xxxxx...", ".xxx.xxx..", "..xxxxx...", "...xxx....", "....x....."],
    ["....x.....", "...xxx....", "..xxxxx...", "...xxx....", "..xxxxx...", ".xxxxxxx..", "....x....."],
    ["x...x...", ".x.x.x..", "..x...x.", ".x.x.x.x", "..x...x.", ".x.x.x..", "x...x..."],
  ],
};

const GLYPHS: Record<string, string[]> = {
  "0": ["xxx", "x.x", "x.x", "x.x", "xxx"], "1": [".x.", "xx.", ".x.", ".x.", "xxx"], "2": ["xxx", "..x", "xxx", "x..", "xxx"],
  "3": ["xxx", "..x", ".xx", "..x", "xxx"], "4": ["x.x", "x.x", "xxx", "..x", "..x"], "5": ["xxx", "x..", "xxx", "..x", "xxx"],
  "6": ["xxx", "x..", "xxx", "x.x", "xxx"], "7": ["xxx", "..x", ".x.", ".x.", ".x."], "8": ["xxx", "x.x", "xxx", "x.x", "xxx"], "9": ["xxx", "x.x", "xxx", "..x", "xxx"],
  A: [".x.", "x.x", "xxx", "x.x", "x.x"], B: ["xx.", "x.x", "xx.", "x.x", "xx."], C: ["xxx", "x..", "x..", "x..", "xxx"], D: ["xx.", "x.x", "x.x", "x.x", "xx."],
  E: ["xxx", "x..", "xx.", "x..", "xxx"], F: ["xxx", "x..", "xx.", "x..", "x.."], G: ["xxx", "x..", "x.x", "x.x", "xxx"], H: ["x.x", "x.x", "xxx", "x.x", "x.x"], I: ["xxx", ".x.", ".x.", ".x.", "xxx"], J: ["..x", "..x", "..x", "x.x", "xxx"],
  K: ["x.x", "x.x", "xx.", "x.x", "x.x"], L: ["x..", "x..", "x..", "x..", "xxx"], M: ["x...x", "xx.xx", "x.x.x", "x...x", "x...x"], N: ["x...x", "xx..x", "x.x.x", "x..xx", "x...x"], O: ["xxx", "x.x", "x.x", "x.x", "xxx"],
  P: ["xxx", "x.x", "xxx", "x..", "x.."], Q: ["xxx", "x.x", "x.x", "xxx", "..x"], R: ["xx.", "x.x", "xx.", "x.x", "x.x"], S: ["xxx", "x..", "xxx", "..x", "xxx"], T: ["xxx", ".x.", ".x.", ".x.", ".x."],
  U: ["x.x", "x.x", "x.x", "x.x", "xxx"], V: ["x.x", "x.x", "x.x", "x.x", ".x."], W: ["x...x", "x...x", "x.x.x", "xx.xx", "x...x"], X: ["x.x", "x.x", ".x.", "x.x", "x.x"], Z: ["xxx", "..x", ".x.", "x..", "xxx"], Y: ["x.x", "x.x", ".x.", ".x.", ".x."], " ": ["..", "..", "..", "..", ".."],
};

/** Rows from the first to the last; a stitch is a yarn's number, or -1 for the plain wool. */
export interface Scarf {
  rows: Int8Array[];
  rowAt: (time: number) => number;
  /** The rows with the project's name, where the film starts. */
  title: number;
  /** Plain stitches beside the longest line of the name. */
  margin: number;
  yarnOf: (who: string) => number;
}

/** Where the scarf says what year or month it is. */
function ticksOf(from: number, to: number): Array<{ at: number; text: string }> {
  const ticks: Array<{ at: number; text: string }> = [];
  const months = (to - from) / (86_400_000 * 30.4);
  const start = new Date(from);
  if (months > 22) for (let year = yearOf(from); year <= yearOf(to); year++) ticks.push({ at: Date.UTC(year, 0), text: String(year) });
  else
    for (let month = 0; month <= months + 1; month++) {
      const at = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + month);
      if (at < to) ticks.push({ at, text: new Date(at).toLocaleDateString("en", { month: "short", timeZone: "UTC" }).slice(0, 3).toUpperCase() });
    }
  ticks[0]!.at = from;
  return ticks;
}

export function knit(project: Project): Scarf {
  const { weeks, people, from } = project;
  const to = Math.max(project.to, from + 86_400_000);
  const order = new Map(people.map(({ name }, i) => [name, i]));
  const yarnOf = (who: string) => (order.get(who) ?? 0) % YARNS.length;
  const rows: Int8Array[] = [];
  const marks: Array<[number, number]> = [];
  const plain = (n = 1) => {
    for (let i = 0; i < n; i++) rows.push(new Int8Array(COLUMNS).fill(-1));
  };
  // The scarf is seen with its latest row on top, so a pattern goes in from its last line.
  const motif = (lines: readonly string[], yarn: number) => {
    const width = lines[0]!.length;
    const shift = Math.floor((width * 20 - COLUMNS + width) / 2);
    for (const line of lines.toReversed()) rows.push(Int8Array.from({ length: COLUMNS }, (_, x) => (line[(x + shift) % width] === "x" ? yarn : -1)));
  };
  const lengthOf = (text: string) => [...text].reduce((sum, char) => sum + (GLYPHS[char]?.[0]!.length ?? 2) + 1, -1);
  const word = (text: string, yarn: number, border = true) => {
    const lines = Array.from({ length: 5 }, (_, i) => [...text].map((char) => GLYPHS[char]?.[i] ?? "..").join("."));
    const left = Math.floor((COLUMNS - lines[0]!.length) / 2);
    for (const line of lines.toReversed()) {
      const row = new Int8Array(COLUMNS).fill(-1);
      [...line].forEach((char, x) => {
        if (char === "x") row[left + x] = yarn;
      });
      // A border on either side.
      if (border) for (const x of [2, 4, COLUMNS - 5, COLUMNS - 3]) row[x] = yarn;
      rows.push(row);
    }
  };

  const ticks = ticksOf(from, to);
  const slices = Math.max(1, Math.min(12, Math.round(56 / ticks.length)));
  const parts = ticks.flatMap((tick, i) => {
    const end = ticks[i + 1]?.at ?? to + 1;
    return Array.from({ length: slices }, (_, n) => {
      const [a, b] = [tick.at + ((end - tick.at) * n) / slices, tick.at + ((end - tick.at) * (n + 1)) / slices];
      const own = new Map<string, number>();
      for (const week of weeks) if (week.at >= a && week.at < b) own.set(week.who, (own.get(week.who) ?? 0) + week.changes);
      const top = [...own].toSorted((x, y) => y[1] - x[1]);
      return { at: a, label: n ? "" : tick.text, top: top.map(([who]) => who), changes: top.reduce((sum, [, count]) => sum + count, 0) };
    });
  });
  const busy = parts.map((part) => part.changes).filter(Boolean).toSorted((a, b) => a - b);
  const level = (changes: number) => (changes ? 1 + Math.min(2, Math.floor((busy.lastIndexOf(changes) / busy.length) * 3)) : 0);

  plain(2);
  // The project's name, on as many lines as it needs; none if the scarf can't write it.
  let margin = COLUMNS;
  const lines: string[] = [];
  for (const part of project.name.toUpperCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    if (lines.length && lengthOf(`${lines.at(-1)} ${part}`) <= COLUMNS - 4) lines.push(`${lines.pop()} ${part}`);
    else lines.push(part);
  }
  if (lines.length < 4 && lines.every((line) => lengthOf(line) <= COLUMNS - 2 && [...line].every((char) => GLYPHS[char]))) {
    motif(["x..", ".x.", "..x"], 0);
    plain(2);
    margin = Math.min(...lines.map((line) => Math.floor((COLUMNS - lengthOf(line)) / 2)));
    for (const line of lines.toReversed()) {
      word(line, 0, false);
      plain(2);
    }
    motif(["x..", ".x.", "..x"], 0);
    plain(2);
  }
  const title = rows.length;
  for (const part of parts) {
    const [first, second, third] = part.top.map(yarnOf);
    marks.push([part.at, rows.length]);
    if (part.label) {
      plain();
      word(part.label, first ?? yarnOf(people[0]?.name ?? ""));
      plain(2);
    }
    if (first === undefined) {
      plain(2);
      continue;
    }
    const size = level(part.changes);
    if (size > 1 && second !== undefined) motif(["x"], second);
    if (size > 1) plain();
    motif([MOTIFS.small, MOTIFS.medium, MOTIFS.large][size - 1]![order.get(part.top[0]!)! % 4]!, first);
    plain();
    if (size > 1 && second !== undefined) motif(["x."], third ?? second);
    if (size > 1) plain();
  }
  plain(2);
  marks.push([to + 1, rows.length]);
  return {
    margin,
    rows,
    title,
    yarnOf,
    rowAt(time) {
      const i = Math.max(1, marks.findIndex(([at]) => at > time));
      const [[a, low], [b, high]] = [marks[i - 1]!, marks[i]!];
      return low + (high - low) * Math.max(0, Math.min(1, (time - a) / Math.max(1, b - a)));
    },
  };
}

type Ctx = CanvasRenderingContext2D;
const mix = (color: string, other: number, share: number) => {
  const parts = [1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * (1 - share) + other * share));
  return `rgb(${parts.join()})`;
};

/** One stitch: two strands that meet at the bottom. */
function stitch(color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = STITCH.w;
  canvas.height = STITCH.h + 12;
  const ctx = canvas.getContext("2d")!;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(STITCH.w / 2 + side * 5.6, canvas.height / 2);
    ctx.rotate(side * 0.42);
    const shape = (rx: number, ry: number, fill: string) => {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    shape(6.6, 14.6, mix(color, 0, 0.3));
    shape(5.6, 13.4, color);
    ctx.lineCap = "round";
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = mix(color, 255, 0.28);
    for (const y of [-7, -1.5, 4]) {
      ctx.beginPath();
      ctx.moveTo(-3, y + 2.5);
      ctx.lineTo(2.6, y - 1.5);
      ctx.stroke();
    }
    ctx.restore();
  }
  return canvas;
}

const CHUNK = 40;

/** Draws the scarf hanging from its newest row; what was drawn once is kept. */
export function weaver(scarf: Scarf, look: Look) {
  const stitches = [look.wool, ...look.yarns].map(stitch);
  const chunks = new Map<number, HTMLCanvasElement>();
  const width = COLUMNS * STITCH.w;
  const row = (ctx: Ctx, index: number, y: number, from = 0, to = COLUMNS) => {
    const own = scarf.rows[index]!;
    for (let x = from; x < to; x++) ctx.drawImage(stitches[own[x]! + 1]!, x * STITCH.w, y - 6);
  };
  const chunk = (n: number) => {
    const known = chunks.get(n);
    if (known) return known;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = CHUNK * STITCH.h + 12;
    const ctx = canvas.getContext("2d")!;
    // From the top down, so that each row's feet lie over the row under it.
    for (let i = Math.min(CHUNK, scarf.rows.length - n * CHUNK) - 1; i >= 0; i--) row(ctx, n * CHUNK + i, 6 + (CHUNK - 1 - i) * STITCH.h);
    chunks.set(n, canvas);
    return canvas;
  };
  return {
    width,
    /** `progress` rows are done; the newest hangs from `edge`. */
    draw(ctx: Ctx, left: number, edge: number, bottom: number, progress: number) {
      const done = Math.min(scarf.rows.length, Math.floor(progress));
      const part = done < scarf.rows.length ? progress - done : 0;
      const y = (index: number) => edge + (done + part - index - 1) * STITCH.h;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, edge - 8, width, bottom - edge + 8);
      ctx.clip();
      // The tassels of its end.
      const end = y(-1);
      if (end < bottom) {
        ctx.strokeStyle = look.wool;
        ctx.lineCap = "round";
        for (let x = 1; x < COLUMNS; x += 2) {
          ctx.strokeStyle = mix(look.wool, 0, x % 4 === 1 ? 0.06 : 0);
          ctx.lineWidth = 11;
          ctx.beginPath();
          ctx.moveTo(left + (x + 0.5) * STITCH.w, end);
          ctx.quadraticCurveTo(left + (x + 0.5) * STITCH.w + (x % 3) * 5 - 5, end + 50, left + (x + 0.5) * STITCH.w + (x % 5) * 4 - 8, end + 92 + (x % 4) * 6);
          ctx.stroke();
        }
      }
      for (let n = Math.floor((done - 1) / CHUNK); n >= 0; n--) {
        const top = y(n * CHUNK + CHUNK - 1);
        if (top > bottom) break;
        const last = Math.min(CHUNK, done - n * CHUNK);
        const skip = (CHUNK - last) * STITCH.h;
        const source = last === CHUNK ? 0 : skip;
        ctx.drawImage(chunk(n), 0, source, width, CHUNK * STITCH.h + 12 - source, left, top - 6 + source, width, CHUNK * STITCH.h + 12 - source);
      }
      if (part > 0) {
        ctx.translate(left, 0);
        const stitched = Math.floor(part * COLUMNS);
        const back = done % 2 === 1;
        row(ctx, done, y(done), back ? COLUMNS - stitched : 0, back ? COLUMNS : stitched);
      }
      ctx.restore();
    },
    /** Where the yarn goes in, from the scarf's left. */
    tip(progress: number) {
      const done = Math.floor(progress);
      const x = (progress - done) * width;
      return done >= scarf.rows.length ? width / 2 : done % 2 === 1 ? width - x : x;
    },
  };
}
