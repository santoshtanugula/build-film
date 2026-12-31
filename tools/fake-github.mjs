#!/usr/bin/env node
/** Answers like GitHub's API from a local clone, for trying the page without using up GitHub's limit.
 *  node tools/fake-github.mjs <port> <owner/name>=<clone>=<accounts.json> ... */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const [port, ...sources] = process.argv.slice(2);
const repos = new Map(sources.map((source) => {
  const [repo, dir, accounts] = source.split("=");
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { maxBuffer: 1 << 29 }).toString();
  const known = JSON.parse(readFileSync(accounts, "utf8"));
  const commits = git("log", "-z", "--format=%H%x1f%P%x1f%an%x1f%aI%x1f%cI%x1f%B", "HEAD").split("\0").filter(Boolean).map((line) => {
    const [sha, parents, name, authored, committed, message] = line.split("\x1f");
    return { sha, parents: parents.split(" ").filter(Boolean).map((sha) => ({ sha })), author: known[sha] ?? null, commit: { message: message.trim(), author: { name, date: authored }, committer: { date: committed } } };
  });
  return [repo.toLowerCase(), { repo, git, commits }];
}));
const WEEK = 604800;
const weekOf = (date) => { const s = Date.parse(date) / 1000; return s - ((s - 3 * 86400) % WEEK + WEEK) % WEEK; };
let asked = 0;

createServer((request, response) => {
  const url = new URL(request.url, "http://x");
  const headers = { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-expose-headers": "Link, X-RateLimit-Remaining, X-RateLimit-Reset" };
  if (url.pathname === "/asked") return response.writeHead(200, headers).end(String(asked)) && (asked = 0);
  const send = (body, status = 200) => response.writeHead(status, headers).end(JSON.stringify(body));
  asked++;
  const [, , owner, name, what, a, b] = url.pathname.split("/");
  const own = repos.get(`${owner}/${name}`.toLowerCase());
  if (!own) return send({}, 404);
  const paged = (list) => {
    const size = Number(url.searchParams.get("per_page") ?? 30);
    const page = Number(url.searchParams.get("page") ?? 1);
    const last = Math.ceil(list.length / size);
    if (page < last) headers.link = `<${url.origin}${url.pathname}?per_page=${size}&page=${page + 1}>; rel="next", <${url.origin}${url.pathname}?per_page=${size}&page=${last}>; rel="last"`;
    return send(list.slice((page - 1) * size, page * size));
  };
  const people = () => {
    const map = new Map();
    for (const commit of own.commits) {
      if (!commit.author) continue;
      if (!map.has(commit.author.login)) map.set(commit.author.login, { author: commit.author, commits: [] });
      map.get(commit.author.login).commits.push(commit);
    }
    return [...map.values()].sort((x, y) => y.commits.length - x.commits.length);
  };
  if (!what) return send({ name: own.repo.split("/")[1], full_name: own.repo, description: process.env.ABOUT ?? null, stargazers_count: 0 });
  if (what === "commits" && a) return send(own.commits.find((commit) => commit.sha === a) ?? { sha: a, parents: [], author: null, commit: { author: null, committer: { date: own.git("log", "-1", "--format=%cI", a).trim() } } });
  if (what === "commits") {
    const since = Date.parse(url.searchParams.get("since") ?? "1970-01-01T00:00:00Z");
    const until = Date.parse(url.searchParams.get("until") ?? "2100-01-01T00:00:00Z");
    return paged(own.commits.filter(({ commit }) => { const at = Date.parse(commit.committer.date); return at >= since && at <= until; }));
  }
  if (what === "contributors") return paged(people().map(({ author, commits }) => ({ ...author, contributions: commits.length })));
  if (what === "tags") return paged(own.git("for-each-ref", "refs/tags", "--format=%(refname:short) %(if)%(*objectname)%(then)%(*objectname)%(else)%(objectname)%(end)").trim().split("\n").filter(Boolean).map((line) => ({ name: line.split(" ")[0], commit: { sha: line.split(" ")[1] } })));
  if (what === "git" && a === "trees") return send({ truncated: false, tree: own.git("ls-tree", "-r", "--format=%(objecttype)", b).trim().split("\n").map((type) => ({ type })) });
  if (what === "stats") {
    own.lines ??= new Map(own.git("log", "--no-merges", "--no-renames", "--format=%x01%H", "--numstat", "HEAD").split("\x01").slice(1).map((part) => {
      const [sha, ...files] = part.trim().split("\n");
      return [sha, [0, 1].map((i) => files.filter(Boolean).reduce((sum, file) => sum + (Number(file.split("\t")[i]) || 0), 0))];
    }));
    return send(people().slice(0, 100).map(({ author, commits }) => {
      const weeks = new Map();
      for (const { sha, parents, commit } of commits) {
        if (parents.length > 1) continue;
        const w = weekOf(commit.author.date);
        const week = weeks.get(w) ?? { w, a: 0, d: 0, c: 0 };
        const [added, removed] = own.lines.get(sha);
        weeks.set(w, { w, a: week.a + added, d: week.d + removed, c: week.c + 1 });
      }
      return { author, total: commits.length, weeks: [...weeks.values()].sort((x, y) => x.w - y.w) };
    }));
  }
  send({}, 404);
}).listen(Number(port), () => console.log(`http://localhost:${port}`));
