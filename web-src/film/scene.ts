/** Draws a film's frame at any time: the player, the scrubber and the encoder all use this. */
import { projectMap, type Folder } from "./map";
import { redact } from "./privacy";
import {
  ENDING,
  endingAt,
  OPENING,
  shotAt,
  typedShare,
  type Film,
  type FilmPicture,
  type FilmRow,
  type FilmShot,
} from "./storyboard";

export type FilmShape = "wide" | "tall";
export const FRAME: Record<FilmShape, { width: number; height: number }> = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
};

export interface FilmTheme {
  frame: string;
  island: string;
  text: string;
  strong: string;
  muted: string;
  line: string;
  inserted: string;
  added: string;
  removed: string;
  accent: string;
  keyword: string;
  string: string;
  number: string;
  title: string;
  comment: string;
  attr: string;
  /** The map's colours, and the text on them. */
  folders: string[];
  onFolder: string;
  /** The same colours for a tile while it is worked on. */
  working: string[];
}

/** The film's own two looks: a video doesn't change with the theme of whoever watches it. */
export const THEMES: Record<"light" | "dark", FilmTheme> = {
  light: {
    frame: "#e9ebf0",
    island: "#ffffff",
    text: "#1f2024",
    strong: "#0c0d10",
    muted: "#6a6f7b",
    line: "#dfe1e8",
    inserted: "#dcf3e1",
    added: "#1f8a44",
    removed: "#cf3a45",
    accent: "#3a6cf0",
    keyword: "#0033b3",
    string: "#067d17",
    number: "#1750eb",
    title: "#00627a",
    comment: "#8c8c8c",
    attr: "#871094",
    folders: ["#a9c4ff", "#a8dfc0", "#ffd08a", "#f4b3c4", "#cbb8f7", "#a4dbe8", "#dcd59a", "#c9ced9"],
    onFolder: "#1f2024",
    working: ["#4c80ff", "#35b87c", "#f59a1b", "#e8608a", "#8d68ec", "#2fb0cc", "#b5a92e", "#8a93a6"],
  },
  dark: {
    frame: "#131417",
    island: "#1e1f22",
    text: "#bcbec4",
    strong: "#f0f1f4",
    muted: "#868a93",
    line: "#33353b",
    inserted: "#23402f",
    added: "#6cc483",
    removed: "#f57e84",
    accent: "#6b9bfa",
    keyword: "#cf8e6d",
    string: "#6aab73",
    number: "#2aacb8",
    title: "#56a8f5",
    comment: "#7a7e85",
    attr: "#c77dbb",
    folders: ["#3f66b8", "#2f8060", "#a8702a", "#a84b66", "#6f55b5", "#2b7d93", "#807a2f", "#5a606e"],
    onFolder: "#ffffff",
    working: ["#7ba4ff", "#4fc596", "#f0a850", "#ee7d9e", "#a98cf5", "#4fbdd8", "#c4bb55", "#98a0b0"],
  },
};

const KINDS: Record<string, Exclude<keyof FilmTheme, "folders" | "working">> = {
  keyword: "keyword",
  built_in: "keyword",
  literal: "keyword",
  name: "keyword",
  "selector-tag": "keyword",
  string: "string",
  regexp: "string",
  code: "string",
  number: "number",
  symbol: "number",
  bullet: "number",
  title: "title",
  section: "title",
  "selector-class": "title",
  "selector-id": "title",
  comment: "comment",
  quote: "comment",
  doctag: "comment",
  meta: "comment",
  attr: "attr",
  attribute: "attr",
  property: "attr",
  variable: "attr",
  "template-variable": "attr",
};

/** The words on screen, already in the user's language. */
export interface FilmWords {
  changes: (count: number) => string;
  files: (count: number) => string;
  lines: (count: number) => string;
  /** The days a story took, as "3 Dec to 20 Dec 2026". */
  period: (from: number, to: number) => string;
  day: (at: number) => string;
  credit: string;
}

