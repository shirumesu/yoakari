// Small files the build leaves next to the pages for the host and for crawlers.
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `_headers` (Cloudflare Workers / Pages, Netlify): the files in Astro's assets folder have a hash in their names,
 * so browsers may keep them for a year without asking again. Without this Cloudflare serves them with
 * `max-age=0, must-revalidate`, and every page view re-checks each script, stylesheet, font and image.
 * A site's own `public/_headers` stays, after these rules (a later rule can override them).
 */
export async function writeHeaders(outDir: URL, base: string, assetsDir: string) {
  const file = new URL('_headers', outDir);
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const rules = `${prefix}${assetsDir}/*\n  Cache-Control: public, max-age=31536000, immutable\n`;
  const own = existsSync(file) ? await readFile(file, 'utf8') : '';
  await writeFile(file, own ? `${rules}\n${own}` : rules);
}

/**
 * When each post last changed, by its URL path, for the sitemap's `<lastmod>`: read from the built pages'
 * `article:modified_time` (or `article:published_time`), which Seo.astro writes from the frontmatter.
 */
export async function postDates(outDir: URL, base: string): Promise<Map<string, Date>> {
  const root = fileURLToPath(outDir);
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const dates = new Map<string, Date>();
  for (const page of (await readdir(root, { recursive: true })).filter((f) => f.endsWith('index.html'))) {
    const head = (await readFile(join(root, page), 'utf8')).split('</head>', 1)[0];
    const time = /<meta property="article:modified_time" content="([^"]+)"/.exec(head) ?? /<meta property="article:published_time" content="([^"]+)"/.exec(head);
    if (!time) continue;
    const dir = page.replace(/\\/g, '/').replace(/index\.html$/, '');
    dates.set(`${prefix}${dir}`, new Date(time[1]));
  }
  return dates;
}
