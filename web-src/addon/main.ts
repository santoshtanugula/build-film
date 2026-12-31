import { parsePatch } from "../film";
import { mount } from "../player/player";
import { ask, ide } from "./ide";

mount(document.querySelector("main")!, {
  // The IDE sends its theme a moment after the page starts.
  get dark() {
    return ide.theme?.dark ?? matchMedia("(prefers-color-scheme: dark)").matches;
  },
  project: () => ask({ op: "project" }),
  changes: async (from, to) => parsePatch(await ask<string>({ op: "patch", range: `${from}..${to}` })),
  open: async () => parsePatch((await ask<string | null>({ op: "patch" })) ?? ""),
  text: (path) => ask({ op: "text", path }),
  image: (path) => ask({ op: "image", path }),
  save: async (name, data, kind) => Boolean(await ide.saveFile({ name, data, filters: [kind] })),
  pick: async (kind) => (await ide.openFile({ filters: [kind] }))?.data ?? null,
});
