/** The film: someone starts, others join, the scarf grows, and everyone is there at the end. */
import { COLUMNS, knit, LOOKS, weaver, type Look, type Scarf } from "./knit";
import { endingOf, momentsOf, type Moment } from "./moments";
import type { Person, Project } from "./project";

export type Shape = "tall" | "wide";
export const SIZE: Record<Shape, { width: number; height: number }> = { tall: { width: 1080, height: 1920 }, wide: { width: 1920, height: 1080 } };
export const HEAD_FONT = '"Bagel Fat One", "Arial Rounded MT Bold", "Noto Sans CJK SC", system-ui, sans-serif';
export const TEXT_FONT = '"Bricolage Grotesque", system-ui, "Noto Sans CJK SC", sans-serif';

const OPENING = 3.8;
/** The film is half a minute long, unless there is little to tell. */
const LENGTH = 30;
const MOMENT = 4.9;
const ENDING = 6.6;

interface Scene extends Moment {
  from: number;
  to: number;
  row: number;
}

/** Where the page lives, for whoever sees a film somewhere else. */
const ADDRESS: string = import.meta.env.VITE_ADDRESS ?? "santoshtanugula.github.io/build-film";

export interface Movie {
  duration: number;
  /** When everyone's picture is there: a video waits for it. */
  ready: Promise<void>;
  scenes: Scene[];
  draw: (ctx: CanvasRenderingContext2D, time: number, shape: Shape) => void;
}

type Ctx = CanvasRenderingContext2D;
const ease = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
/** Past its place and back, as something soft that lands. */
const land = (t: number) => {
  const x = Math.max(0, Math.min(1, t)) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};

function face(url: string, size: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    // Without it the browser won't let the video have the picture.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 12_000);
    image.src = `${url}${url.includes("?") ? "&" : "?"}s=${size}`;
  });
}

/** Words on lines of about the same length, none of them cut. */
function balance(ctx: Ctx, text: string, width: number): string[] {
  const words = text.split(" ");
  const wrap = (limit: number) => {
    const lines: string[] = [];
    for (const word of words) {
      const next = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && ctx.measureText(next).width <= limit) lines[lines.length - 1] = next;
      else lines.push(word);
    }
    return lines;
  };
  const lines = wrap(width);
  let [low, high] = [width / 2, width];
  while (high - low > 8) {
    const mid = (low + high) / 2;
    if (wrap(mid).length === lines.length && wrap(mid).every((line) => ctx.measureText(line).width <= width)) high = mid;
    else low = mid;
  }
  return wrap(high);
}

