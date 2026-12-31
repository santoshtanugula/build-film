import { filmEncoder, VideoUnsupportedError } from "../film/encode";
import { GitHubError, openProject, type Reader } from "../story/github";
import { without, type Project } from "../story/project";
import { HEAD_FONT, LOOKS, makeMovie, SIZE, TEXT_FONT, type Movie, type Shape } from "../story/movie";
import { film as remembered, films, FRESH, leaveOut, leftOut, remember, type Told } from "./memory";
import "./site.css";

const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const hello = get(".hello");
const main = get("main");
const problem = get(".problem");
const field = get<HTMLInputElement>("input[name=repo]");
const canvas = get<HTMLCanvasElement>("canvas");
const note = get(".note");
const controls = get(".controls");
const play = get<HTMLButtonElement>(".play");
const slider = get<HTMLInputElement>(".time");
const clock = get(".clock");
const years = get(".years");
const shapes = get(".shapes");
const colour = get<HTMLButtonElement>(".colour");
const save = get<HTMLButtonElement>(".save");
const hint = get(".hint");
const dialog = get<HTMLDialogElement>("dialog");

const ICONS = {
  play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.6v10.8L13 8z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>',
};
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

let request = 0;
/** The project on screen. GitHub is asked only for what isn't remembered. */
let told: Omit<Told, "stories"> | null = null;
let reader: { repo: string; ready: Promise<Reader> } | null = null;
let project: Project | null = null;
let waiting = 0;
let movie: Movie | null = null;
let year: number | null = null;
let look = 0;
let shape: Shape = innerWidth < innerHeight ? "tall" : "wide";
let time = 0;
let playing = false;
let saving: AbortController | null = null;

/** The minute after, so that it is never too early. */
const clockTime = (at: number) => new Date(at + 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const message = (e: unknown) => {
  if (!(e instanceof GitHubError)) return "Something went wrong. Please try again.";
  switch (e.kind) {
    case "missing":
      return "There is no public project with this link.";
    case "limit":
      return `GitHub lets everyone ask it 60 questions an hour, and yours are used up. Leave this page open: the film goes on by itself at ${clockTime(e.until)}.`;
    case "busy":
      return "GitHub is still counting this project's changes. Please try again in a minute.";
    case "empty":
      return "There are no changes to tell about yet.";
    default:
      return "GitHub didn't answer. Please try again.";
  }
};

/** Links to the films the browser remembers. */
function links(but = ""): HTMLElement[] {
  return films().filter((one) => one.repo.toLowerCase() !== but.toLowerCase()).slice(0, 4).map((one) => {
    const link = document.createElement("a");
    link.href = `#${one.repo}`;
    link.textContent = one.repo.split("/")[1]!;
    return link;
  });
}

function failed(e: unknown, go: () => void) {
  const limit = e instanceof GitHubError && e.kind === "limit";
  say(message(e), limit ? undefined : go);
  if (!limit) return;
  waiting = window.setTimeout(go, Math.max(5000, e.until + 5000 - Date.now()));
  const others = links(told?.repo ?? field.value);
  if (!others.length) return;
  const line = document.createElement("p");
  line.append("Meanwhile, watch again: ", ...others.flatMap((link, i) => (i ? [", ", link] : [link])));
  note.append(line);
}

function say(text: string, go?: () => void) {
  clearTimeout(waiting);
  note.textContent = text;
  if (go) {
    const button = document.createElement("button");
    button.textContent = "Try again";
    button.onclick = go;
    note.append(button);
  }
  canvas.hidden = Boolean(text);
}

const minutes = (seconds: number) => `0:${String(Math.floor(seconds)).padStart(2, "0")}`;

function show() {
  if (!movie) return;
  movie.draw(canvas.getContext("2d", { alpha: false })!, time, shape);
  slider.value = String(time);
  clock.textContent = `${minutes(time)} / ${minutes(movie.duration)}`;
}

function setPlaying(on: boolean) {
  playing = on;
  play.innerHTML = on ? ICONS.pause : ICONS.play;
  play.setAttribute("aria-label", on ? "Pause" : "Play");
  if (!on) return;
  let before = performance.now();
  requestAnimationFrame(function tick(now) {
    if (!playing || !movie) return;
    time = Math.min(movie.duration, time + Math.min(0.25, (now - before) / 1000));
    before = now;
    show();
    if (time >= movie.duration) setPlaying(false);
    else requestAnimationFrame(tick);
  });
}

function mark() {
  for (const button of years.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.value === String(year ?? "")));
  for (const button of shapes.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.value === shape));
}

/** Asks GitHub once per project, however many films are made of it. */
function readerOf(repo: string, own: number): Promise<Reader> {
  if (reader?.repo !== repo) {
    const ready = openProject(repo, (share) => own === request && say(`Asking GitHub… ${Math.round(share * 100)}%`));
    reader = { repo, ready };
    ready.catch(() => (reader = null));
  }
  return reader!.ready;
}

/** From memory if it is of today, else from GitHub, else from memory after all. */
async function story(repo: string, own: number): Promise<Project> {
  const known = remembered(repo)?.stories[String(year)];
  if (known && Date.now() - known.read < FRESH) return known.project;
  try {
    const found = await readerOf(repo, own);
    if (own === request) say("Finding the story…");
    const fresh = await found.read(year);
    remember({ repo, since: found.since, years: found.years }, fresh);
    return fresh;
  } catch (e) {
    if (known) return known.project;
    throw e;
  }
}