export interface FrameOptions {
  title: string;
  shape: FilmShape;
  theme: FilmTheme;
  words: FilmWords;
  pictures: readonly FilmPicture[];
  captions: boolean;
}

export const UI_FONT = '"Inter Variable", system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
export const CODE_FONT = '"JetBrains Mono Variable", ui-monospace, Consolas, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", monospace';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

const ease = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};

function roundedPath(ctx: Ctx, { x, y, w, h }: Box, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function island(ctx: Ctx, box: Box, theme: FilmTheme) {
  roundedPath(ctx, box, 20);
  ctx.fillStyle = theme.island;
  ctx.fill();
}

/** `text` cut with an ellipsis to `width`; `head` keeps its end instead, for paths. */
function fit(ctx: Ctx, text: string, width: number, head = false): string {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  const cut = (n: number) =>
    head ? `…${chars.slice(chars.length - n).join("")}` : `${chars.slice(0, n).join("").trimEnd()}…`;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(cut(mid)).width <= width) low = mid;
    else high = mid - 1;
  }
  return cut(low);
}

/** Lines of at most `width`, breaking between words, or inside a run without spaces. */
function wrap(ctx: Ctx, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let rest = text;
  while (rest && lines.length < max) {
    if (lines.length === max - 1 || ctx.measureText(rest).width <= width) {
      lines.push(fit(ctx, rest, width));
      break;
    }
    const chars = Array.from(rest);
    let n = 1;
    while (n < chars.length && ctx.measureText(chars.slice(0, n + 1).join("")).width <= width) n++;
    const line = chars.slice(0, n).join("");
    const space = line.lastIndexOf(" ");
    const cut = space > 0 ? space : line.length;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return lines;
}

function drawRow(ctx: Ctx, row: FilmRow, x: number, y: number, limit: number, chars: number, theme: FilmTheme) {
  const shown = row.text.slice(0, Math.max(0, Math.floor(chars)));
  let left = x;
  let at = 0;
  const piece = (to: number, color: string) => {
    const text = shown.slice(at, to).replace(/\t/g, "    ");
    if (text && left < limit) {
      ctx.fillStyle = color;
      ctx.fillText(text, left, y);
      left += ctx.measureText(text).width;
    }
    at = Math.max(at, Math.min(to, shown.length));
  };
  for (const token of row.tokens) {
    if (token.from >= shown.length) break;
    if (token.from > at) piece(token.from, theme.text);
    piece(token.to, theme[KINDS[token.kind.split(".")[0]!] ?? "text"]);
  }
  piece(shown.length, theme.text);
  return left;
}

function drawCode(ctx: Ctx, box: Box, shot: FilmShot, time: number, { theme, shape }: FrameOptions) {
  const pad = 36;
  const { edit } = shot;
  island(ctx, box, theme);
  ctx.save();
  roundedPath(ctx, box, 20);
  ctx.clip();

  ctx.textBaseline = "middle";
  ctx.font = `500 28px ${UI_FONT}`;
  const counts: Array<[string, string]> = [];
  if (edit.added) counts.push([`+${edit.added}`, theme.added]);
  if (edit.removed) counts.push([`−${edit.removed}`, theme.removed]);
  let right = box.x + box.w - pad;
  for (const [text, color] of [...counts].reverse()) {
    right -= ctx.measureText(text).width;
    ctx.fillStyle = color;
    ctx.fillText(text, right, box.y + 40);
    right -= 18;
  }
  ctx.fillStyle = theme.muted;
  ctx.fillText(fit(ctx, edit.name, right - box.x - pad, true), box.x + pad, box.y + 40);
  ctx.fillStyle = theme.line;
  ctx.fillRect(box.x, box.y + 78, box.w, 2);

  const area = { x: box.x, y: box.y + 80, w: box.w, h: box.h - 80 };
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  const size = shape === "wide" ? 27 : 32;
  const height = Math.round(size * 1.66);
  ctx.font = `400 ${size}px ${CODE_FONT}`;

  // Deeply nested code would leave half the panel empty.
  const indent = Math.min(...edit.rows.filter((row) => row.text.trim()).map((row) => /^[ \t]*/.exec(row.text)![0].length));

  const outdent = indent > 3 ? ctx.measureText(" ".repeat(indent)).width : 0;

  // Typed by character over the added lines, so long and short lines take a fair share.
  const lengths = edit.rows.map((row) => (row.sign === "+" ? row.text.length + 6 : 0));
  const total = lengths.reduce((a, b) => a + b, 0);
  let typed = typedShare(shot, time) * total;
  let caret = 0;
  const visible: Array<{ row: FilmRow; chars: number }> = [];
  for (const [i, row] of edit.rows.entries()) {
    if (row.sign !== "+") {
      // What comes after the typed text is on screen already, below it.
      visible.push({ row, chars: row.text.length });
      continue;
    }
    if (typed <= 0) continue;
    visible.push({ row, chars: Math.min(typed, row.text.length) });
    typed -= lengths[i]!;
    caret = visible.length - 1;
  }
  const fits = Math.floor((area.h - 40) / height);
  const scroll = Math.max(0, Math.min(visible.length - fits, caret - fits + 4));
  visible.forEach(({ row, chars }, i) => {
    const y = area.y + 20 + (i - scroll) * height;
    if (y < area.y - height || y > area.y + area.h) return;
    if (row.sign !== " ") {
      ctx.globalAlpha = row.sign === "+" ? 0.6 : 0.14;
      ctx.fillStyle = row.sign === "+" ? theme.inserted : theme.removed;
      ctx.fillRect(area.x + 14, y, area.w - 28, height);
      ctx.globalAlpha = row.sign === "-" ? 0.6 : 1;
    }
    if (outdent) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.x + 14, y, area.w - 14, height);
      ctx.clip();
    }
    const end = drawRow(ctx, row, area.x + pad - outdent, y + height / 2, area.x + area.w, chars, theme);
    if (outdent) ctx.restore();
    ctx.globalAlpha = 1;
    if (i === caret && row.sign === "+" && chars < row.text.length) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(end + 2, y + 5, 4, height - 10);
    }
  });
  ctx.restore();
}

