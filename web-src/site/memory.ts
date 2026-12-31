/** What the browser remembers between visits: projects already read, and who was left out. */
import type { Project } from "../story/project";

export interface Told {
  repo: string;
  since: number;
  years: number[];
  stories: Record<string, { read: number; project: Project }>;
}

/** Its number goes up when what a project holds changes, so nothing older is read. */
const FILMS = "build-film:films-2";
try {
  localStorage.removeItem("build-film:films");
} catch {
  // A browser that keeps nothing has nothing to clear.
}
const LEFT = "build-film:left-out";
const MOST = 8;
/** After a day GitHub is asked again, if it answers. */
export const FRESH = 86_400_000;

function get<T>(key: string, none: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? none;
  } catch {
    return none;
  }
}
function set(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const films = () => get<Told[]>(FILMS, []);
export const film = (repo: string) => films().find((one) => same(one.repo, repo));

export function remember(told: Omit<Told, "stories">, project: Project): void {
  const stories = { ...film(told.repo)?.stories, [String(project.year)]: { read: Date.now(), project } };
  const list = [{ ...told, stories }, ...films().filter((one) => !same(one.repo, told.repo))].slice(0, MOST);
  // A browser gives a page about five megabytes: the oldest films make room.
  while (list.length && !set(FILMS, list)) list.pop();
}

const all = () => get<Record<string, string[]>>(LEFT, {});
export const leftOut = (repo: string) => new Set(all()[repo.toLowerCase()] ?? []);
export function leaveOut(repo: string, names: ReadonlySet<string>): void {
  const { [repo.toLowerCase()]: _, ...others } = all();
  set(LEFT, names.size ? { ...others, [repo.toLowerCase()]: [...names] } : others);
}
