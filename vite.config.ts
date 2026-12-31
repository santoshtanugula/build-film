import { defineConfig } from "vitest/config";

/** `vite build` makes the OpenIDEA plugin's page, `vite build --mode site` the web site. */
export default defineConfig(({ mode }) => ({
  root: mode === "site" ? "web-src/site" : "web-src/addon",
  base: "./",
  build: {
    outDir: mode === "site" ? "../../dist-site" : "../../web",
    emptyOutDir: true,
    target: "safari16",
    modulePreload: false,
  },
  publicDir: mode === "site" ? "public" : false,
  test: { root: "web-src", environment: "jsdom" },
}));
