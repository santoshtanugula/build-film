/** What a film needs to know of a project, wherever it was read. */
export interface Person {
  /** The name on GitHub, or the name in the change when it belongs to no account. */
  name: string;
  /** An account on GitHub: shown with an @. */
  account: boolean;
  face: string | null;
  changes: number;
  /** Asked to be left out: no name, no picture. Still counted. */
  hidden?: boolean;
}

export interface Change {
  at: number;
  who: string | null;
  merge: boolean;
  /** Made by a bot or a coding agent. */
  machine?: boolean;
  /** Made by a coding agent, or by a person with one. */
  ai?: boolean;
  title?: string;
}

/** One person's week. */
export interface Week {
  at: number;
  who: string;
  changes: number;
  added: number;
  removed: number;
}

export interface Version {
  name: string;
  at: number;
}

/** Whose work the changes are. When not every change was read, only what coding agents made at the least. */
export interface Credit {
  ai: number;
  /** By people, with a coding agent. */
  withAi: number;
  bots: number;
  /** By people, only to bring in what was made before. */
  merges: number;
}

export interface Project {
  name: string;
  /** What its owner says it is. */
  about: string;
  stars: number;
  /** Null for the whole story. */
  year: number | null;
  from: number;
  to: number;
  changes: number;
  credit: Credit;
  /** Changes made before the year. */
  before: number;
  /** Most changes first. Without bots. */
  people: Person[];
  /** Whether every change was read, and so everyone is in `people`. */
  complete: boolean;
  weeks: Week[];
  /** Lines that came and went, by week. */
  lines: Week[];
  start: { at: number; who: string | null; files: number | null };
  /** The first change by a second person. */
  joined: { at: number; who: string } | null;
  busiest: { at: number; changes: number; who: string | null; own: number; people: string[] } | null;
  quietYear: { year: number; changes: number } | null;
  silence: { from: number; to: number; who: string | null } | null;
  versions: Version[];
  /** What was made, in the words of whoever made it; only when every change was read. */
  made: Array<{ at: number; title: string; nth: number }>;
  /** People whose first change ever was in the year. */
  newcomers: string[];
}

/** Lists by what `key` says of each entry. */
export function group<T, K>(list: readonly T[], key: (entry: T) => K): Map<K, T[]> {
  const own = new Map<K, T[]>();
  for (const entry of list) {
    const of = own.get(key(entry));
    if (of) of.push(entry);
    else own.set(key(entry), [entry]);
  }
  return own;
}

export const DAY = 86_400_000;
export const yearOf = (at: number) => new Date(at).getUTCFullYear();
export const dayOf = (at: number) => Math.floor(at / DAY) * DAY;

const BOTS = /\[bot\]$|(?:^|[-_])bot$|^(?:invalid-email-address|lovable|gpt-engineer|bolt-new|v0|replit-agent|dependabot|greenkeeper|renovate|snyk|github-actions|actions-user|web-flow|codecov|mergify|imgbot|allcontributors|semantic-release|copilot|claude|cursoragent|devin-ai-integration)(?:$|[-_[])/i;
export const isBot = (name: string, type = "User") => type === "Bot" || BOTS.test(name);

const AGENTS = /^(?:lovable|gpt-engineer|bolt-new|v0|replit-agent|copilot|claude|cursoragent|cursor|devin-ai-integration|google-labs-jules|chatgpt-codex-connector|codex|openhands|sweep-ai|aider)(?:$|[-_[])/i;
export const isAgent = (name: string) => AGENTS.test(name);
/** Agents sign beside the person by address: a name alone could be anyone's. */
export const madeWithAgent = (message: string) =>
  /^co-authored-by:.*<(?:noreply@anthropic\.com|cursoragent@cursor\.com|(?:no-?reply|codex)@openai\.com|noreply@aider\.chat|openhands@all-hands\.dev|[^>]*\b(?:copilot|lovable-dev|gpt-engineer-app|devin-ai-integration|google-labs-jules|chatgpt-codex-connector)(?:\[bot\])?@users\.noreply\.github\.com)>/im.test(message);

export function creditOf(changes: readonly Change[]): Credit {
  const count = (test: (change: Change) => boolean | undefined) => changes.filter(test).length;
  return {
    ai: count(({ machine, ai }) => machine && ai),
    withAi: count(({ machine, ai, merge }) => !machine && !merge && ai),
    bots: count(({ machine, ai }) => machine && !ai),
    merges: count(({ machine, merge }) => !machine && merge),
  };
}

/** "feat(cart): add totals (#12)" is "Add totals" to a viewer. Null for what only means something to those who code. */
export function plainTitle(title: string): string | null {
  const whole = title.split("\n")[0]!.replace(/^[a-z]+(?:\([^)]*\))?!?:\s+/, "").replace(/\s*\(#\d+\)$/, "").replace(/\.$/, "").trim();
  // "Add the Today screen: morning brief, spend and limits": what comes before says enough.
  const plain = /^((?:add|new|introduce|create|build|show|let|make|launch)\b[^:]{8,}):\s/i.exec(whole)?.[1] ?? whole;
  if (/^(?:fix|update|remove|drop|use|move|rename|handle|improve|clean|delete|bump|merge|revert|initial|wip|address|apply|sync|minor|small|more|don't|no\b|stop)/i.test(plain)) return null;
  if (/^(?:chore|ci|tests?|docs|style|build|refactor|revert)\b.*:/i.test(title) || /\b(?:tests?|lint|types?|config|deps|dependenc|refactor|typo|changelog|readme|ci|workflow|merge|bump|fixture|stub|mock|api|sdk|json|script|env|url|http|cli|npm|pr\b|repo|commit|contribut|template|licen|badge|guide)/i.test(plain)) return null;
  if (/;/.test(plain) || (/: /.test(plain) && plain.length > 48)) return null;
  // Names from the code, paths and addresses.
  if (plain.length < 12 || plain.length > 64 || /[_`/\\{}<>@=[\]()#]|[a-z][A-Z]|\.\w/.test(plain)) return null;
  return plain[0]!.toUpperCase() + plain.slice(1);
}

/** The project without the people who don't want to be in the film. The numbers stay: they did the work. */
export function without(project: Project, left: ReadonlySet<string>): Project {
  return left.size ? { ...project, people: project.people.map((person) => (left.has(person.name) ? { ...person, face: null, account: false, hidden: true } : person)) } : project;
}

export function busiestDay(changes: readonly Change[]): Project["busiest"] {
  const days = group(changes.filter((change) => !change.merge), (change) => dayOf(change.at));
  let best: [number, Change[]] | null = null;
  for (const entry of days) if (!best || entry[1].length > best[1].length) best = entry;
  if (!best) return null;
  const top = [...group(best[1].filter((change) => change.who), (change) => change.who)].toSorted((a, b) => b[1].length - a[1].length)[0];
  return { at: best[0], changes: best[1].length, who: top?.[0] ?? null, own: top?.[1].length ?? 0, people: [...new Set(best[1].flatMap((change) => change.who ?? []))] };
}

export function longestSilence(changes: readonly Change[]): Project["silence"] {
  const line = changes.toSorted((a, b) => a.at - b.at);
  let best: Project["silence"] = null;
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1]!.at, line[i]!.at];
    if (!best || to - from > best.to - best.from) best = { from, to, who: line[i]!.who };
  }
  return best;
}
