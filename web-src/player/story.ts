/** The open project as a story. */
import { mainLine, readHistory, type FileChange, type Story } from "../film";
import type { Host, ProjectInfo } from "./host";
import type { Words } from "./text";

/** "all", the last so many changes, or what isn't committed yet. */
export type Part = "all" | "open" | number;

export interface Told {
  story: Story;
  /** New files Git doesn't know, which no patch has. */
  untracked: number;
}

/** From the repository's root to the project's: a project can be a folder of a larger repository. */
export function projectPath({ root, repository }: Pick<ProjectInfo, "root" | "repository">) {
  const inside = repository && root.startsWith(`${repository}/`) ? `${root.slice(repository.length + 1)}/` : "";
  return (path: string) => (path.startsWith(inside) ? path.slice(inside.length) : null);
}

export async function tell(
  host: Host,
  project: ProjectInfo,
  part: Part,
  words: Words,
  onProgress: (share: number) => void,
): Promise<Told> {
  const inProject = projectPath(project);
  const absolute = (path: string) => (project.root ? `${project.root}/${path}` : path);
  let open: FileChange[] = [];
  if (project.changed) {
    open = (await host.open().catch(() => [])).flatMap((file) => {
      const path = inProject(file.path);
      return path === null ? [] : [{ ...file, path }];
    });
  }
  const line = mainLine(project.commits);
  const chosen = part === "open" ? [] : part === "all" ? line : line.slice(-part);
  const history = await readHistory(
    chosen,
    project.commits,
    host.changes,
    inProject,
    onProgress,
  );
  // Always the last step: today's files have these changes, whether the film is about them or not.
  if (open.length) history.steps.push({ title: words.openTitle, at: Date.now(), files: open });
  return {
    story: {
      title: project.name,
      ...history,
      changes: history.changes + (open.length ? 1 : 0),
      read: (path) => host.text(absolute(path)).then((text) => text?.replace(/\r\n?/g, "\n") ?? null),
      image: (path) => host.image(absolute(path)),
    },
    untracked: Math.max(0, project.changed - open.length),
  };
}