/** Fits a picture's width and shows its top, as a browser window would; a phone's picture is shown whole. */
function drawPicture(ctx: Ctx, box: Box, { image, width, height }: FilmPicture) {
  const narrow = width / height < (box.w / box.h) * 0.7;
  const pad = narrow ? 36 : 0;
  const scale = narrow ? Math.min((box.w - 2 * pad) / width, (box.h - 2 * pad) / height) : box.w / width;
  const w = width * scale;
  const h = height * scale;
  const x = box.x + (box.w - w) / 2;
  const y = h < box.h ? box.y + (box.h - h) / 2 : box.y;
  ctx.save();
  if (narrow) {
    roundedPath(ctx, { x, y, w, h }, 20);
    ctx.clip();
  }
  ctx.drawImage(image, x, y, w, h);
  ctx.restore();
}

/** A folder keeps its colour, also where the ending draws the map again. */
const colors = new WeakMap<Film, Map<string, number>>();
function colorOf(film: Film, folder: string): number {
  const own = colors.get(film) ?? new Map<string, number>();
  colors.set(film, own);
  if (!own.has(folder)) own.set(folder, own.size);
  return own.get(folder)!;
}

let mapCache: { film: Film; key: string; folders: Folder[] } | null = null;

/** Every file as a tile that lights up when it is worked on. */
function drawMap(ctx: Ctx, box: Box, film: Film, time: number, { theme, shape }: FrameOptions) {
  const size = shape === "wide" ? 23 : 29;
  const label = size * 1.9;
  const key = [box.x, box.y, box.w, box.h].join();
  if (mapCache?.film !== film || mapCache.key !== key)
    mapCache = { film, key, folders: projectMap(time < film.duration ? film.files : film.files.filter((file) => file.gone === null), { x: box.x + 12, y: box.y + 8, w: box.w - 24, h: box.h - 20 }, label, 6) };
  ctx.textBaseline = "middle";
  mapCache.folders.forEach((folder) => {
    const from = Math.min(...folder.tiles.map((tile) => tile.file.at));
    if (!Number.isFinite(from)) return;
    const color = colorOf(film, folder.name) % theme.folders.length;
    ctx.globalAlpha = 0.35 + 0.65 * ease((time - from) / 0.4);
    ctx.font = `600 ${size}px ${UI_FONT}`;
    ctx.fillStyle = time >= from ? theme.text : theme.muted;
    const heading = folder.name ? `${folder.name.split("/").slice(-2).join("/")}/` : folder.tiles.length > 1 ? "…" : "";
    if (folder.w > 90) ctx.fillText(fit(ctx, redact(heading), folder.w - 20, true), folder.x + 8, folder.y + label / 2 + 2);
    for (const tile of folder.tiles) {
      const { file } = tile;
      const space = Math.min(2, tile.w / 8, tile.h / 8);
      const inner = { x: tile.x + space, y: tile.y + space, w: tile.w - 2 * space, h: tile.h - 2 * space };
      const radius = Math.min(8, inner.w / 4, inner.h / 4);
      const shown = ease((time - file.at) / 0.35) * (file.gone === null ? 1 : 1 - ease((time - file.gone) / 0.5));
      ctx.globalAlpha = 1;
      roundedPath(ctx, inner, radius);
      ctx.fillStyle = theme.line;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      if (time < file.at) continue;
      ctx.globalAlpha = shown;
      ctx.fillStyle = theme.folders[color]!;
      ctx.fill();
      const last = file.again.findLast((at) => at <= time) ?? file.at;
      const glow = Math.max(0, 1 - (time - last) / 1.1);
      if (glow > 0) {
        ctx.globalAlpha = glow * shown;
        ctx.fillStyle = theme.working[color]!;
        ctx.fill();
      }
      ctx.font = `500 ${size - 2}px ${UI_FONT}`;
      const name = file.name.split("/").at(-1)!;
      if (inner.h > size * 1.7 && (inner.w > 170 || ctx.measureText(name).width < inner.w - 22)) {
        ctx.globalAlpha = shown;
        ctx.fillStyle = theme.onFolder;
        ctx.fillText(fit(ctx, name, inner.w - 22), inner.x + 11, inner.y + size);
      }
    }
  });
  ctx.globalAlpha = 1;
}

