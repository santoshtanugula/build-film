/** Turns a list of commits into a story, whatever its length and wherever the patches come from. */
import { isGenerated } from "./privacy";
import type { FileChange, Step } from "./story";
import { interest } from "./storyboard";

export interface Commit {
  id: string;
  /** Milliseconds since 1970. */
  at: number;
  title: string;
  parents: readonly string[];
}

/** Git's name for a project without files. */
export const NOTHING: Record<number, string> = {
  40: "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
  64: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321",
};

/** More steps than a film can show, so that it can pick; few enough to load quickly. */
export const MAX_STEPS = 26;

/** One line of history, oldest first: a merged branch counts as the merge that brought it. */
export function mainLine(newestFirst: readonly Commit[]): Commit[] {
  const byId = new Map(newestFirst.map((commit) => [commit.id, commit]));
  const line: Commit[] = [];
  for (let commit = newestFirst[0]; commit; commit = byId.get(commit.parents[0] ?? "")) line.push(commit);
  return line.reverse();
}

/** The commits a commit of the main line stands for: a merge has those of its branch. */
function meant(commit: Commit, byId: ReadonlyMap<string, Commit>, main: ReadonlySet<string>): Commit[] {
  const own = [commit];
  let next = byId.get(commit.parents[1] ?? "");
  while (next && !main.has(next.id) && own.length < 40) {
    own.unshift(next);
    next = byId.get(next.parents[0] ?? "");
  }
  return own;
}

/**
 * `line` in at most `max` runs of neighbours. Half by number and half by time: a project with a busy
 * first year still shows the years after it.
 */
export function runs(line: readonly Commit[], max = MAX_STEPS): Commit[][] {
  if (line.length <= max) return line.map((commit) => [commit]);
  const first = line[0]!.at;
  const span = Math.max(1, line.at(-1)!.at - first);
  const out: Commit[][] = Array.from({ length: max }, () => []);
  let furthest = 0;
  line.forEach((commit, i) => {
    const time = Math.max(0, Math.min(1, (commit.at - first) / span));
    // Clocks differ: a later commit never goes to an earlier run.
    furthest = Math.max(furthest, Math.min(max - 1, Math.floor(((i / line.length + time) / 2) * max)));
    out[furthest]!.push(commit);
  });
  return out.filter((run) => run.length > 0);
}

/** How much a change gives a film to show. */
const substance = (files: readonly FileChange[]) =>
  Math.max(0, ...files.filter(({ path }) => !isGenerated(path)).map((file) => interest(file.path) + Math.min(8, Math.sqrt(file.added))));

/** How well a title tells a viewer what is new. */
function worth(title: string): number {
  if (MERGE.test(title)) return 0;
  if (/^(?:chore|ci|test|tests|docs|style|build|refactor|revert)\b|\b(?:bump|typo|lint|changelog|release|version|wip)\b/i.test(title))
    return 1;
  return /^feat\b|^(?:\w+(?:\([^)]*\))?!?:\s*)?(?:add|new|introduce|support|create|build|show|let|make|first|launch)\b/i.test(title) ? 3 : 2;
}

/** How many changes of a run are looked at to find the one to show. */
const TRIED = 4;

const MISSING = /unable to read|bad object|(?:bad|unknown|ambiguous) (?:revision|argument)|invalid revision/i;

const MERGE = /^Merge (?:pull request|branch|remote-tracking|tag|commit)\b/;
/** "feat(cart): add totals (#12)" is "Add totals" to a viewer. */
export function plainTitle(title: string): string {
  const plain = title
    .replace(/^[a-z]+(?:\([^)]*\))?!?:\s+/, "")
    .replace(/\s*\(#\d+\)$/, "")
    .trim();
  return plain ? plain[0]!.toUpperCase() + plain.slice(1) : title;
}

export interface History {
  steps: Step[];
  changes: number;
  partial: boolean;
}

/**
 * `changes` gives what changed between two commits. With `counts`, only pages and style sheets need
 * their lines. It may fail, when the change is too large or the project's copy doesn't go back that far.
 */
export async function readHistory(
  line: readonly Commit[],
  /** Those of merged branches too. */
  all: readonly Commit[],
  changes: (from: string, to: string, counts: boolean) => Promise<FileChange[]>,
  inProject: (path: string) => string | null = (path) => path,
  onProgress: (share: number) => void = () => {},
): Promise<History> {
  const groups = runs(line);
  const byId = new Map(all.map((commit) => [commit.id, commit]));
  const main = new Set(line.map((commit) => commit.id));
  let partial = false;
  let done = 0;
  const steps = await Promise.all(
    groups.map(async (group): Promise<Step | null> => {
      const before = (commit: Commit) => commit.parents[0] ?? NOTHING[commit.id.length]!;
      const read = async (from: Commit, to: Commit, counts: boolean): Promise<FileChange[]> =>
        (await changes(before(from), to.id, counts)).flatMap((file) => {
          const path = inProject(file.path);
          return path === null ? [] : [{ ...file, path, from: file.from && inProject(file.from) }];
        });
      const candidates = group.flatMap((commit) => meant(commit, byId, main));
      /** A run too large for one patch is read in parts. */
      const readRun = (own: readonly Commit[]): Promise<FileChange[]> =>
        read(own[0]!, own.at(-1)!, candidates.length > 1).catch(async (e: unknown) => {
          // Smaller parts don't help a copy of the project that lacks this part of its past.
          if (own.length === 1 || MISSING.test(String(e))) {
            partial = true;
            return [];
          }
          const half = own.length >> 1;
          return [...(await readRun(own.slice(0, half))), ...(await readRun(own.slice(half)))];
        });
      const all = readRun(group);
      let named = group.at(-1)!;
      let shown: FileChange[] | null = null;
      if (candidates.length > 1) {
        const tried = candidates.toReversed().toSorted((a, b) => worth(b.title) - worth(a.title)).slice(0, TRIED);
        const patches = await Promise.all(tried.map((commit) => read(commit, commit, false).catch(() => [])));
        const value = (i: number) => worth(tried[i]!.title) * 1.5 + substance(patches[i]!);
        const best = tried.map((_, i) => i).reduce((a, b) => (value(b) > value(a) ? b : a));
        named = tried[best]!;
        shown = patches[best]!.length ? patches[best]! : null;
      }
      const files = await all;
      onProgress(++done / groups.length);
      const step = { title: plainTitle(named.title), at: named.at, files: files.length ? files : (shown ?? []), shown: shown ?? undefined };
      return step.files.length ? step : null;
    }),
  );
  return { steps: steps.filter((step) => step !== null), changes: line.length, partial };
}
