/** The film maker. It knows nothing about where a story comes from or where the video goes. */
import { highlight } from "./highlight";
import { pagePictures } from "./pages";
import type { Story } from "./story";
import { storyboard, type Film, type FilmPicture } from "./storyboard";

export type { Film, FilmPicture } from "./storyboard";
export type { FileChange, Step, Story } from "./story";
export { loadImage } from "./pages";
export { parsePatch } from "./patch";

/** Null when the story has no line of code to show. */
export async function makeFilm(story: Story): Promise<{ film: Film; pictures: FilmPicture[] } | null> {
  const film = storyboard(story);
  if (!film) return null;
  for (const { edit } of film.shots) highlight(edit.path, edit.rows);
  return { film, pictures: await pagePictures(film, story) };
}
export { drawFrame, FRAME, THEMES, UI_FONT, CODE_FONT, type FilmShape, type FilmWords, type FrameOptions } from "./scene";
export { filmEncoder, VideoUnsupportedError } from "./encode";
export { mainLine, readHistory, type Commit, type History } from "./history";
