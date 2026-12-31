import "./style.css";
import {
  CODE_FONT,
  drawFrame,
  filmEncoder,
  FRAME,
  loadImage,
  mainLine,
  makeFilm,
  THEMES,
  UI_FONT,
  VideoUnsupportedError,
  type Film,
  type FilmPicture,
  type FilmShape,
  type FrameOptions,
} from "../film";
import type { Host, ProjectInfo } from "./host";
import { tell, type Part } from "./story";
import { wordsOf } from "./text";

const MARKUP = `
<div class="stage"><canvas role="img" hidden></canvas><div class="note" role="status"></div></div>
<div class="controls" hidden>
  <div class="row">
    <button class="icon play" type="button"></button>
    <input class="time" type="range" min="0" step="0.1" />
    <output class="clock"></output>
    <progress hidden max="1"></progress>
    <button class="cancel" type="button" hidden></button>
    <button class="more" type="button" aria-expanded="false"></button>
    <button class="primary save" type="button"></button>
  </div>
  <div class="row options">
    <input class="title" type="text" maxlength="80" spellcheck="false" />
    <select class="part"></select>
    <select class="shape"></select>
    <select class="look"></select>
    <label><input class="captions" type="checkbox" checked /><span></span></label>
    <label><input class="credit" type="checkbox" checked /><span></span></label>
    <button class="picture" type="button"></button>
  </div>
  <p class="hint" hidden></p>
</div>`;