export async function makeMovie(project: Project, options: { look?: number } = {}): Promise<Movie> {
  const look: Look = LOOKS[(options.look ?? 0) % LOOKS.length]!;
  const scarf: Scarf = knit(project);
  const woven = weaver(scarf, look);
  const { start, middle } = momentsOf(project);
  const ending = endingOf(project);

  const each = Math.min(MOMENT, (LENGTH - OPENING - ENDING) / Math.max(1, middle.length));
  let time = 0;
  const scenes: Scene[] = [start, ...middle].map((moment, i) => {
    const from = time;
    time += i ? each : OPENING;
    return { ...moment, from, to: time, row: Math.max(scarf.title + 5, scarf.rowAt(moment.at)) };
  });
  // Two moments close together still knit something in between.
  for (let i = 1; i < scenes.length; i++) scenes[i]!.row = Math.min(scarf.rows.length, Math.max(scenes[i]!.row, scenes[i - 1]!.row + 4));
  const endAt = time;
  const duration = endAt + ENDING;

  const accounts = new Set(project.people.filter((person) => person.account).map((person) => person.name));
  const faces = new Map<string, HTMLImageElement>();
  const gone = new Set(project.people.filter((person) => person.hidden).map((person) => person.name));
  for (const scene of scenes) scene.who = scene.who.filter((who) => !gone.has(who));
  const starring = new Set(scenes.flatMap((scene) => scene.who));
  const crowd = project.people.filter((person) => !person.hidden).slice(0, 400);
  const few = crowd.length < 4;
  const waiting = crowd.filter((person) => person.face || starring.has(person.name));
  const load = (list: Person[]) => Promise.all(Array.from({ length: 12 }, async () => {
    for (let person = list.shift(); person; person = list.shift()) {
      const image = person.face && (await face(person.face, starring.has(person.name) ? 400 : crowd.length > 40 ? 120 : 260));
      if (image) faces.set(person.name, image);
    }
  }));
  await load(waiting.filter((person) => starring.has(person.name)));
  // The others are on screen only at the end: the film starts without them.
  const ready = load(waiting.filter((person) => !starring.has(person.name))).then(() => undefined);

  function portrait(ctx: Ctx, who: string, x: number, y: number, r: number, ring = Math.max(3, r * 0.09)) {
    if (r <= ring) return;
    const color = look.yarns[scarf.yarnOf(who)]!;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    const image = faces.get(who);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r - ring, 0, Math.PI * 2);
    if (image) {
      ctx.clip();
      ctx.drawImage(image, x - r + ring, y - r + ring, 2 * (r - ring), 2 * (r - ring));
    } else {
      // Without an account there is nothing public to show but the yarn.
      if (!accounts.has(who)) return ctx.restore();
      ctx.fillStyle = "#ffffff";
      ctx.font = `400 ${r * 0.95}px ${HEAD_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText([...who][0]!.toUpperCase(), x, y + r * 0.06);
    }
    ctx.restore();
  }

  const rowAt = (at: number) => {
    const i = scenes.findLastIndex((scene) => scene.from <= at);
    const scene = scenes[Math.max(0, i)]!;
    if (at >= endAt) return scene.row + (scarf.rows.length - scene.row) * ease((at - endAt) / 1.4);
    if (i <= 0) return Math.min(scene.row, scarf.title - 0.6 + (scene.row - scarf.title + 0.6) * ease(at / 3));
    const before = scenes[i - 1]!.row;
    const share = (at - scene.from) / (scene.to - scene.from);
    // Fast to the moment, then a few calm rows while it is read.
    return before + (scene.row - before) * (0.94 * ease(share / 0.42) + 0.06 * Math.max(0, Math.min(1, (share - 0.3) / 0.7)));
  };

  function needles(ctx: Ctx, left: number, edge: number, width: number, at: number, calm: number) {
    const swing = Math.sin(at * 9) * 0.02 * (1 - calm);
    const stick = (x: number, y: number, angle: number, length: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.lineCap = "round";
      for (const [size, color] of [[24, "#8d5a2c"], [18, "#d99a55"], [5, "#f0c48c"]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = size;
        ctx.beginPath();
        ctx.moveTo(0, size === 5 ? -4 : 0);
        ctx.lineTo(length, size === 5 ? -4 : 0);
        ctx.stroke();
      }
      ctx.fillStyle = "#8d5a2c";
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    stick(left - 70, edge - 2, swing * 0.3, width + 40);
    stick(left + width + 60, edge - 74, Math.PI - 0.13 + swing, width * 0.62);
  }

  function words(ctx: Ctx, scene: Scene, at: number, box: { x: number; y: number; w: number; h: number }, shape: Shape, first: boolean) {
    const own = at - scene.from;
    const leave = first || scene.to < endAt + 0.01 ? ease((scene.to - at) / 0.22) : 1;
    // The first frame is what people see before they press play: all of it is there.
    const enter = (delay: number) => (first ? 1 : Math.max(0, Math.min(1, (own - delay) / 0.45)));
    const big = shape === "tall" ? 132 : 112;
    const small = shape === "tall" ? 50 : 44;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const crowded = scene.who.length > 1;
    const r = crowded ? 62 : shape === "tall" ? 128 : 104;
    const shown = scene.who.slice(0, crowded ? 12 : 1);
    const inLine = Math.min(7, Math.floor((box.w + 12) / (2 * r + 12)));
    const portraits = shown.length ? (crowded ? Math.ceil(shown.length / inLine) * (2 * r + 12) : 2 * r) + 44 : 0;

    ctx.font = `500 ${small}px ${TEXT_FONT}`;
    const text = balance(ctx, scene.text, box.w);
    let size = big;
    let lines: string[];
    const tall = (size: number) => portraits + small * 1.7 + lines.length * size * 1.02 + 18 + text.length * small * 1.28;
    do {
      ctx.font = `400 ${size}px ${HEAD_FONT}`;
      lines = balance(ctx, scene.head, box.w);
      size -= 4;
    } while (size > 64 && (lines.length > 3 || tall(size + 4) > box.h || lines.some((line) => ctx.measureText(line).width > box.w)));
    size += 4;
    let y = box.y + Math.max(0, (box.h - tall(size)) / 2);

    shown.forEach((who, i) => {
      const t = first ? 1 : land((own - 0.25 - i * 0.05) / 0.5);
      if (t <= 0 || (!first && own < 0.25 + i * 0.05)) return;
      ctx.globalAlpha = leave;
      portrait(ctx, who, box.x + r + (crowded ? (i % inLine) * (2 * r + 12) : 0), y + r + (crowded ? Math.floor(i / inLine) * (2 * r + 12) : 0), r * Math.max(0.01, t));
    });
    y += portraits;
    const line = (value: string, delay: number, font: string, color: string, height: number) => {
      const t = enter(delay);
      ctx.globalAlpha = ease(t) * leave;
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.fillText(value, box.x, y + height * 0.8 + (1 - ease(t)) * 36);
      y += height;
    };
    line(scene.when, 0.1, `700 ${small}px ${TEXT_FONT}`, look.soft, small * 1.7);
    lines.forEach((value, i) => line(value, 0.18 + i * 0.09, `400 ${size}px ${HEAD_FONT}`, look.text, size * 1.02));
    y += 18;
    text.forEach((value, i) => line(value, 0.5 + i * 0.08, `500 ${small}px ${TEXT_FONT}`, look.text, small * 1.28));
    ctx.globalAlpha = 1;
  }

  const firsts = new Map<string, number>();
  for (const week of project.weeks) firsts.set(week.who, Math.min(firsts.get(week.who) ?? Infinity, week.at));
  /** Those who have joined by now, side by side: the team as it grows. */
  function team(ctx: Ctx, i: number, at: number, x: number, width: number) {
    const r = 34;
    const most = Math.floor((width - 2 * r) / (r * 1.5)) + 1;
    const by = (n: number) => crowd.filter((person) => firsts.has(person.name) && (start.who.includes(person.name) || firsts.get(person.name)! <= scenes[n]!.at)).slice(0, most).map((person) => person.name);
    const before = i ? by(i - 1) : [];
    const now = by(i).toSorted((a, b) => firsts.get(a)! - firsts.get(b)!);
    let fresh = 0;
    now.forEach((who, n) => {
      const t = i === 0 || before.includes(who) ? 1 : land((at - scenes[i]!.from - 0.5 - fresh++ * 0.05) / 0.4);
      ctx.globalAlpha = ease((endAt - at) / 0.22);
      if (t > 0) {
        ctx.beginPath();
        ctx.arc(x + r + n * r * 1.5, 96, (r + 5) * Math.max(0, t), 0, Math.PI * 2);
        ctx.fillStyle = look.back;
        ctx.fill();
        portrait(ctx, who, x + r + n * r * 1.5, 96, r * t);
      }
    });
    ctx.globalAlpha = 1;
  }

  /** Everyone, as large as fits, those with the most changes first. */
  function everyone(ctx: Ctx, at: number, box: { x: number; y: number; w: number; h: number }) {
    const own = at - endAt - 0.9;
    if (crowd.length > 24) {
      // Those with the most changes get their names.
      const h = 250;
      faceRows(ctx, own, crowd.slice(0, 5), 0, { ...box, h }, true);
      faceRows(ctx, own, crowd.slice(5), 5, { ...box, y: box.y + h + 16, h: box.h - h - 16 }, false);
    } else faceRows(ctx, own, crowd, 0, box, true);
  }
  function faceRows(ctx: Ctx, own: number, list: Person[], skipped: number, box: { x: number; y: number; w: number; h: number }, named: boolean) {
    const under = named ? 62 : 0;
    const most = few ? 480 : 270;
    let columns = 1;
    const room = (n: number) => {
      const cell = Math.min(box.w / n, most);
      return Math.ceil(list.length / n) * (cell + under) <= box.h;
    };
    while (!room(columns)) columns++;
    const cell = Math.min(box.w / columns, most);
    const gap = Math.max(3, cell * 0.06);
    const rows = Math.ceil(list.length / columns);
    const top = box.y + (box.h - rows * (cell + under)) / 2;
    list.forEach((person, i) => {
      const t = (own - ((i + skipped) / crowd.length) * 1.3) / 0.4;
      if (t <= 0) return;
      const line = Math.floor(i / columns);
      const inLine = line === rows - 1 ? list.length - line * columns : columns;
      const x = box.x + (box.w - inLine * cell) / 2 + ((i % columns) + 0.5) * cell;
      const y = top + line * (cell + under) + cell / 2;
      portrait(ctx, person.name, x, y, (cell / 2 - gap) * Math.max(0.01, land(t)));
      if (named) {
        ctx.globalAlpha = ease(t);
        const name = person.account ? `@${person.name}` : "";
        let size = 28;
        const wide = () => ((ctx.font = `500 ${size}px ${TEXT_FONT}`), ctx.measureText(name).width > cell - 6);
        while (size > 22 && wide()) size--;
        // A long name goes on two lines, best at a hyphen.
        const half = Math.ceil(name.length / 2);
        const cut = wide() ? [half, ...[1, 2, 3, 4].flatMap((n) => [half - n, half + n])].find((n) => name[n - 1] === "-") ?? half : name.length;
        ctx.fillStyle = look.soft;
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(name.slice(0, cut), x, y + cell / 2 + 24);
        ctx.fillText(name.slice(cut), x, y + cell / 2 + 24 + size);
        ctx.globalAlpha = 1;
      }
    });
  }

  return {
    duration,
    ready,
    scenes,
    draw(ctx, at, shape) {
      const { width, height } = SIZE[shape];
      const tall = shape === "tall";
      ctx.globalAlpha = 1;
      ctx.fillStyle = look.back;
      ctx.fillRect(0, 0, width, height);
      const progress = rowAt(at);
      const closing = ease((at - endAt - 0.2) / 1.1);
      // The wide frame cuts the scarf's edge, never its name.
      const left = tall ? 0 : width - woven.width + Math.min(130, (scarf.margin - 1) * (woven.width / COLUMNS));
      // At the end the scarf moves down to make room for everyone.
      const edge = (tall ? 1080 : 210) + closing * (tall ? (few ? 240 : 560) : few ? 610 : height);
      const calm = at >= endAt ? 1 : 0;
      woven.draw(ctx, left, edge, height, progress);
      const i = Math.max(0, scenes.findLastIndex((scene) => scene.from <= at));
      const scene = scenes[i]!;
      const box = tall ? { x: 76, y: 170, w: width - 152, h: 735 } : { x: 90, y: 170, w: left - 90 - 110, h: height - 260 };

      if (at < endAt) {
        const lead = scene.who[0] ?? project.people[0]?.name ?? "";
        const tip = { x: left + woven.tip(progress), y: edge - 6 };
        ctx.strokeStyle = look.yarns[scarf.yarnOf(lead)]!;
        ctx.lineWidth = 9;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        // Off the frame's edge, where the ball of yarn would be.
        ctx.bezierCurveTo(tip.x + 70, tip.y - 110, width - 160, edge - 40 + Math.sin(at * 3) * 14, width + 30, edge - 130);
        ctx.stroke();
      }
      needles(ctx, left, edge, woven.width, at, calm);
      if (at < endAt) {
        words(ctx, scene, at, box, shape, i === 0);
        if (i) team(ctx, i, at, box.x, box.w);
      }
      else {
        const t = ease((at - endAt - 0.5) / 0.5);
        ctx.globalAlpha = t;
        ctx.textAlign = tall ? "center" : "left";
        ctx.textBaseline = "alphabetic";
        const x = tall ? width / 2 : 90;
        const w = tall ? width - 120 : 640;
        let size = tall ? 104 : 96;
        let lines: string[];
        do {
          ctx.font = `400 ${size}px ${HEAD_FONT}`;
          lines = balance(ctx, ending.head, w);
          size -= 4;
        } while (size > 56 && (lines.length > (tall ? 2 : 4) || lines.some((line) => ctx.measureText(line).width > w)));
        size += 4;
        const block = lines.length * size * 1.04 + 70;
        let y = tall ? 100 : (height - block) / 2;
        ctx.fillStyle = look.text;
        for (const line of lines) {
          y += size * 1.04;
          ctx.fillText(line, x, y - size * 0.2);
        }
        ctx.font = `500 ${tall ? 44 : 38}px ${TEXT_FONT}`;
        ctx.fillStyle = look.soft;
        // Whole sentences stay together where they fit.
        const said = ending.text.replace(/\.\s+/g, ".\n").split("\n").reduce<string[]>((lines, part) => {
          const joined = lines.length ? `${lines.at(-1)} ${part}` : part;
          return lines.length && ctx.measureText(joined).width <= w ? [...lines.slice(0, -1), joined] : [...lines, part];
        }, []);
        for (const line of said.flatMap((line) => balance(ctx, line, w))) {
          y += 54;
          ctx.fillText(line, x, y);
        }
        ctx.globalAlpha = 1;
        ctx.globalAlpha = t;
        ctx.textAlign = "left";
        ctx.font = `700 ${tall ? 32 : 30}px ${TEXT_FONT}`;
        ctx.fillStyle = look.soft;
        ctx.fillText(ADDRESS, tall ? 48 : 90, tall ? edge - 40 : height - 70);
        ctx.globalAlpha = 1;
        everyone(ctx, at, tall ? { x: 48, y: y + 40, w: width - 96, h: (few ? 1280 : 1600) - y - 90 } : { x: 780, y: 60, w: width - 840, h: (few ? 760 : height) - 120 });
      }
    },
  };
}
export { LOOKS };
