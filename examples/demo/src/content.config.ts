import { defineCollection } from 'astro:content';
import { momentsLoader, pagesLoader, postsLoader } from 'astro-yoakari/loaders';
import { momentsSchema, pagesSchema, postsSchema } from 'astro-yoakari/schema';

export const collections = {
  posts: defineCollection({ loader: postsLoader(), schema: postsSchema }),
  moments: defineCollection({ loader: momentsLoader(), schema: momentsSchema }),
  pages: defineCollection({ loader: pagesLoader(), schema: pagesSchema }),
};
