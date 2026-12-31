/** What a film is made of. Whoever has a project's history (a plugin, a web page, a script) provides one. */
export interface Story {
  /** The project's name, shown first. The user can change it. */
  title: string;
  steps: Step[];
  /** Changes the steps stand for: a long history has several in one step. */
  changes: number;
  /** Some of the history couldn't be read, so line totals would be wrong. */
  partial: boolean;
  /** Today's text of a file; null when it is missing, binary or too large. */
  read: (path: string) => Promise<string | null>;
  /** Today's picture file as a data URL. */
  image: (path: string) => Promise<string | null>;
}

export interface Step {
  title: string;
  /** Milliseconds since 1970. */
  at: number;
  /** Everything that changed since the step before. */
  files: FileChange[];
  /** What the title is about, when the step stands for several changes. */
  shown?: FileChange[];
}

export interface FileChange {
  /** From the project's root, with forward slashes. */
  path: string;
  /** Its earlier name, when the change renamed it. */
  from: string | null;
  created: boolean;
  deleted: boolean;
  rows: PatchRow[];
  added: number;
  removed: number;
}

export interface PatchRow {
  sign: "+" | "-" | " ";
  text: string;
  /** Lines of one hunk belong together. */
  hunk: number;
  /** Its line in the new text, counted from 0. */
  line: number;
}