const FADE = 0.3;

function drawResult(ctx: Ctx, box: Box, film: Film, time: number, options: FrameOptions) {
  const { pictures, theme } = options;
  island(ctx, box, theme);
  ctx.save();
  roundedPath(ctx, box, 20);
  ctx.clip();
  const current = pictures.findLastIndex((picture) => picture.at <= time);
  if (current < 0 || time - pictures[current]!.at < FADE) {
    if (current > 0) drawPicture(ctx, box, pictures[current - 1]!);
    else drawMap(ctx, box, film, time, options);
  }
  if (current >= 0) {
    ctx.globalAlpha = ease((time - pictures[current]!.at) / FADE);
    ctx.fillStyle = theme.island;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    drawPicture(ctx, box, pictures[current]!);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** What this part of the history was about, and when. */
function drawCaption(ctx: Ctx, box: Box, film: Film, shot: FilmShot, options: FrameOptions) {
  const { theme, words, shape, captions } = options;
  const step = film.steps[shot.edit.step]!;
  const wide = shape === "wide";
  ctx.textBaseline = "middle";
  ctx.font = `500 ${wide ? 30 : 34}px ${UI_FONT}`;
  const day = words.day(step.at);
  const width = ctx.measureText(day).width;
  ctx.fillStyle = theme.muted;
  if (!captions || !step.title) {
    ctx.fillText(day, box.x, box.y + (wide ? box.h / 2 : 20));
    return;
  }
  ctx.fillText(day, wide ? box.x + box.w - width : box.x, wide ? box.y + box.h / 2 : box.y + 20);
  ctx.fillStyle = theme.strong;
  ctx.font = `600 ${wide ? 40 : 52}px ${UI_FONT}`;
  if (wide) ctx.fillText(fit(ctx, step.title, box.w - width - 60), box.x, box.y + box.h / 2);
  else wrap(ctx, step.title, box.w, 2).forEach((line, i) => ctx.fillText(line, box.x, box.y + 84 + i * 60));
}

/** The whole history as a line, filled up to now. */
function drawTimeline(ctx: Ctx, box: Box, film: Film, time: number, { theme, words, shape }: FrameOptions) {
  const now = film.progress.findLast((entry) => entry.at <= time);
  const before = now && film.progress.findLast((entry) => entry.at < now.at);
  const grown = now ? ease((time - now.at) / (now.end - now.at)) : 0;
  const between = (key: "files" | "added") =>
    now ? Math.max(1, Math.round((before?.[key] ?? 0) + (now[key] - (before?.[key] ?? 0)) * grown)) : 0;
  const text = now && !film.totals.partial ? words.files(between("files")) : "";
  const count = now && !film.totals.partial ? `+${between("added").toLocaleString("en")}` : "";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${shape === "wide" ? 28 : 34}px ${UI_FONT}`;
  const y = box.y + box.h / 2;
  // As wide as the last count, so that the line doesn't move.
  const widest = (pick: (entry: Film["progress"][number]) => number, words: (n: number) => string) =>
    ctx.measureText(words(Math.max(1, ...film.progress.map(pick)))).width;
  const room = film.totals.partial
    ? -40
    : widest((entry) => entry.files, words.files) + widest((entry) => entry.added, (n) => `+${n.toLocaleString("en")}`) + 24;
  ctx.fillStyle = theme.added;
  ctx.fillText(count, box.x + box.w - ctx.measureText(count).width, y);
  ctx.fillStyle = theme.muted;
  ctx.fillText(text, box.x + box.w - room, y);
  const w = box.w - room - 40;
  const share = Math.max(0, Math.min(1, (time - OPENING) / (endingAt(film) - OPENING)));
  roundedPath(ctx, { x: box.x, y: y - 4, w, h: 8 }, 4);
  ctx.fillStyle = theme.line;
  ctx.fill();
  roundedPath(ctx, { x: box.x, y: y - 4, w: Math.max(8, w * share), h: 8 }, 4);
  ctx.fillStyle = theme.accent;
  ctx.fill();
}

/** The project's name and numbers beside what became of it: the first and the last thing to see. */
function drawCard(ctx: Ctx, film: Film, options: FrameOptions, facts: Array<[string, string]>, credit = ""): Box {
  const { shape, theme, pictures, title } = options;
  const { width, height } = FRAME[shape];
  const picture = pictures.at(-1);
  const wide = shape === "wide";
  const margin = wide ? 90 : 60;
  ctx.fillStyle = theme.frame;
  ctx.fillRect(0, 0, width, height);
  const box: Box = wide
    ? { x: 760, y: margin, w: width - 760 - margin, h: height - 2 * margin }
    : { x: margin, y: margin, w: width - 2 * margin, h: 1040 };
  island(ctx, box, theme);
  ctx.save();
  roundedPath(ctx, box, 20);
  ctx.clip();
  if (picture) drawPicture(ctx, box, picture);
  else drawMap(ctx, box, film, film.duration, options);
  ctx.restore();
  const text: Box = wide ? { x: margin, y: 0, w: 590, h: height } : { x: margin, y: 1130, w: width - 2 * margin, h: 760 };
  const size = wide ? 84 : 104;
  const small = wide ? 38 : 46;
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 ${size}px ${UI_FONT}`;
  const lines = wrap(ctx, title, text.w, 3);
  const block = lines.length * size * 1.12 + 40 + facts.length * small * 1.5 + 90;
  let y = text.y + (text.h - block) / 2 + size;
  ctx.fillStyle = theme.strong;
  for (const line of lines) {
    ctx.fillText(line, text.x, y);
    y += size * 1.12;
  }
  y += 24;
  ctx.font = `500 ${small}px ${UI_FONT}`;
  for (const [fact, color] of facts) {
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, fact, text.w), text.x, y);
    y += small * 1.5;
  }
  ctx.font = `500 ${wide ? 28 : 34}px ${UI_FONT}`;
  ctx.fillStyle = theme.muted;
  ctx.fillText(fit(ctx, credit, text.w), text.x, y + 40);
  return { ...text, y: y + 10, h: 8 };
}

