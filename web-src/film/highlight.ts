/** Colours code as an editor would. */
import hljs from "highlight.js/lib/common";
import type { FilmRow, Token } from "./storyboard";

const ALIASES: Record<string, string> = { vue: "xml", svelte: "xml", astro: "xml", mdx: "markdown", mjs: "javascript", cjs: "javascript", mts: "typescript", cts: "typescript", toml: "ini", dockerfile: "bash" };

function languageOf(path: string): string | null {
  const ext = path.split("/").at(-1)!.split(".").at(-1)!.toLowerCase();
  const name = ALIASES[ext] ?? ext;
  return hljs.getLanguage(name) ? name : null;
}

const decode = (text: string) =>
  text.replace(/&(lt|gt|quot|#x27|amp);/g, (_, name: string) => ({ lt: "<", gt: ">", quot: '"', "#x27": "'", amp: "&" })[name]!);

/** Gives each row its colours. Rows are read as one text, so that a comment over several lines is one. */
export function highlight(path: string, rows: FilmRow[]): void {
  const language = languageOf(path);
  if (!language || !rows.length) return;
  const html = hljs.highlight(rows.map((row) => row.text).join("\n"), { language, ignoreIllegals: true }).value;
  const open: string[] = [];
  let row = 0;
  let at = 0;
  for (const [piece] of html.matchAll(/<span class="[^"]*">|<\/span>|[^<]+/g)) {
    if (piece.startsWith("<span")) open.push(piece.slice(13, -2).replace("hljs-", "").split(" ")[0]!);
    else if (piece === "</span>") open.pop();
    else {
      // The language a page embeds isn't a colour of its own.
      const kind = open.findLast((name) => name && !name.startsWith("language-"));
      decode(piece)
        .split("\n")
        .forEach((text, i) => {
          if (i > 0) {
            row++;
            at = 0;
          }
          if (kind && text) rows[row]?.tokens.push({ from: at, to: at + text.length, kind } satisfies Token);
          at += text.length;
        });
    }
  }
}
