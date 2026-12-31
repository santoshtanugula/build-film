/** Reads Git's patches, and takes them back to get a file's earlier text. */
import type { FileChange, PatchRow, Step } from "./story";

/** A path as Git writes it: with quotes and escaped bytes when it has unusual characters. */
export function gitPath(raw: string): string {
  const name = raw.replace(/\t.*$/, "");
  if (!name.startsWith('"')) return name;
  const bytes: number[] = [];
  const escapes: Record<string, number> = { n: 10, t: 9, r: 13, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 };
  const body = name.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") bytes.push(...new TextEncoder().encode(body[i]));
    else if (/^[0-3][0-7]{2}/.test(body.slice(i + 1))) {
      bytes.push(parseInt(body.slice(i + 1, i + 4), 8));
      i += 3;
    } else bytes.push(escapes[body[++i]!] ?? 63);
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const strip = (path: string) => (path === "/dev/null" ? null : path.replace(/^[ab]\//, ""));

export function parsePatch(patch: string): FileChange[] {
  const files: FileChange[] = [];
  let file: FileChange | null = null;
  let hunk = -1;
  let line = 0;
  let oldLeft = 0;
  let newLeft = 0;
  for (const text of patch.split("\n")) {
    if (file && (oldLeft > 0 || newLeft > 0)) {
      const sign = (text[0] ?? " ") as PatchRow["sign"];
      if (sign === "+" || sign === "-" || sign === " ") {
        file.rows.push({ sign, text: text.slice(1).replace(/\r$/, ""), hunk, line });
        if (sign !== "+") oldLeft--;
        if (sign !== "-") {
          newLeft--;
          line++;
        }
        if (sign === "+") file.added++;
        if (sign === "-") file.removed++;
      }
      continue;
    }
    if (text.startsWith("diff --git ")) {
      // Both names are the same here unless a later line says otherwise.
      const names = text.slice(11);
      const half = names.slice(0, (names.length - 1) / 2);
      file = {
        path: strip(gitPath(half)) ?? "",
        from: null,
        created: false,
        deleted: false,
        rows: [],
        added: 0,
        removed: 0,
      };
      files.push(file);
      hunk = -1;
    } else if (!file) continue;
    else if (text.startsWith("new file mode")) file.created = true;
    else if (text.startsWith("deleted file mode")) file.deleted = true;
    else if (text.startsWith("rename from ")) file.from = gitPath(text.slice(12));
    else if (text.startsWith("rename to ")) file.path = gitPath(text.slice(10));
    else if (text.startsWith("--- ")) file.path = strip(gitPath(text.slice(4))) ?? file.path;
    else if (text.startsWith("+++ ")) file.path = strip(gitPath(text.slice(4))) ?? file.path;
    else {
      const header = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text);
      if (!header) continue;
      hunk++;
      oldLeft = Number(header[1] ?? 1);
      newLeft = Number(header[3] ?? 1);
      // An empty side names the line before it.
      line = newLeft ? Number(header[2]) - 1 : Number(header[2]);
    }
  }
  return files;
}

/** `text` as it was before `change`; null when the change isn't in it. */
export function undo(text: string, change: Pick<FileChange, "rows">): string | null {
  const lines = text.split("\n");
  const { rows } = change;
  for (let hunk = rows.at(-1)?.hunk ?? -1; hunk >= 0; hunk--) {
    const own = rows.filter((row) => row.hunk === hunk);
    const after = own.filter((row) => row.sign !== "-").map((row) => row.text);
    const before = own.filter((row) => row.sign !== "+").map((row) => row.text);
    const at = own[0]!.line;
    if (!after.every((row, i) => lines[at + i] === row)) return null;
    lines.splice(at, after.length, ...before);
  }
  return lines.join("\n");
}

/**
 * The text of the chosen files after each step that changed them, from today's text back.
 * Keys are `step:path`; a text that can't be told is missing.
 */
export async function textsAlong(
  steps: readonly Step[],
  chosen: (path: string) => boolean,
  read: (path: string) => Promise<string | null>,
): Promise<Map<string, string>> {
  const texts = new Map<string, string>();
  const now = new Map<string, string | null>();
  for (let i = steps.length - 1; i >= 0; i--) {
    // A step read in parts can have a file twice, the later change last.
    for (const change of steps[i]!.files.toReversed()) {
      if (!chosen(change.path)) continue;
      if (!now.has(change.path)) {
        // oxlint-disable-next-line no-await-in-loop -- newest first
        now.set(change.path, change.deleted ? "" : await read(change.path));
      }
      const text = now.get(change.path) ?? null;
      if (text !== null && !change.deleted && !texts.has(`${i}:${change.path}`)) texts.set(`${i}:${change.path}`, text);
      const before = text === null || change.created ? null : undo(text, change);
      now.delete(change.path);
      if (!change.created) now.set(change.from ?? change.path, before);
    }
  }
  return texts;
}
