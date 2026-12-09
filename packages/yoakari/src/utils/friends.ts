// What the friends page (`friends` option) fetches at build time, through remote.ts and its cache: each friend's
// newest posts from their RSS or Atom feed, and a screenshot of their homepage from the screenshot service, cut
// to the card's size as a WebP and served from this site (routes/friend-shots/[shot].webp.ts).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import sharp from 'sharp';
import type { YoakariConfig } from '../config.ts';
import { cached, decodeText, HOUR, linkMeta, TIMEOUT, USER_AGENT } from './remote.ts';

export type Friend = NonNullable<YoakariConfig['friends']>['items'][number];
export interface FriendPost {
  title: string;
  url: string;
  date: Date;
}

/** Posts kept per friend, newest first. */
const PER_FRIEND = 5;
/** The screenshot as served: twice the width a card shows it at, in the 1200 × 630 shape of the service's shots. */
export const SHOT_WIDTH = 760;
export const SHOT_HEIGHT = 399;
const SHOTS_DIR = resolve('node_modules/.astro/yoakari-shots');

/**
 * The friend's newest posts; null when their feed can't be found or read (a warning says why). Feeds are kept an
 * hour, so a scheduled rebuild shows new posts even when the build cache survives.
 */
export async function friendPosts(friend: Friend): Promise<FriendPost[] | null> {
  const without = `the friends page shows no posts of ${friend.name}`;
  let feed = friend.feed;
  if (!feed) {
    const meta = await linkMeta(friend.url, without);
    if (!meta) return null;
    if (!meta.feed) {
      console.warn(`[yoakari] ${friend.url} names no RSS or Atom feed (<link rel="alternate">); give ${friend.name} a \`feed\` to show their posts`);
      return null;
    }
    feed = meta.feed;
  }
  const from = feed;
  const posts = await cached(`feed:${from}`, `the feed ${from}`, without, HOUR, async () => {
    const res = await fetch(from, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8' },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = decodeText(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type') ?? '');
    // JSON (the cache) has no dates: they are kept as ISO strings
    return feedPosts(xml, res.url).map((p) => ({ ...p, date: p.date.toISOString() }));
  });
  return posts && posts.map((p) => ({ ...p, date: new Date(p.date) }));
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  // dc:date → date, rdf:RDF → RDF: RSS 1.0 and the namespaced dates read like the rest
  removeNSPrefix: true,
  // a title like "2024" stays text
  parseTagValue: false,
  htmlEntities: true,
  isArray: (name) => name === 'item' || name === 'entry' || name === 'link',
});

type Node = string | { '#text'?: string; '@href'?: string; '@rel'?: string } | undefined;
type Entry = Record<string, Node> & { link?: Node[] };
const text = (node: Node) => (typeof node === 'string' ? node : node?.['#text']);

/**
 * The newest posts of an RSS 2.0, RSS 1.0 or Atom document; relative links are read against `base`. Entries
 * without a title, a date or an http(s) link are left out (nothing to show, or nowhere to sort them).
 */
function feedPosts(xml: string, base: string): Array<FriendPost> {
  type Entries = { item?: Entry[]; entry?: Entry[] };
  const doc = parser.parse(xml) as { rss?: { channel?: Entries }; feed?: Entries; RDF?: Entries };
  const root = doc.rss?.channel ?? doc.feed ?? doc.RDF;
  if (!root) throw new Error('not an RSS or Atom feed');
  const entries = root.item ?? root.entry ?? [];
  const posts: FriendPost[] = [];
  for (const e of entries) {
    const title = text(e.title)?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const links = e.link ?? [];
    // RSS: <link>url</link>; Atom: <link href> without rel, or rel="alternate"; else a permalink <guid>
    const href =
      links.map((l) => (typeof l === 'string' ? l : !l?.['@rel'] || l['@rel'] === 'alternate' ? l?.['@href'] : undefined)).find(Boolean) ??
      text(e.guid);
    const when = text(e.pubDate ?? e.published ?? e.updated ?? e.date);
    // a guid can be an id rather than an address
    if (!title || !href || !when || !URL.canParse(href.trim(), base)) continue;
    const date = new Date(when.trim());
    const url = new URL(href.trim(), base);
    if (Number.isNaN(date.getTime()) || !/^https?:$/.test(url.protocol)) continue;
    posts.push({ title, url: url.href, date });
  }
  return posts.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, PER_FRIEND);
}

/** Name of the friend's screenshot under `{friends.path}shots/`, from their address: innei.in → innei-in. */
export const shotSlug = (friend: Friend) => {
  const u = new URL(friend.url);
  return `${u.host}${u.pathname}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
};

/**
 * The file of the friend's screenshot, taken by the service in `template` ({url} → their address); null when the
 * service fails. Kept a week: sites don't change their looks often, and the service is slow (several seconds).
 */
export async function friendShotFile(friend: Friend, template: string): Promise<string | null> {
  const name = await cached(`shot:${template}:${friend.url}`, `a screenshot of ${friend.url}`, `the card of ${friend.name} has no screenshot`, 7 * 24 * HOUR, async () => {
    const res = await fetch(template.replace('{url}', encodeURIComponent(friend.url)), {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // the default service (11ty) answers a site it can't open with 200 and a placeholder SVG, and says why in a header
    const failed = res.headers.get('x-11ty-error-message');
    if (failed) throw new Error(failed.replace(/^"|"$/g, ''));
    const type = res.headers.get('content-type') ?? '';
    if (!/^image\/(jpeg|png|webp|avif)/.test(type)) throw new Error(`the service answered with ${type || 'no content type'}, not a screenshot`);
    const webp = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(SHOT_WIDTH, SHOT_HEIGHT, { fit: 'cover', position: 'top' })
      .webp({ quality: 74 })
      .toBuffer();
    const file = `${createHash('sha1').update(`${template} ${friend.url}`).digest('hex').slice(0, 16)}.webp`;
    mkdirSync(SHOTS_DIR, { recursive: true });
    writeFileSync(resolve(SHOTS_DIR, file), webp);
    return file;
  });
  if (!name) return null;
  const path = resolve(SHOTS_DIR, name);
  if (!existsSync(path)) throw new Error(`yoakari: the cache of fetched data names the screenshot ${path}, which is gone; delete node_modules/.astro/yoakari-remote.json`);
  return path;
}
