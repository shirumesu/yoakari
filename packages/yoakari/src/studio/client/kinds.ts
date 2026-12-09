// The three kinds of documents the studio writes: posts, moments (short notes on the moments page) and pages
// (now.md → /now/). Each has its own folder, frontmatter schema, file layout and place on the site.
import type { SchemaContext } from 'astro:content';
import { z } from 'astro/zod';
import GithubSlugger from 'github-slugger';
import { momentsSchema, pagesSchema, postsSchema } from '../../schema.ts';
import { momentsDir, pagesDir, postsDir, site } from './env.ts';
import { split, tryRead } from './frontmatter.ts';

export type Kind = 'posts' | 'moments' | 'pages';

interface KindInfo {
  /** Name in the studio (文章 / 动态 / 页面). */
  label: string;
  /** "this one" in messages: 这篇文章 / 这条动态 / 这个页面. */
  one: string;
  /** Repository folder of the kind. */
  dir: string;
  /** Markdown files the site's loader reads (loaders.ts). */
  files: RegExp;
  /** Documents can be `name/index.md` folders with their pictures; new ones are made that way. Pages are single files. */
  folders: boolean;
  /** The site's frontmatter schema, with images as plain strings (the browser cannot run Astro's image()). */
  schema: z.ZodObject;
}

const context = { image: () => z.string() } as unknown as SchemaContext;

export const KINDS: Record<Kind, KindInfo> = {
  posts: { label: '文章', one: '这篇文章', dir: postsDir, files: /\.mdx?$/, folders: true, schema: postsSchema(context) },
  moments: { label: '动态', one: '这条动态', dir: momentsDir, files: /\.md$/, folders: true, schema: momentsSchema(context) },
  pages: { label: '页面', one: '这个页面', dir: pagesDir, files: /\.mdx?$/, folders: false, schema: pagesSchema },
};

/** The kinds this site has: moments only with a moments page. */
export const shownKinds: Kind[] = site.moments ? ['posts', 'moments', 'pages'] : ['posts', 'pages'];

/** Frontmatter fields the site reads for a kind (`slug` is Astro's own). */
export const knownFields = (kind: Kind) => [...Object.keys(KINDS[kind].schema.shape), 'slug'];

/** Folder names of posts and moments: letters (any script), digits, - and _. */
export const validSlug = (s: string) => /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(s);

/** A page's file name is its URL (`now` → /now/): lower-case letters, digits and single hyphens. */
export const validPageName = (s: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);

/** First path segments the theme's own routes use (index.ts ROUTES and the optional pages): a page there would not be built. */
export const reservedPages = new Set([
  'posts', 'page', 'archive', 'tags', 'categories', 'studio', 'pagefind', '404',
  ...[site.bookmarks, site.bangumi, site.moments, site.projects].flatMap((o) => (o ? [o.path.split('/')[1]] : [])),
]);

/** Frontmatter of a new document. */
export function frontmatterFor(kind: Kind, title: string, published: string) {
  if (kind === 'posts') return [`title: ${JSON.stringify(title)}`, `published: ${published}`, 'description: ""', 'image: ""', 'tags: []', 'category: ""', 'draft: true'].join('\n');
  if (kind === 'pages') return [`title: ${JSON.stringify(title)}`, 'description: ""'].join('\n');
  return `published: ${published}`;
}

/** Where a document ends up on the site (null for a moment when the site has no moments page). */
export function docUrl(doc: { kind: Kind; text: string; slug: string }): string | null {
  // Astro makes the id from the folder or file name (or the `slug` field); with broken YAML (reported by
  // problems()) the name still gives the URL
  const slugField = tryRead(split(doc.text).fm).fields?.slug;
  const id = typeof slugField === 'string' && slugField ? slugField : new GithubSlugger().slug(doc.slug);
  // a moment is a card on the moments page, anchored `#m-<id>` (routes/moments.astro)
  if (doc.kind === 'moments') return site.moments ? `${site.moments.path}#m-${id}` : null;
  return doc.kind === 'posts' ? `/posts/${id}/` : `/${id}/`;
}

/** Repository path of the document's Markdown file (for a new one, where it will be written). */
export const targetPath = (doc: { kind: Kind; path: string | null; slug: string; folder: boolean }) =>
  doc.path ?? (doc.folder ? `${KINDS[doc.kind].dir}/${doc.slug}/index.md` : `${KINDS[doc.kind].dir}/${doc.slug}.md`);

/** Title of a document for lists and commit messages; a moment has none, so its first line stands in. */
export function titleOf(doc: { kind: Kind; text: string; slug: string }) {
  const { fm, body } = split(doc.text);
  if (doc.kind === 'moments') {
    const line = body.split('\n').map((l) => l.replace(/^[\s#>*+-]+|[*_`~]/g, '').trim()).find(Boolean);
    if (!line) return `${doc.slug} 的动态`;
    return line.length > 40 ? `${line.slice(0, 40)}…` : line;
  }
  // unreadable YAML (reported by problems()) shows the file name in lists
  const t = tryRead(fm).fields?.title;
  return typeof t === 'string' && t.trim() ? t.trim() : doc.slug || '未命名';
}
