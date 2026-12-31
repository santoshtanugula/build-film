/** What a film shows and when. Pure: `scene.ts` draws it, `encode.ts` turns it into a video. */
import { isGenerated, isPrivateFile, redact } from "./privacy";
import type { FileChange, Step, Story } from "./story";

export const FILM_SECONDS = 30;
export const OPENING = 2.4;
export const ENDING = 3.8;
const MAX_SHOTS = 13;
const MIN_SHOT = 1.5;
const MAX_SHOT = 4;
const MAX_ROWS = 60;

/** One colour class over part of a row. */
export interface Token {
  from: number;
  to: number;
  kind: string;
}

export interface FilmRow {
  sign: "+" | "-" | " ";
  text: string;
  tokens: Token[];
}

/** One changed file of one step. */
export interface FilmEdit {
  step: number;
  path: string;
  name: string;
  rows: FilmRow[];
  added: number;
  removed: number;
  created: boolean;
  deleted: boolean;
  /** Its earlier name, when it moved. */
  from: string | null;
}

export interface FilmShot {
  edit: FilmEdit;
  start: number;
  end: number;
}

export interface FilmFile {
  path: string;
  name: string;
  added: number;
  removed: number;
  /** When it first appears, in film seconds. */
  at: number;
  /** When it was changed again. */
  again: number[];
  /** When it was deleted or moved away; null while it is there. */
  gone: number | null;
}

/** A picture of the result: drawn from `at` until the next one. */
export interface FilmPicture {
  at: number;
  image: CanvasImageSource;
  width: number;
  height: number;
}

export interface Film {
  duration: number;
  steps: ReadonlyArray<{ title: string; at: number }>;
  shots: FilmShot[];
  /** Totals after each edit, reached between `at` and `end`. */
  progress: Array<{ at: number; end: number; files: number; added: number }>;
  files: FilmFile[];
  totals: { changes: number; files: number; added: number; removed: number; from: number; to: number; partial: boolean };
}

/** Unchanged lines around a change help a reader, but a film has no time for many. */
function filmRows(change: FileChange): FilmRow[] {
  // A film has time for one place of a file: the one with most new lines.
  const sizes = new Map<number, number>();
  for (const row of change.rows) if (row.sign === "+") sizes.set(row.hunk, (sizes.get(row.hunk) ?? 0) + 1);
  const main = [...sizes].toSorted((a, b) => b[1] - a[1])[0]?.[0];
  const rows = change.rows.filter((row, i, all) => {
    if (row.hunk !== main) return false;
    if (row.sign !== " ") return true;
    return all.slice(Math.max(0, i - 2), i + 3).some((near) => near.sign !== " " && near.hunk === row.hunk);
  });
  return rows.slice(0, MAX_ROWS).map(({ sign, text }) => ({ sign, text: redact(text.slice(0, 400)), tokens: [] }));
}

export function filmEdits(steps: readonly Step[], of: "files" | "shown"): FilmEdit[] {
  return steps.flatMap((step, index) =>
    (step[of] ?? step.files)
      .filter(({ path }) => !isPrivateFile(path) && !isGenerated(path))
      .map(
        (change): FilmEdit => ({
          step: index,
          path: change.path,
          name: redact(change.path),
          rows: of === "shown" && change.added ? filmRows(change) : [],
          added: change.added,
          removed: change.removed,
          created: change.created,
          deleted: change.deleted,
          from: change.from,
        }),
      ),
  );
}

const shotSeconds = (edit: FilmEdit) => Math.min(MAX_SHOT, MIN_SHOT + Math.sqrt(edit.rows.length) * 0.34);

const TESTS =
  /(?:^|\/)(?:tests?|__tests__|spec|fixtures|e2e|\.github|docs?)\/|\.(?:test|spec)\.|(?:^|\/)(?:test_[^/]*|[^/]*_test|tests?)\.\w+$/i;

/** What people see and what does the work come before settings, tests and notes. */
export function interest(path: string): number {
  if (TESTS.test(path)) return -4;
  if (/\.(?:x?html?|vue|svelte|[jt]sx|astro|css|scss|less)$/i.test(path)) return 4;
  if (/\.(?:json|ya?ml|toml|xml|ini|cfg|txt|gradle|properties)$|(?:^|\/)\.[^/]+$|ignore$|(?:^|\/)LICENSE/i.test(path)) return -5;
  if (/\.(?:md|mdx|rst)$/i.test(path)) return -2;
  return 2;
}

