// Helpers of the quick-start wizard: reading and writing options by path, the social links and navigation
// entries it offers, and the list of what the draft changes.
import type { Schema } from './Field.svelte';

type Json = Record<string, unknown>;
export type Link = { label: string; href: string; icon?: string };

const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

export const getPath = (data: unknown, path: string[]) => path.reduce<unknown>((o, k) => (isObject(o) ? o[k] : undefined), data);

/** A copy of `data` with the value at `path` set; undefined removes it, and an object it leaves empty goes too. */
export function setPath(data: Json, path: string[], value: unknown): Json {
  const [key, ...rest] = path;
  const inner = rest.length ? setPath(isObject(data[key]) ? data[key] : {}, rest, value) : value;
  const next = { ...data };
  if (inner === undefined || (rest.length && Object.keys(inner as Json).length === 0)) delete next[key];
  else next[key] = inner;
  return next;
}

/** Social links the wizard makes from a user name or an address; `read` finds the link (and that value) again. */
export const SOCIALS = [
  { label: 'GitHub', icon: 'github', hint: 'GitHub 用户名', href: (v: string) => `https://github.com/${v}`, read: /^https?:\/\/github\.com\/?([^/?#]*)/ },
  { label: 'Bilibili', icon: 'bilibili', hint: 'B 站 UID（个人空间网址里的数字）', href: (v: string) => `https://space.bilibili.com/${v}`, read: /^https?:\/\/space\.bilibili\.com\/?(\d*)/ },
  { label: '邮箱', icon: 'mail', hint: 'you@example.com', href: (v: string) => `mailto:${v}`, read: /^mailto:(.*)/ },
] as const;
export const RSS = { label: 'RSS', icon: 'rss', href: '/rss.xml', read: /\/rss\.xml$/ } as const;

/** `links` with the link `read` finds set to `link`, or taken out when `link` is null. A link already there keeps its label and icon. */
export function withLink(links: Link[], read: RegExp, link: Link | null): Link[] {
  const i = links.findIndex((l) => read.test(l.href));
  if (!link) return links.filter((_, j) => j !== i);
  if (i < 0) return [...links, link];
  return links.map((l, j) => (j === i ? { ...l, href: link.href } : l));
}

/** The pages the navigation can link to: home, archive, the optional pages the options turn on, and the site's own pages. */
export function navChoices(data: Json, root: Schema, pages: Link[]): Link[] {
  const out: Link[] = [{ label: '首页', href: '/', icon: 'home' }, { label: '归档', href: '/archive/', icon: 'archive' }];
  for (const [key, icon] of [['bookmarks', 'link'], ['bangumi', 'tv'], ['moments', 'feather'], ['projects', 'box']] as const) {
    const o = data[key];
    if (!isObject(o)) continue;
    const props = root.properties![key].properties!;
    out.push({ label: String(o.title ?? props.title.default), href: String(o.path ?? props.path.default), icon });
  }
  return [...out, ...pages];
}

const short = (v: unknown, s: Schema | undefined) => {
  if (v === undefined) return '去掉';
  if (typeof v === 'boolean') return v ? '开' : '关';
  if (typeof v === 'string' && s?.['x-labels']?.[v]) return s['x-labels'][v];
  if (typeof v === 'string') return v.length > 40 ? `${v.slice(0, 40)}…` : v || '（空）';
  if (typeof v === 'number') return String(v);
  return '';
};

/** What differs between two versions of the options, titled like the form (横幅 › 背景图); a list counts as one setting. */
export function changedSettings(root: Schema, before: unknown, after: unknown): Array<{ title: string; value: string }> {
  const out: Array<{ title: string; value: string }> = [];
  const walk = (s: Schema | undefined, a: unknown, b: unknown, titles: string[]) => {
    if (isObject(a) && isObject(b)) {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(s?.properties?.[k], a[k], b[k], [...titles, s?.properties?.[k]?.title ?? k]);
    } else if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ title: titles.join(' › '), value: isObject(b) && a === undefined ? '开启' : short(b, s) });
  };
  walk(root, before, after, []);
  return out;
}