function drawOpening(ctx: Ctx, film: Film, options: FrameOptions) {
  const { theme, words } = options;
  const { changes, from, to } = film.totals;
  return drawCard(ctx, film, options, [
    [words.changes(changes), theme.muted],
    [words.period(from, to), theme.muted],
  ]);
}

function drawEnding(ctx: Ctx, film: Film, options: FrameOptions) {
  const { theme, words } = options;
  const { totals } = film;
  const counts: Array<[string, string]> = [
    [words.files(totals.files), theme.text],
    [words.lines(totals.added), theme.added],
  ];
  return drawCard(ctx, film, options, [[words.changes(totals.changes), theme.text], ...(totals.partial ? [] : counts)], words.credit);
}

type Card = { film: Film; options: FrameOptions; canvas: HTMLCanvasElement; below: Box };
const cards = new Map<typeof drawOpening, Card>();

/** A card as one picture, to fade and to draw only once. */
function cardOf(draw: typeof drawOpening, film: Film, options: FrameOptions): Card {
  const own = cards.get(draw);
  if (own?.film === film && own.options === options) return own;
  const canvas = document.createElement("canvas");
  Object.assign(canvas, FRAME[options.shape]);
  const card = { film, options, canvas, below: draw(canvas.getContext("2d")!, film, options) };
  cards.set(draw, card);
  return card;
}

