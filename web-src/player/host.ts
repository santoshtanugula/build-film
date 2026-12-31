/** What the player needs from where it runs: the IDE, or a web page with a server that has Git. */
import type { Commit, FileChange } from "../film";

export interface ProjectInfo {
  name: string;
  root: string;
  repository: string | null;
  /** Files that aren't committed. */
  changed: number;
  commits: Commit[];
  locale: string;
}

export interface FileKind {
  name: string;
  extensions: string[];
}

export interface Host {
  dark: boolean;
  /** Start with the shape for phones. */
  tall?: boolean;
  project: () => Promise<ProjectInfo>;
  /** What changed between two commits. */
  changes: (from: string, to: string, counts: boolean) => Promise<FileChange[]>;
  /** What isn't committed. */
  open: () => Promise<FileChange[]>;
  text: (path: string) => Promise<string | null>;
  image: (path: string) => Promise<string | null>;
  /** False when the user cancelled. */
  save: (name: string, data: Uint8Array<ArrayBuffer>, kind: FileKind) => Promise<boolean>;
  pick: (kind: FileKind) => Promise<Uint8Array | null>;
}