const ICONS = {
  play: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.6v10.8L13 8z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>',
};
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Puts the film of the host's project into `root`. */
export function mount(root: HTMLElement, host: Host): void {
  root.innerHTML = MARKUP;
  root.classList.add("player");
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const canvas = get<HTMLCanvasElement>("canvas");
  const note = get(".note");
  const controls = get(".controls");
  const play = get<HTMLButtonElement>(".play");
  const slider = get<HTMLInputElement>(".time");
  const clock = get(".clock");
  const progress = get<HTMLProgressElement>("progress");
  const cancel = get<HTMLButtonElement>(".cancel");
  const save = get<HTMLButtonElement>(".save");
  const title = get<HTMLInputElement>(".title");
  const part = get<HTMLSelectElement>(".part");
  const shape = get<HTMLSelectElement>(".shape");
  const look = get<HTMLSelectElement>(".look");
  const captions = get<HTMLInputElement>(".captions");
  const credit = get<HTMLInputElement>(".credit");
  const picture = get<HTMLButtonElement>(".picture");
  const hint = get(".hint");
  const more = get<HTMLButtonElement>(".more");
  const extra = get(".options");

  let words = wordsOf(navigator.language);
  let locale = navigator.language;
  let project: ProjectInfo;
  let made: { film: Film; pictures: FilmPicture[] } | null = null;
  let result: FilmPicture | null = null;
  let options: FrameOptions;
  let time = 0;
  let playing = false;
  let saving: AbortController | null = null;
  let request = 0;

  function say(head: string, help = "", again = false) {
    note.replaceChildren();
    const strong = document.createElement("strong");
    strong.textContent = head;
    note.append(strong);
    if (help) note.append(help);
    if (again) {
      const button = document.createElement("button");
      button.textContent = words.retry;
      button.onclick = () => void start();
      note.append(button);
    }
    canvas.hidden = true;
  }

  const number = (n: number) => n.toLocaleString(locale);
  const day = (at: number) => new Date(at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });

  function setOptions() {
    options = {
      title: title.value.trim() || project.name,
      shape: shape.value as FilmShape,
      theme: THEMES[look.value as "light" | "dark"],
      pictures: [...(made?.pictures ?? []), ...(result ? [result] : [])],
      captions: captions.checked,
      words: {
        changes: (n) => words.changes(n, number(n)),
        files: (n) => words.files(n, number(n)),
        lines: (n) => words.lines(n, number(n)),
        day,
        period: (from, to) => (day(from) === day(to) ? day(to) : words.period(day(from), day(to))),
        credit: credit.checked ? words.madeWith : "",
      },
    };
    Object.assign(canvas, FRAME[options.shape]);
    canvas.setAttribute("aria-label", words.filmOf(options.title));
    show();
  }

  const minutes = (seconds: number) => `0:${String(Math.floor(seconds)).padStart(2, "0")}`;

  function show() {
    if (!made) return;
    drawFrame(canvas.getContext("2d", { alpha: false })!, made.film, time, options);
    slider.value = String(time);
    clock.textContent = `${minutes(time)} / ${minutes(made.film.duration)}`;
  }

  function setPlaying(on: boolean) {
    playing = on;
    play.innerHTML = on ? ICONS.pause : ICONS.play;
    play.title = on ? words.pause : words.play;
    play.setAttribute("aria-label", play.title);
    if (!on) return;
    let before = performance.now();
    requestAnimationFrame(function tick(now) {
      if (!playing || !made) return;
      // A tab in the background gets no frames: go on from where it was.
      time = Math.min(made.film.duration, time + Math.min(0.25, (now - before) / 1000));
      before = now;
      show();
      if (time >= made.film.duration) setPlaying(false);
      else requestAnimationFrame(tick);
    });
  }

  function toggle() {
    if (!made || saving) return;
    if (!playing && time >= made.film.duration) time = 0;
    setPlaying(!playing);
  }

  const option = (value: string, text: string) => new Option(text, value);

  async function load() {
    const own = ++request;
    setPlaying(false);
    made = null;
    save.disabled = play.disabled = slider.disabled = true;
    say(words.loading);
    try {
      const chosen: Part = part.value === "all" || part.value === "open" ? part.value : Number(part.value);
      const { story, untracked } = await tell(host, project, chosen, words, (share) => {
        if (own === request) say(share < 1 ? `${words.loading} ${Math.round(share * 100)}%` : words.drawing);
      });
      const next = await makeFilm(story);
      if (own !== request) return;
      const missing = part.value === "open" ? untracked : 0;
      hint.hidden = !missing;
      hint.textContent = missing ? words.untracked(missing) : "";
      if (!next) return say(words.noCode, words.noCodeHelp);
      made = next;
      if (result) result.at = next.film.shots.at(-1)!.end - 0.6;
      note.replaceChildren();
      canvas.hidden = false;
      save.disabled = play.disabled = slider.disabled = false;
      slider.max = String(next.film.duration);
      time = calm ? next.film.duration - 0.1 : 0;
      setOptions();
      setPlaying(!calm);
    } catch (e) {
      if (own === request) say(words.failed, e instanceof Error ? e.message : String(e), true);
    }
  }

  async function start() {
    say(words.loading);
    try {
      project = await host.project();
    } catch (e) {
      return say(words.failed, e instanceof Error ? e.message : String(e), true);
    }
    locale = project.locale || locale;
    words = wordsOf(locale);
    document.documentElement.lang = locale;
    if (!project.commits.length) return say(words.noGit, words.noGitHelp, true);
    title.value ||= project.name.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
    title.setAttribute("aria-label", words.title);
    title.placeholder = words.title;
    const line = mainLine(project.commits);
    part.setAttribute("aria-label", words.range);
    part.replaceChildren(
      // The IDE gives the last thousand commits at most.
      option("all", line[0]!.parents.length ? words.latest(line.length) : words.all),
      ...[200, 50, 10].filter((n) => n < line.length).map((n) => option(String(n), words.latest(n))),
      ...(project.changed ? [option("open", words.open)] : []),
    );
    shape.setAttribute("aria-label", words.shape);
    shape.replaceChildren(option("wide", words.wide), option("tall", words.tall));
    if (host.tall) shape.value = "tall";
    look.setAttribute("aria-label", words.look);
    look.replaceChildren(option("dark", words.dark), option("light", words.light));
    look.value = host.dark ? "dark" : "light";
    captions.nextElementSibling!.textContent = words.captions;
    credit.nextElementSibling!.textContent = words.credit;
    picture.textContent = words.picture;
    save.textContent = words.save;
    more.textContent = words.options;
    cancel.textContent = words.cancel;
    slider.setAttribute("aria-label", words.position);
    progress.setAttribute("aria-label", words.saving);
    controls.hidden = false;
    // A canvas doesn't wait for fonts.
    await Promise.allSettled([
      document.fonts.load(`400 27px ${CODE_FONT}`),
      ...[500, 600, 700].map((weight) => document.fonts.load(`${weight} 40px ${UI_FONT}`)),
    ]);
    await load();
  }

  async function choosePicture() {
    if (result) {
      result = null;
      picture.textContent = words.picture;
      return setOptions();
    }
    const file = await host.pick({ name: words.images, extensions: ["png", "jpg", "jpeg", "webp", "gif"] });
    if (!file || !made) return;
    const url = URL.createObjectURL(new Blob([file.slice()]));
    try {
      const image = await loadImage(url);
      result = { at: made.film.shots.at(-1)!.end - 0.6, image, width: image.naturalWidth, height: image.naturalHeight };
      picture.textContent = words.noPicture;
      setPlaying(false);
      time = made.film.duration - 0.1;
      setOptions();
    } catch (e) {
      hint.hidden = false;
      hint.textContent = `${words.failed}: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function saveVideo() {
    if (!made || saving) return;
    setPlaying(false);
    const own = (saving = new AbortController());
    const { film } = made;
    const frame = options;
    const busy = (on: boolean) => {
      for (const el of controls.querySelectorAll<HTMLInputElement>("button, input, select")) el.disabled = on;
      cancel.disabled = false;
      progress.hidden = cancel.hidden = !on;
      save.hidden = on;
    };
    busy(true);
    hint.hidden = true;
    progress.value = 0;
    try {
      const target = document.createElement("canvas");
      Object.assign(target, FRAME[frame.shape]);
      const ctx = target.getContext("2d", { alpha: false })!;
      const { encode } = await filmEncoder(target);
      const { extension, bytes } = await encode({
        canvas: target,
        duration: film.duration,
        draw: (at) => drawFrame(ctx, film, at, frame),
        signal: own.signal,
        onProgress: (share) => (progress.value = share),
      });
      const name = `${frame.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "film"}.${extension}`;
      const saved = await host.save(name, bytes, { name: words.video, extensions: [extension] });
      if (saved) {
        hint.hidden = false;
        hint.textContent = words.saved;
      }
    } catch (e) {
      if (own.signal.aborted) return;
      hint.hidden = false;
      hint.textContent = `${words.saveFailed}: ${e instanceof VideoUnsupportedError ? words.noVideo : e instanceof Error ? e.message : String(e)}`;
    } finally {
      saving = null;
      busy(false);
    }
  }

  more.onclick = () => more.setAttribute("aria-expanded", String(extra.classList.toggle("shown")));
  play.onclick = canvas.onclick = toggle;
  slider.oninput = () => {
    setPlaying(false);
    time = Number(slider.value);
    show();
  };
  title.oninput = shape.onchange = look.onchange = captions.onchange = credit.onchange = setOptions;
  part.onchange = () => void load();
  picture.onclick = () => void choosePicture();
  save.onclick = () => void saveVideo();
  cancel.onclick = () => saving?.abort();

  void start();
}
