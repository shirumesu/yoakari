// Data from other sites, fetched at build time: link cards and GitHub cards in posts, and the friends page.
// Answers are kept in the site's node_modules/.astro/ (Astro's cache folder; builds run from the site folder, and
// Cloudflare's build cache keeps it between builds), each for as long as its caller says, so repeated builds and
// dev restarts don't ask again. A request that fails logs a warning and returns null; the page then shows what it
// has without it (the card drawn from what the Markdown says, a friend without a screenshot...) and the build goes on.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface LinkMeta {
  title?: string;
  description?: string;
  /** Absolute URL of the page's preview image (og:image). */
  image?: string;
  siteName?: string;
  /** Absolute URL of the page's icon (<link rel="icon">). */
  icon?: string;
  /** Absolute URL of the RSS or Atom feed the page announces (<link rel="alternate">). */
  feed?: string;
}

export interface GithubRepo {
  /** `owner/name` as GitHub spells it. */
  name: string;
  description?: string;
  stars: number;
  forks: number;
  /** Main language, as GitHub's linguist names it. */
  language?: string;
  /** Linguist's colour for the language, for the few dozen common ones. */
  languageColor?: string;
  /** SPDX id, e.g. MIT. */
  license?: string;
  url: string;
  archived: boolean;
}

const CACHE_FILE = resolve('node_modules/.astro/yoakari-remote.json');
export const HOUR = 60 * 60 * 1000;
export const TIMEOUT = 8000;
export const USER_AGENT = 'Mozilla/5.0 (compatible; yoakari link preview)';

type Cache = Record<string, { at: number; data: unknown }>;
let cache: Cache | undefined;
const pending = new Map<string, Promise<unknown>>();

function readCache(): Cache {
  if (!existsSync(CACHE_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Cache;
  } catch (err) {
    throw new Error(`yoakari: the cache of fetched cards (${CACHE_FILE}) is not valid JSON, delete it: ${(err as Error).message}`);
  }
}

function remember(key: string, data: unknown) {
  // re-read first: the integration and the pages run as separate copies of this module and share the file
  cache = { ...readCache(), ...cache, [key]: { at: Date.now(), data } };
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  writeFileSync(`${CACHE_FILE}.tmp`, JSON.stringify(cache));
  renameSync(`${CACHE_FILE}.tmp`, CACHE_FILE);
}

/**
 * `load()`'s answer for `key`, from the cache while it is younger than `maxAge`. When it fails: null, and a
 * warning naming `what` could not be fetched and what the page does without it (`without`).
 */
export function cached<T>(key: string, what: string, without: string, maxAge: number, load: () => Promise<T>): Promise<T | null> {
  cache ??= readCache();
  const hit = cache[key];
  if (hit && Date.now() - hit.at < maxAge) return Promise.resolve(hit.data as T);
  let job = pending.get(key) as Promise<T | null> | undefined;
  if (!job) {
    job = load().then(
      (data) => {
        remember(key, data);
        return data;
      },
      (err: Error) => {
        const reason = err.name === 'TimeoutError' ? 'no answer in time' : err.message;
        console.warn(`[yoakari] could not fetch ${what} (${reason}); ${without}`);
        return null;
      },
    );
    pending.set(key, job);
  }
  return job;
}

/** Title, description, image, site name, icon and feed of a web page, from its <head> (Open Graph first). */
export function linkMeta(url: string, without = 'the card shows only what the Markdown says'): Promise<LinkMeta | null> {
  return cached(`page:${url}`, url, without, 24 * HOUR, async () => {
    const res = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get('content-type');
    if (!type || !/html/i.test(type)) throw new Error(`not an HTML page (${type})`);
    return pageMeta(decodeText(new Uint8Array(await res.arrayBuffer()), type), res.url);
  });
}

/** A GitHub repository's card data (api.github.com; `GITHUB_TOKEN` raises the rate limit from 60 an hour). */
export function githubRepo(repo: string): Promise<GithubRepo | null> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`yoakari: "${repo}" is not a GitHub repository, write it as owner/name`);
  return cached(`github:${repo}`, `the GitHub repository ${repo}`, 'the card shows only the repository name', 24 * HOUR, async () => {
    const token = process.env.GITHUB_TOKEN;
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': USER_AGENT,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) {
      const limited = (res.status === 403 || res.status === 429) && !token;
      throw new Error(`HTTP ${res.status}${limited ? ', probably the rate limit: set GITHUB_TOKEN' : ''}`);
    }
    const r = (await res.json()) as {
      full_name: string;
      html_url: string;
      description: string | null;
      stargazers_count: number;
      forks_count: number;
      language: string | null;
      license: { spdx_id: string } | null;
      archived: boolean;
    };
    return {
      name: r.full_name,
      url: r.html_url,
      ...(r.description ? { description: r.description } : {}),
      stars: r.stargazers_count,
      forks: r.forks_count,
      ...(r.language ? { language: r.language, ...(LANGUAGE_COLORS[r.language] ? { languageColor: LANGUAGE_COLORS[r.language] } : {}) } : {}),
      // NOASSERTION: a licence file GitHub could not match to a known licence
      ...(r.license && r.license.spdx_id !== 'NOASSERTION' ? { license: r.license.spdx_id } : {}),
      archived: r.archived,
    };
  });
}

