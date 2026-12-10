// The theme's fonts (option `webFonts`), served from the site itself: nothing is fetched from Google (out of
// reach for many readers in China) or from any other host, at build time or in the browser.
//
// Body text: 资源圆体 (Resource Han Rounded CN, SIL OFL 1.1, full fonts in ../fonts). A build cuts it down to the
// characters the site's pages use, in two parts per weight:
// - the characters most pages share (navbar, sidebar, footer, common words, ASCII): one file for the whole site,
//   cached once and kept across page changes;
// - each page's own remaining characters: a small file of its own, which the page's @font-face only uses for them
//   (unicode-range).
// A first visit downloads the shared part and one page's own part instead of every character the blog has ever
// used (one file per weight, the way Firefly does it, grows with each post). Pages carry placeholders until the
// build knows the files; `astro dev` serves the full fonts.
// Code: JetBrains Mono from @fontsource (Latin, a few small slices), bundled into the site's CSS.
/// <reference path="./font-libs.d.ts" />
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convert } from 'fontverter';
import subsetFont from 'subset-font';

export const BODY_FAMILY = 'Resource Han Rounded CN';
/** The weights the theme uses: its styles ask for 400 and 700 only. */
const WEIGHTS = { 400: 'Regular', 700: 'Bold' } as const;
export type Weight = keyof typeof WEIGHTS;
const weights = Object.keys(WEIGHTS).map(Number) as Weight[];

/** The full font file of a weight (also cut down for the Open Graph images, og/render.ts). */
export const fontFile = (w: Weight) => fileURLToPath(new URL(`../fonts/ResourceHanRoundedCN-${WEIGHTS[w]}.woff2`, import.meta.url));

/** Where a built page's @font-face rules go (in a <style> of the page, or in the CSS of rss.xsl). */
const RULES = '__YOAKARI_BODY_FONTS__';
/** The href of the <link rel="preload"> that becomes the preloads of the page's regular-weight files. */
const PRELOAD = '__YOAKARI_BODY_FONT_PRELOAD__';

const face = (w: Weight, url: string, range = '') =>
  `@font-face{font-family:"${BODY_FAMILY}";font-style:normal;font-weight:${w};font-display:swap;src:url("${url}") format("woff2")${range && `;unicode-range:${range}`}}`;

/** @font-face rules of the body font, inlined in every page: the full fonts in dev, a placeholder in a build. */
export function bodyFontCss(dev: boolean, base: string): string {
  if (!dev) return RULES;
  const root = base.endsWith('/') ? base : `${base}/`;
  return weights.map((w) => face(w, `${root}@fs/${fontFile(w).replace(/\\/g, '/').replace(/^\//, '')}`)).join('');
}

/** The href of the page's font preload: a placeholder in a build (subsetBodyFont fills in the files), none in dev,
 *  where it is the whole font. */
export const bodyFontPreload = (dev: boolean) => (dev ? '' : PRELOAD);

/** Where the theme keeps text that only appears once a script runs (not in the built pages): the widgets drawn in the
 *  browser and the client scripts (their comments are in English, so only the strings bring Chinese characters). */
const CLIENT_SOURCES = ['components/Search.svelte', 'components/Bangumi.svelte'];
const CLIENT_DIR = new URL('client/', import.meta.url);
/** Stylesheets whose `content: "…"` strings put text on the page (the rest of them, comments included, does not). */
const STYLES_DIR = new URL('styles/', import.meta.url);
/** Always in the shared part: printable ASCII and common Chinese punctuation, for text typed into the search or loaded later. */
const ALWAYS = `${Array.from({ length: 0x5f }, (_, i) => String.fromCharCode(0x20 + i)).join('')}，。、！？：；“”‘’（）《》〈〉「」『』【】〔〕—…～·`;

