# Build Film

**The people behind your project, in 30 seconds.** Paste a GitHub link, watch the film, save the video.

### [▶ Make yours](https://santoshtanugula.github.io/build-film/)

<img src="docs/film.webp" width="100%" alt="A film of the project story-to-feed-studio, knitted as a scarf">

Your project is knitted as a scarf. Each person has their own yarn, busy months are patterned and quiet ones plain. The film stops at the turning points: who started it, who joined, the busiest day, the long silence. It ends with everyone who built it.

- Works for one person and for hundreds
- The whole story, or just this year
- Phone or wide shape, saved as an MP4
- Someone would rather not be in it? Take away their tick

## Run it

You need [Node.js](https://nodejs.org) 22.12 or later.

```sh
npm install
npx vite --mode site           # try it on your computer
npx vite build --mode site     # dist-site: plain files for any web host
```

There is no server and nothing to sign in to. Your browser asks GitHub directly. GitHub answers 60 questions an hour to each visitor, and a film takes 8 to 40 of them. When they are used up, the page says when it goes on, and goes on by itself.

## What it reads, what it shows

| | |
| --- | --- |
| **Reads** | The public history of the project you paste: dates, titles and authors of changes, versions, stars |
| **Shows** | Names and pictures of GitHub accounts, counted facts, and for small projects a few titles of changes |
| **Never shows** | Email addresses, or the names of people without a GitHub account |
| **AI** | Named beside the people when it wrote, or helped write, a tenth of the work or more. The last frame says how many changes were by AI, made with AI, or only merges. Counted from accounts and from signatures such as `Co-authored-by: Claude` |
| **Bots** | Get no face. The last frame says how many changes were theirs, when it is a tenth or more |
| **Keeps** | The last few films and the people you left out, in your own browser |

Every number is counted from GitHub's answers. Nothing is made up or guessed by AI.

## In OpenIDEA

The same project is a plugin for [OpenIDEA](https://github.com/l0ng-ai/openidea), and works on private code too: **Tools › Watch Project as Film**. That film shows the code being written and the result taking shape.

![The film of a small shop's site, inside OpenIDEA](docs/film.png)

It is made on your computer, from the Git history, and never leaves it. Emails, home folders and what looks like a password or key are masked, but watch the film before you share it.

| Permission | Why |
| --- | --- |
| Read version control state | The history the film tells |
| Read files in the open project | Pictures and styles of the pages it shows |

## Change it

```sh
npx tsc --noEmit && npx vitest run && npx vite build
cargo test && openidea-plugin build
openidea-plugin link           # loads this folder in OpenIDEA
```

| Folder | What it does |
| --- | --- |
| `web-src/story` | The film of the people |
| `web-src/site` | The web page around it |
| `web-src/film`, `web-src/player` | The film of the code, and its screen |
| `web-src/addon`, `src` | The OpenIDEA plugin |

To try the page without using up GitHub's limit, `tools/fake-github.mjs` answers like GitHub from a local clone. Set `VITE_GITHUB` to its address. If you host your own page, set `VITE_ADDRESS` to its address: the last frame shows it.

## Licence

[Apache-2.0](LICENSE). The fonts Inter, JetBrains Mono, Bagel Fat One and Bricolage Grotesque are under the SIL Open Font License, see [LICENSES.txt](web-src/fonts/LICENSES.txt). Code is coloured with [highlight.js](https://github.com/highlightjs/highlight.js), [BSD-3-Clause](web-src/film/HIGHLIGHT.JS-LICENSE.txt).
