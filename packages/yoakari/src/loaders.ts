import type { SchemaContext } from 'astro:content';
import type { Loader, LoaderContext } from 'astro/loaders';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { momentsSchema, pagesSchema, postsSchema } from './schema.ts';

/**
 * Wraps a glob loader so that frontmatter fields its schema does not know are reported at build time
 * (the schema drops them, so a misspelt or leftover field would otherwise change nothing without a word).
 */
function warnUnknown(inner: Loader, known: readonly string[]): Loader {
  const names = new Set(known);
  return {
    ...inner,
    load: (context: LoaderContext) =>
      inner.load({
        ...context,
        parseData: (props) => {
          const unknown = Object.keys(props.data).filter((k) => !names.has(k));
          if (unknown.length) context.logger.warn(`${props.filePath ?? props.id}: unknown frontmatter ${unknown.map((k) => `"${k}"`).join(', ')} (ignored)`);
          return context.parseData(props);
        },
      }),
  };
}

// the field names of each schema (built with a stand-in for image(), which only matters when parsing), plus
// `slug`, which Astro reads itself
const context = { image: () => z.string() } as unknown as SchemaContext;
const POST_FIELDS = [...Object.keys(postsSchema(context).shape), 'slug'];
const MOMENT_FIELDS = [...Object.keys(momentsSchema(context).shape), 'slug'];
const PAGE_FIELDS = [...Object.keys(pagesSchema.shape), 'slug'];

/** Markdown / MDX posts under `src/content/posts`. `posts/foo/index.md` and `posts/foo.md` both become `/posts/foo/`. */
export const postsLoader = (base = './src/content/posts') => warnUnknown(glob({ pattern: '**/*.{md,mdx}', base }), POST_FIELDS);

/** Moments under `src/content/moments`, one Markdown file (or folder with `index.md` and its pictures) each. */
export const momentsLoader = (base = './src/content/moments') => warnUnknown(glob({ pattern: '**/*.md', base }), MOMENT_FIELDS);

/** Pages under `src/content/pages`: `now.md` becomes `/now/`. */
export const pagesLoader = (base = './src/content/pages') => warnUnknown(glob({ pattern: '*.{md,mdx}', base }), PAGE_FIELDS);