export function drawFrame(ctx: Ctx, film: Film, time: number, options: FrameOptions): void {
  const { shape, theme, pictures } = options;
  const { width, height } = FRAME[shape];
  const margin = 44;
  const shot = shotAt(film, time);
  if (shot && time < film.duration - ENDING + 1) {
    ctx.fillStyle = theme.frame;
    ctx.fillRect(0, 0, width, height);
    const w = width - 2 * margin;
    if (shape === "wide") {
      const half = (w - margin / 2) / 2;
      const panel = { y: 124, w: half, h: height - 124 - 84 };
      drawCaption(ctx, { x: margin, y: 20, w, h: 104 }, film, shot, options);
      drawCode(ctx, { x: margin, ...panel }, shot, time, options);
      drawResult(ctx, { x: margin * 1.5 + half, ...panel }, film, time, options);
    } else {
      const area = height - 270 - 110 - margin / 2;
      const result = Math.round(area * (pictures.length ? 0.56 : 0.42));
      drawCaption(ctx, { x: margin, y: 56, w, h: 200 }, film, shot, options);
      drawResult(ctx, { x: margin, y: 270, w, h: result }, film, time, options);
      drawCode(ctx, { x: margin, y: 270 + result + margin / 2, w, h: area - result }, shot, time, options);
    }
    const footer = shape === "wide" ? 84 : 110;
    drawTimeline(ctx, { x: margin, y: height - footer, w, h: footer }, film, time, options);
  }
  if (time < OPENING + FADE) {
    const { canvas, below } = cardOf(drawOpening, film, options);
    ctx.globalAlpha = 1 - ease((time - OPENING) / FADE);
    ctx.drawImage(canvas, 0, 0);
    roundedPath(ctx, { ...below, w: Math.max(8, below.w * ease(time / OPENING)) }, 4);
    ctx.fillStyle = theme.accent;
    ctx.fill();
  }
  const ending = time - endingAt(film);
  if (ending > 0) {
    // By way of an empty frame: two maps over each other are hard to look at.
    ctx.globalAlpha = ease(ending / 0.25);
    ctx.fillStyle = theme.frame;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = ease((ending - 0.25) / 0.35);
    ctx.drawImage(cardOf(drawEnding, film, options).canvas, 0, 0);
  }
  ctx.globalAlpha = 1;
}
