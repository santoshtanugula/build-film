/** The project as a map: a tile for each file, as large as the work in it, beside the files of its folder. */
import type { FilmFile } from "./storyboard";

export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface FileTile extends Tile {
  file: FilmFile;
}
export interface Folder extends Tile {
  name: string;
  tiles: FileTile[];
}

const MAX_FILES = 500;
const MAX_FOLDERS = 8;
/** Small files stay visible beside one of ten thousand lines. */
const weight = (file: FilmFile) => Math.max(1, file.added + file.removed) ** 0.6;
const total = (files: readonly FilmFile[]) => files.reduce((sum, file) => sum + weight(file), 0);

/** Fills `box` with one tile per weight, each as square as it can be (a squarified treemap). */
export function squarify(weights: readonly number[], box: Tile): Tile[] {
  const tiles: Tile[] = [];
  const sum = weights.reduce((a, b) => a + b, 0);
  let { x, y, w, h } = box;
  const areas = weights.map((value) => (value / sum) * w * h);
  const worst = (row: readonly number[], side: number) => {
    const area = row.reduce((a, b) => a + b, 0);
    const depth = area / side;
    return Math.max(...row.map((value) => Math.max(depth / (value / depth), value / depth / depth)));
  };
  for (let i = 0; i < areas.length;) {
    const side = Math.min(w, h);
    const row = [areas[i]!];
    while (i + row.length < areas.length) {
      const next = [...row, areas[i + row.length]!];
      if (worst(next, side) > worst(row, side)) break;
      row.push(next.at(-1)!);
    }
    const depth = row.reduce((a, b) => a + b, 0) / side;
    let at = 0;
    for (const area of row) {
      const length = area / depth;
      tiles.push(w >= h ? { x, y: y + at, w: depth, h: length } : { x: x + at, y, w: length, h: depth });
      at += length;
    }
    if (w >= h) {
      x += depth;
      w -= depth;
    } else {
      y += depth;
      h -= depth;
    }
    i += row.length;
  }
  return tiles;
}

/** The folders that share the work: a folder with most of it is opened, as long as there is room. */
export function folders(shown: readonly FilmFile[]): Array<{ name: string; files: FilmFile[] }> {
  let groups = [{ name: "", files: [...shown] }];
  const closed = new Set<string>();
  while (groups.length < MAX_FOLDERS) {
    const largest = groups.filter((group) => !closed.has(group.name)).toSorted((a, b) => total(b.files) - total(a.files))[0];
    if (!largest) break;
    const inside = new Map<string, FilmFile[]>();
    for (const file of largest.files) {
      const rest = file.path.slice(largest.name ? largest.name.length + 1 : 0);
      const folder = rest.includes("/") ? `${largest.name ? `${largest.name}/` : ""}${rest.split("/")[0]}` : largest.name;
      inside.set(folder, [...(inside.get(folder) ?? []), file]);
    }
    const parts = [...inside].map(([name, own]) => ({ name, files: own })).toSorted((a, b) => total(b.files) - total(a.files));
    const room = MAX_FOLDERS - groups.length + 1;
    if (parts.length === 1 && parts[0]!.name === largest.name) {
      closed.add(largest.name);
      continue;
    }
    // What is small or doesn't fit stays under the parent's name.
    const small = total(shown) * 0.03;
    const kept = parts.filter((part, i) => i < room - 1 && (i === 0 || part.name === largest.name || total(part.files) >= small));
    const rest = parts.filter((part) => !kept.includes(part)).flatMap((part) => part.files);
    const own = kept.find((part) => part.name === largest.name);
    if (own) own.files.push(...rest);
    else if (rest.length) kept.push({ name: largest.name, files: rest });
    closed.add(largest.name);
    groups = [...groups.filter((group) => group !== largest), ...kept];
  }
  return groups.toSorted((a, b) => total(b.files) - total(a.files));
}

export function projectMap(files: readonly FilmFile[], box: Tile, label: number, gap: number): Folder[] {
  // A file that was moved or deleted leaves its place empty, but a project isn't mostly holes.
  const kept = files.filter((file) => file.gone === null);
  const left = files.filter((file) => file.gone !== null).toSorted((a, b) => weight(b) - weight(a));
  const shown = [...kept, ...left.slice(0, Math.ceil(kept.length / 4))].toSorted((a, b) => weight(b) - weight(a)).slice(0, MAX_FILES);
  const groups = folders(shown);
  return squarify(
    groups.map((group) => total(group.files)),
    box,
  ).map((tile, i) => {
    const { name, files: own } = groups[i]!;
    const area = {
      x: tile.x + gap,
      y: tile.y + label,
      w: Math.max(1, tile.w - 2 * gap),
      h: Math.max(1, tile.h - label - gap),
    };
    const sorted = own.toSorted((a, b) => weight(b) - weight(a));
    const inner = squarify(sorted.map(weight), area);
    return { ...tile, name, tiles: inner.map((t, n) => ({ ...t, file: sorted[n]! })) };
  });
}