/** The edits that get a shot, in order: something from the whole story, then what is worth most. */
function chooseShots(edits: readonly FilmEdit[]): FilmEdit[] {
  const shown = edits.filter((edit) => edit.rows.length > 0);
  const best = (list: readonly FilmEdit[]) =>
    list.toSorted((a, b) => weight.get(b)! - weight.get(a)!)[0];
  const seen = new Set<string>();
  const weight = new Map(
    shown.map((edit) => {
      const first = !seen.has(edit.path);
      seen.add(edit.path);
      return [edit, interest(edit.path) + Math.min(6, Math.sqrt(edit.added)) + (first ? 3 : 0)] as const;
    }),
  );
  if (shown.length <= MAX_SHOTS) return shown;
  const kept = new Set<FilmEdit>();
  // One shot for each part of the history, so that a film never spends itself on one big change.
  const steps = [...new Set(shown.map((edit) => edit.step))];
  const parts = Math.min(steps.length, MAX_SHOTS);
  for (let part = 0; part < parts; part++) {
    const own = new Set(
      steps.slice(Math.floor((part * steps.length) / parts), Math.floor(((part + 1) * steps.length) / parts)),
    );
    const pick = best(shown.filter((edit) => own.has(edit.step)));
    if (pick) kept.add(pick);
  }
  while (kept.size < MAX_SHOTS) kept.add(best(shown.filter((edit) => !kept.has(edit)))!);
  return shown.filter((edit) => kept.has(edit));
}

/** Lays a story out over the film; null when it has no line of code to show. */
export function storyboard(story: Pick<Story, "steps" | "changes" | "partial">): Film | null {
  const edits = filmEdits(story.steps, "files");
  const chosen = chooseShots(filmEdits(story.steps, "shown"));
  if (!chosen.length) return null;
  const natural = chosen.reduce((sum, edit) => sum + shotSeconds(edit), 0);
  const scale = Math.min(1, (FILM_SECONDS - OPENING - ENDING) / natural);
  let at = OPENING;
  const shots = chosen.map((edit): FilmShot => {
    const start = at;
    at += shotSeconds(edit) * scale;
    return { edit, start, end: at };
  });

  const files = new Map<string, FilmFile>();
  const progress: Film["progress"] = [];
  let added = 0;
  let removed = 0;
  for (const edit of edits) {
    // An edit without a shot of its own counts with the next one.
    const { start, end } =
      shots.find((shot) => shot.edit.step === edit.step && shot.edit.path === edit.path) ??
      shots.find((shot) => shot.edit.step >= edit.step) ??
      shots.at(-1)!;
    added += edit.added;
    removed += edit.removed;
    const moved = edit.from ? files.get(edit.from) : undefined;
    if (moved) moved.gone = start;
    const file = files.get(edit.path);
    if (file) {
      file.gone = null;
      file.added += edit.added;
      file.removed += edit.removed;
      if (start > (file.again.at(-1) ?? file.at)) file.again.push(start);
    } else {
      const { path, name } = edit;
      files.set(path, { path, name, added: edit.added, removed: edit.removed, at: start, again: [], gone: null });
    }
    if (edit.deleted) files.get(edit.path)!.gone = start;
    progress.push({ at: start, end: start + (end - start) * 0.75, files: [...files.values()].filter((own) => own.gone === null).length, added });
  }
  // Edits of one step can count with different shots.
  progress.sort((a, b) => a.at - b.at || a.added - b.added);
  const { steps, changes, partial } = story;
  return {
    // In tenths, so that a slider reaches the end.
    duration: Math.round((at + ENDING) * 10) / 10,
    steps: steps.map((step) => ({ title: redact(step.title), at: step.at })),
    shots,
    progress,
    files: [...files.values()],
    totals: {
      changes,
      files: [...files.values()].filter((file) => file.gone === null).length,
      added,
      removed,
      from: Math.min(...steps.map((step) => step.at)),
      to: Math.max(...steps.map((step) => step.at)),
      partial,
    },
  };
}

/** The shot on screen at `time`; the last one stays up under the ending. */
export const shotAt = (film: Film, time: number): FilmShot | null =>
  film.shots.findLast((shot) => shot.start <= time) ?? null;

/** The share of a shot's lines typed at `time`: they are all there for its last quarter. */
export const typedShare = (shot: FilmShot, time: number): number =>
  Math.max(0, Math.min(1, (time - shot.start) / ((shot.end - shot.start) * 0.75)));

export const endingAt = (film: Film) => film.duration - ENDING;
