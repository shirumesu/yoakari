import { z } from 'astro/zod';
import type { SchemaContext } from 'astro:content';

/** Empty strings in frontmatter (`image: ""`, `category: ""`) mean "not set". */
const blankToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);

/**
 * Frontmatter of a post. Field names follow Firefly / Fuwari so existing posts move over unchanged.
 * Use it in `src/content.config.ts`: `defineCollection({ loader: postsLoader(), schema: postsSchema })`.
 */
export const postsSchema = ({ image }: SchemaContext) =>
  z.object({
    title: z.string(),
    published: z.coerce.date(),
    updated: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    description: z.string().default(''),
    /** A file next to the post (`./cover.webp`) or an absolute URL. */
    image: z.preprocess(blankToUndefined, z.union([image(), z.url()]).optional()),
    tags: z.array(z.string()).default([]),
    category: z.preprocess(blankToUndefined, z.string().optional()),
    pinned: z.boolean().default(false),
    lang: z.preprocess(blankToUndefined, z.string().optional()),
    /** Posts with the same `series` link to one another, read in order of `seriesOrder`, then of `published`. */
    series: z.preprocess(blankToUndefined, z.string().optional()),
    /** Place in the series (smaller first); posts without one follow those with one. */
    seriesOrder: z.number().optional(),
    /** The content can go out of date: after `outdatedAfter` days without an update the post says so at its top. */
    timely: z.boolean().default(false),
    /** Comments at the end of the post (when the site has Waline). Off by default: the site's conversation
     *  lives on the moments page, and a post opens its own only when it asks for one. */
    comments: z.boolean().default(false),
  });

export type PostData = z.output<ReturnType<typeof postsSchema>>;

/** A short note on the moments page (`src/content/moments/*.md`): the Markdown body is the note. */
export const momentsSchema = ({ image }: SchemaContext) =>
  z.object({
    published: z.coerce.date(),
    pinned: z.boolean().default(false),
    draft: z.boolean().default(false),
    /** Pictures shown as a grid under the note: files next to it (`./a.webp`) or URLs. */
    images: z.array(z.union([image(), z.url()])).default([]),
  });

export type MomentData = z.output<ReturnType<typeof momentsSchema>>;

/** A page of its own (`src/content/pages/now.md` becomes `/now/`), such as about, now or uses. */
export const pagesSchema = z.object({
  title: z.string(),
  /** Small label above the title in the hero. */
  chip: z.preprocess(blankToUndefined, z.string().optional()),
  description: z.string().default(''),
  updated: z.coerce.date().optional(),
});

export type PageData = z.output<typeof pagesSchema>;