async function load() {
  const own = ++request;
  const { repo } = told!;
  setPlaying(false);
  movie = null;
  controls.inert = true;
  hint.textContent = "";
  mark();
  try {
    say("Finding the story…");
    const found = await story(repo, own);
    const next = await makeMovie(without(found, leftOut(repo)), { look });
    if (own !== request) return;
    project = found;
    movie = next;
    Object.assign(canvas, SIZE[shape]);
    canvas.setAttribute("aria-label", `Film of ${found.name}`);
    slider.max = String(next.duration);
    time = calm ? next.duration : 0;
    say("");
    controls.hidden = controls.inert = false;
    show();
    setPlaying(!calm);
  } catch (e) {
    if (own !== request) return;
    failed(e, () => void load());
    // The other stories may well be there.
    controls.inert = false;
  }
}

async function open() {
  const repo = decodeURIComponent(location.hash.slice(1)).replace(/@(\d{4})$/, "");
  const wanted = Number(/@(\d{4})$/.exec(location.hash)?.[1]);
  const own = ++request;
  saving?.abort();
  setPlaying(false);
  clearTimeout(waiting);
  hello.hidden = Boolean(repo);
  main.hidden = !repo;
  controls.hidden = true;
  problem.textContent = "";
  movie = null;
  const again = get(".again");
  const old = links();
  again.hidden = !old.length;
  again.replaceChildren("Watch again: ", ...old.flatMap((link, i) => (i ? [", ", link] : [link])));
  if (!repo) return;
  field.value = repo;
  say("Asking GitHub…");
  look = [...repo.toLowerCase()].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7) % LOOKS.length;
  try {
    const [found] = await Promise.all([
      remembered(repo) ?? readerOf(repo, own),
      document.fonts.load(`400 40px ${HEAD_FONT}`),
      document.fonts.load(`500 40px ${TEXT_FONT}`),
      document.fonts.load(`700 40px ${TEXT_FONT}`),
    ]);
    if (own !== request) return;
    told = { repo, since: found.since, years: found.years };
    year = found.years.includes(wanted) ? wanted : null;
    years.replaceChildren(
      ...[null, ...found.years].map((one) => {
        const button = document.createElement("button");
        button.type = "button";
        button.value = String(one ?? "");
        button.textContent = one ? String(one) : "Whole story";
        button.onclick = () => {
          year = one;
          void load();
        };
        return button;
      }),
    );
    years.hidden = found.years.every((one) => found.since === one);
    await load();
  } catch (e) {
    if (own === request) failed(e, () => void open());
  }
}

/** Ticks for everyone; the film is made again when somebody was left out or let in. */
function choosePeople() {
  if (!project || !told) return;
  setPlaying(false);
  const { repo } = told;
  const before = leftOut(repo);
  const out = new Set(before);
  dialog.querySelector("ul")!.replaceChildren(
    ...project.people.filter((person) => person.account).map((person) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !out.has(person.name);
      box.onchange = () => (box.checked ? out.delete(person.name) : out.add(person.name));
      label.append(box, `@${person.name}`);
      item.append(label);
      return item;
    }),
  );
  dialog.onclose = () => {
    if (out.size === before.size && [...out].every((name) => before.has(name))) return;
    leaveOut(repo, out);
    void load();
  };
  dialog.showModal();
}

async function saveVideo() {
  if (!movie || !project) return;
  if (saving) return saving.abort();
  setPlaying(false);
  const own = (saving = new AbortController());
  const film = movie;
  const own_shape = shape;
  const others = [...controls.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button:not(.save), input")];
  for (const el of others) el.disabled = true;
  hint.textContent = "";
  try {
    save.textContent = "Stop";
    await film.ready;
    own.signal.throwIfAborted();
    const target = document.createElement("canvas");
    Object.assign(target, SIZE[own_shape]);
    const ctx = target.getContext("2d", { alpha: false })!;
    const { encode } = await filmEncoder(target);
    const { extension, bytes } = await encode({
      canvas: target,
      duration: film.duration,
      draw: (at) => film.draw(ctx, at, own_shape),
      signal: own.signal,
      onProgress: (share) => (save.textContent = `Stop (${Math.round(share * 100)}%)`),
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type: `video/${extension}` }));
    link.download = `${project.name}${year ? `-${year}` : ""}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    hint.textContent = "Saved. Now show it to the people in it.";
  } catch (e) {
    if (!own.signal.aborted) hint.textContent = e instanceof VideoUnsupportedError ? "This browser can't make videos. Chrome, Edge or Safari can." : "The video could not be made. Please try again.";
  } finally {
    saving = null;
    save.textContent = "Save video";
    for (const el of others) el.disabled = false;
  }
}

const toggle = () => {
  if (!movie || saving) return;
  if (!playing && time >= movie.duration) time = 0;
  setPlaying(!playing);
};
play.onclick = canvas.onclick = toggle;
slider.oninput = () => {
  setPlaying(false);
  time = Number(slider.value);
  show();
};
for (const button of shapes.querySelectorAll("button"))
  button.onclick = () => {
    shape = button.value as Shape;
    Object.assign(canvas, SIZE[shape]);
    mark();
    show();
  };
colour.onclick = () => {
  look = (look + 1) % LOOKS.length;
  void load();
};
get(".who").onclick = choosePeople;
save.onclick = () => void saveVideo();
get<HTMLFormElement>("header form").onsubmit = (e) => {
  e.preventDefault();
  const match = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)?([\w-]+\/[\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i.exec(field.value.trim());
  if (!match) {
    location.hash = "";
    problem.textContent = "That doesn't look like a GitHub project. A link looks like github.com/owner/name.";
    return;
  }
  if (decodeURIComponent(location.hash.slice(1)) === match[1]) void open();
  else location.hash = match[1]!;
};
addEventListener("hashchange", () => void open());
void open();