const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&(quot|amp|lt|gt|nbsp|apos);/g, (_, name: string) => ({ quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ', apos: "'" })[name] as string);

/** A CSS unicode-range for a set of characters: runs of consecutive code points become ranges. */
function unicodeRange(chars: string[]): string {
  const cps = chars.map((c) => c.codePointAt(0)!).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < cps.length; i++) {
    let j = i;
    while (j + 1 < cps.length && cps[j + 1] === cps[j] + 1) j++;
    parts.push(j > i ? `U+${cps[i].toString(16)}-${cps[j].toString(16)}` : `U+${cps[i].toString(16)}`);
    i = j;
  }
  return parts.join(',');
}

export interface FontBuild {
  /** The build's output folder. */
  outDir: URL;
  /** Site base path and Astro's assets folder (`build.assets`), for the URLs of the files. */
  base: string;
  assetsDir: string;
  /** Pages whose text is left out of the subset (the studio: its own interface, not something readers see). */
  skip: (htmlPath: string) => boolean;
}

/**
 * After a build: collects the characters of every page, writes the shared subset and each page's own one per weight
 * into the assets folder (named by content hash, so they can be cached for good) and puts their @font-face rules and
 * preloads into the pages. Characters the font lacks (emoji and the like) are drawn by the next font in `--font-body`.
 */
export async function subsetBodyFont({ outDir, base, assetsDir, skip }: FontBuild) {
  const root = fileURLToPath(outDir);
  // the pages, and the feed's stylesheet (routes/rss.xsl.ts), which a browser shows as a page too
  const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.html') || f.endsWith('.xsl'));
  const html = new Map(await Promise.all(files.map(async (p) => [p, await readFile(join(root, p), 'utf8')] as const)));
  const pages = [...html.keys()].filter((p) => !skip(p));
  const charsOf = new Map(pages.map((p) => [p, new Set([...decodeEntities(html.get(p)!)].filter((c) => c >= ' '))]));

  // shared: what most pages use, plus the text that scripts and stylesheets may put on any page
  const shared = new Set(ALWAYS);
  const pagesWith = new Map<string, number>();
  for (const chars of charsOf.values()) for (const c of chars) pagesWith.set(c, (pagesWith.get(c) ?? 0) + 1);
  for (const [c, n] of pagesWith) if (n > pages.length / 2) shared.add(c);
  const scripts = [
    ...CLIENT_SOURCES.map((f) => new URL(f, import.meta.url)),
    ...(await readdir(CLIENT_DIR)).filter((f) => f.endsWith('.ts')).map((f) => new URL(f, CLIENT_DIR)),
  ];
  for (const file of scripts) for (const c of await readFile(file, 'utf8')) if (c > '\u007f') shared.add(c);
  for (const file of (await readdir(STYLES_DIR)).filter((f) => f.endsWith('.css'))) {
    for (const [, text] of (await readFile(new URL(file, STYLES_DIR), 'utf8')).matchAll(/content:\s*"([^"]*)"/g)) for (const c of text) shared.add(c);
  }

  const prefix = `${base.endsWith('/') ? base : `${base}/`}${assetsDir}/fonts/`;
  await mkdir(join(root, assetsDir, 'fonts'), { recursive: true });
  /** Writes the subset of `text` in weight `w` (once per distinct text) and gives its URL. */
  const written = new Map<string, Promise<string>>();
  const sizes = new Map<string, number>();
  const fonts = new Map(await Promise.all(weights.map(async (w) => [w, await convert(await readFile(fontFile(w)), 'sfnt')] as const)));
  const subset = (w: Weight, text: string) => {
    const key = `${w}:${text}`;
    let url = written.get(key);
    if (!url) {
      url = subsetFont(fonts.get(w)!, text, { targetFormat: 'woff2' }).then(async (data) => {
        const name = `resource-han-rounded-${w}.${createHash('sha256').update(data).digest('hex').slice(0, 10)}.woff2`;
        await writeFile(join(root, assetsDir, 'fonts', name), data);
        sizes.set(key, data.length);
        return prefix + name;
      });
      written.set(key, url);
    }
    return url;
  };

  const sharedText = [...shared].filter((c) => c >= ' ').join('');
  const sharedUrls = new Map<Weight, string>();
  for (const w of weights) sharedUrls.set(w, await subset(w, sharedText));
  const sharedCss = weights.map((w) => face(w, sharedUrls.get(w)!)).join('');

  let pagesWithFonts = 0;
  const own: number[] = [];
  // one at a time: subsetting is CPU-bound, so running them together only holds more fonts in memory
  for (const [page, text] of html) {
    if (!text.includes(RULES)) continue;
    const mine = [...(charsOf.get(page) ?? [])].filter((c) => !shared.has(c)).sort();
    const ownUrls = new Map<Weight, string>();
    if (mine.length) for (const w of weights) ownUrls.set(w, await subset(w, mine.join('')));
    const range = unicodeRange(mine);
    // after the shared rules: for a character in both, the browser tries the face declared last first
    const ownCss = weights.filter((w) => ownUrls.has(w)).map((w) => face(w, ownUrls.get(w)!, range)).join('');
    const preloads = [sharedUrls.get(400)!, ...(ownUrls.has(400) ? [ownUrls.get(400)!] : [])]
      .map((url) => `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`).join('');
    const out = text
      .replace(new RegExp(`<link[^>]*href="${PRELOAD}"[^>]*>`), () => preloads)
      // in a page two <style>s: the shared one is the same on every page, so ClientRouter keeps it across page changes
      .replace(new RegExp(`(<style[^>]*>)${RULES}</style>`), (_, open: string) => `${open}${sharedCss}</style>${ownCss && `${open}${ownCss}</style>`}`)
      .replace(RULES, () => sharedCss + ownCss);
    if (out.includes(RULES) || out.includes(PRELOAD)) throw new Error(`yoakari: ${page} has the body font placeholders in a form the theme does not know`);
    await writeFile(join(root, page), out);
    pagesWithFonts++;
    if (mine.length) own.push(sizes.get(`400:${mine.join('')}`)!);
  }
  if (!pagesWithFonts) throw new Error('yoakari: no built page has the body font placeholders, so the subset fonts would go unused');
  return {
    shared: { characters: sharedText.length, sizes: weights.map((w) => sizes.get(`${w}:${sharedText}`)!) },
    pages: pagesWithFonts,
    /** Sizes of the pages' own regular-weight files. */
    own,
  };
}

/** JetBrains Mono's stylesheets (absolute paths: the site cannot resolve the theme's dependencies). */
export function monoStylesheets(): string[] {
  const require = createRequire(import.meta.url);
  return [400, 600].map((w) => require.resolve(`@fontsource/jetbrains-mono/${w}.css`));
}

/**
 * Trims the @fontsource stylesheets: drops the old `woff` copy listed after each `woff2` (every browser the
 * theme supports takes woff2, so the woff files would only sit in the build), and keeps the small slices as
 * files instead of base64 in the CSS.
 */
export function fontCssPlugin() {
  return {
    name: 'yoakari:fonts',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!/[\\/]@fontsource[\\/][^?]+\.css$/.test(id)) return;
      const out = code.replace(/,\s*url\([^)]+\.woff\) format\('woff'\)/g, '').replace(/\.woff2\)/g, '.woff2?no-inline)');
      if (/\.woff\)/.test(out)) throw new Error(`yoakari: ${id} lists its fonts in a way the theme does not know; the woff copies were not removed`);
      return out;
    },
  };
}