/** A page or feed as text, in the charset its header, <meta charset> or <?xml encoding?> names (UTF-8 if none does). */
export function decodeText(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head)?.[1] ??
    'utf-8';
  return new TextDecoder(charset).decode(bytes);
}

function pageMeta(html: string, pageUrl: string): LinkMeta {
  const end = html.search(/<\/head>/i);
  const head = end > 0 ? html.slice(0, end) : html;
  const meta = new Map<string, string>();
  for (const [tag] of head.matchAll(/<meta\s[^>]*>/gi)) {
    const a = attributes(tag);
    const key = (a.property ?? a.name)?.toLowerCase();
    if (key && a.content && !meta.has(key)) meta.set(key, clean(a.content));
  }
  let icon: string | undefined;
  let feed: string | undefined;
  for (const [tag] of head.matchAll(/<link\s[^>]*>/gi)) {
    const a = attributes(tag);
    const rel = a.rel?.toLowerCase().split(/\s+/) ?? [];
    if (!a.href) continue;
    if (!icon && rel.includes('icon')) icon = a.href;
    if (!feed && rel.includes('alternate') && /^application\/(rss|atom)\+xml$/i.test(a.type ?? '')) feed = a.href;
  }
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(head)?.[1];
  const absolute = (u: string | undefined) => (u ? new URL(u, pageUrl).href : undefined);
  const out: LinkMeta = {
    title: meta.get('og:title') ?? meta.get('twitter:title') ?? (title ? clean(title) : undefined),
    description: meta.get('og:description') ?? meta.get('description') ?? meta.get('twitter:description'),
    image: absolute(meta.get('og:image') ?? meta.get('og:image:url') ?? meta.get('twitter:image')),
    siteName: meta.get('og:site_name') ?? meta.get('application-name'),
    icon: absolute(icon && clean(icon)),
    feed: absolute(feed && clean(feed)),
  };
  // JSON (the cache) has no undefined: leave the missing fields out
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v)) as LinkMeta;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Character references decoded, whitespace collapsed. */
function clean(text: string): string {
  return text
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, ref: string) => {
      if (ref[0] !== '#') return ENTITIES[ref.toLowerCase()] ?? all;
      return String.fromCodePoint(ref[1] === 'x' || ref[1] === 'X' ? Number.parseInt(ref.slice(2), 16) : Number(ref.slice(1)));
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** github-linguist's colours for common languages (GitHub's API names the language but not its colour). */
const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#3178c6', JavaScript: '#f1e05a', Python: '#3572A5', Rust: '#dea584', Go: '#00ADD8', Java: '#b07219',
  Kotlin: '#A97BFF', Swift: '#F05138', C: '#555555', 'C++': '#f34b7d', 'C#': '#178600', 'Objective-C': '#438eff',
  Ruby: '#701516', PHP: '#4F5D95', Lua: '#000080', Shell: '#89e051', PowerShell: '#012456', HTML: '#e34c26',
  CSS: '#663399', SCSS: '#c6538c', Vue: '#41b883', Svelte: '#ff3e00', Astro: '#ff5a03', MDX: '#fcb32c',
  Dart: '#00B4AB', Zig: '#ec915c', Haskell: '#5e5086', Elixir: '#6e4a7e', Erlang: '#B83998', Scala: '#c22d40',
  Clojure: '#db5855', OCaml: '#ef7a08', 'F#': '#b845fc', Julia: '#a270ba', R: '#198CE7', Perl: '#0298c3',
  Nix: '#7e7eff', Dockerfile: '#384d54', Makefile: '#427819', 'Jupyter Notebook': '#DA5B0B', TeX: '#3D6117',
  'Vim Script': '#199f4b', 'Emacs Lisp': '#c065db', Markdown: '#083fa1', Assembly: '#6E4C13', Solidity: '#AA6746',
};
