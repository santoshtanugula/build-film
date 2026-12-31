/**
 * The web pages a project has, as they looked along the way: a page is drawn as an SVG image, in
 * which the browser runs no script and loads nothing.
 */
import { textsAlong } from "./patch";
import { isGenerated, redact } from "./privacy";
import type { Step, Story } from "./story";
import type { Film, FilmPicture } from "./storyboard";

export const PAGE_WIDTH = 1200;
export const PAGE_HEIGHT = 1240;
/** How often a page that is being written is drawn again. */
const STEPS = 6;

// oxlint-disable-next-line no-control-regex -- they are what it removes
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;

/** The project's own pages, near its root. One deep inside belongs to a test, a sample or a tool. */
const isPage = (path: string) => /^(?:(?:public|src|site|www|web|app|client|docs|static)\/)?[^/]+\.x?html?$/i.test(path);
const isStyle = (path: string) => /\.css$/i.test(path);
const dirname = (path: string) => path.split("/").slice(0, -1).join("/");

/** The project file a page's reference names; null for anything else. */
export function localFile(page: string, href: string): string | null {
  const clean = href.replace(/[?#].*$/, "");
  if (!clean || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(clean)) return null;
  const parts = clean.startsWith("/") ? [] : dirname(page).split("/").filter(Boolean);
  for (const part of clean.split("/")) {
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else if (part && part !== ".") {
      try {
        parts.push(decodeURIComponent(part));
      } catch {
        return null;
      }
    }
  }
  return parts.join("/") || null;
}

/** A style sheet for the drawn page: its root there is the `html` element, not the document's. */
const pageStyles = (css: string) => css.replace(/:root\b/g, "html").replace(/@import[^;]*;/g, "");

/** `html` as a self-contained SVG image. `style` and `image` give the project files the page links to. */
export async function pageSvg(
  html: string,
  style: (href: string) => string | null | Promise<string | null>,
  image: (src: string) => Promise<string | null>,
): Promise<string | null> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, noscript, iframe, object, embed, template").forEach((el) => el.remove());
  // A page that a script fills in is blank without it.
  if (!doc.body.textContent?.trim() && !doc.querySelector("img, svg, canvas, input")) return null;
  await Promise.all(
    [...doc.querySelectorAll("link")].map(async (link) => {
      const css = link.relList.contains("stylesheet") ? await style(link.getAttribute("href") ?? "") : null;
      if (css === null) return link.remove();
      const el = doc.createElement("style");
      el.textContent = css;
      link.replaceWith(el);
    }),
  );
  doc.querySelectorAll("style").forEach((el) => {
    el.textContent = pageStyles(el.textContent ?? "");
  });
  await Promise.all(
    [...doc.querySelectorAll("img")].map(async (el) => {
      const src = el.getAttribute("src") ?? "";
      el.removeAttribute("srcset");
      el.removeAttribute("loading");
      if (src.startsWith("data:")) return;
      const data = await image(src);
      if (data) el.setAttribute("src", data);
      else el.removeAttribute("src");
    }),
  );
  const root = doc.documentElement;
  const base = doc.createElement("style");
  base.textContent = "html{display:block;min-height:100%;background:Canvas;color-scheme:light;overflow:hidden}" +
    // The page colour fills the window, as it does in a browser.
    `body{min-height:${PAGE_HEIGHT}px;box-sizing:border-box}`;
  doc.head.prepend(base);
  // Control characters are valid in HTML and not in XML.
  const xhtml = new XMLSerializer().serializeToString(root).replace(CONTROL_CHARACTERS, "");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}">` +
    `<foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`
  );
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/** Whether the webview lets the film read back what it drew: some call any SVG image foreign. */
function readable(image: HTMLImageElement): boolean {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.drawImage(image, 0, 0, 1, 1);
  try {
    ctx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

/** The first `share` of a page's body: what a reader has seen typed so far. */
export function partialPage(html: string, share: number): string {
  if (share >= 1) return html;
  const body = /<body[^>]*>/i.exec(html);
  // The head is there from the start: a page without its styles isn't what anybody saw.
  const from = body ? body.index + body[0].length : 0;
  const lines = html.slice(from).split("\n");
  const cut = lines.slice(0, Math.ceil(lines.length * share)).join("\n");
  // Never end inside a tag.
  return html.slice(0, from) + cut.replace(/<[^>]*$/, "");
}

/** Whether the project is made of pages. An app has one or two that only its script fills in. */
export function isSite(steps: readonly Step[]): boolean {
  let pages = 0;
  let all = 0;
  for (const { path, added } of steps.flatMap((step) => step.files)) {
    if (isGenerated(path)) continue;
    all += added;
    if (isPage(path) || isStyle(path)) pages += added;
  }
  return pages > all * 0.35;
}

/** Pictures of the pages the story wrote, drawn again as each shot changes them. */
export async function pagePictures(film: Film, story: Pick<Story, "steps" | "read" | "image">): Promise<FilmPicture[]> {
  if (!isSite(story.steps) || !film.shots.some(({ edit }) => isPage(edit.path) || isStyle(edit.path))) return [];
  const texts = await textsAlong(story.steps, (path) => isPage(path) || isStyle(path), story.read);
  const today = new Map<string, Promise<string | null>>();
  const images = new Map<string, Promise<string | null>>();
  const once = <T>(cache: Map<string, Promise<T>>, key: string, load: (key: string) => Promise<T>) => {
    if (!cache.has(key)) cache.set(key, load(key));
    return cache.get(key)!;
  };
  const touched = new Set(story.steps.flatMap((step) => step.files.map((file) => file.path)));
  const textAt = async (path: string, step: number): Promise<string | null> => {
    if (!touched.has(path)) return once(today, path, story.read);
    for (let i = step; i >= 0; i--) {
      const text = texts.get(`${i}:${path}`);
      if (text !== undefined) return text;
    }
    return null;
  };

  /** The page a style sheet belongs to: the last one changed, else the index beside or above it. */
  const pageOf = async (path: string, step: number): Promise<string | null> => {
    if (isPage(path)) return path;
    if (!isStyle(path)) return null;
    for (let i = step; i >= 0; i--) {
      const page = story.steps[i]!.files.find((file) => isPage(file.path) && !file.deleted);
      if (page) return page.path;
    }
    const dir = dirname(path);
    for (const candidate of [`${dir}/index.html`, `${dirname(dir)}/index.html`]) {
      const clean = candidate.replace(/^\//, "");
      // oxlint-disable-next-line no-await-in-loop -- the nearest page wins
      if ((await textAt(clean, step)) !== null) return clean;
    }
    return null;
  };

  const pictures: FilmPicture[] = [];
  const written = new Set<string>();
  for (const shot of film.shots) {
    const { step, path, created } = shot.edit;
    // oxlint-disable-next-line no-await-in-loop -- in film order, one page in memory at a time
    const page = await pageOf(path, step);
    // oxlint-disable-next-line no-await-in-loop -- see above
    const html = page && (await textAt(page, step));
    if (!page || !html) continue;
    const typed = page === path && created && !written.has(page);
    written.add(page);
    const steps = typed ? STEPS : 1;
    for (let part = 1; part <= steps; part++) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- see above
        const svg = await pageSvg(
          redact(partialPage(html, part / steps)),
          (href) => {
            const file = localFile(page, href);
            return file ? textAt(file, step) : null;
          },
          async (src) => {
            const file = localFile(page, src);
            return file ? once(images, file, story.image) : null;
          },
        );
        if (!svg) continue;
        // oxlint-disable-next-line no-await-in-loop -- see above
        const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        if (!readable(image)) return [];
        pictures.push({
          at: shot.start + (shot.end - shot.start) * (typed ? (part / steps) * 0.75 : 0.5),
          image,
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT,
        });
      } catch {
        // A page the browser can't draw has no picture; the film shows the files instead.
      }
    }
  }
  return pictures;
}
