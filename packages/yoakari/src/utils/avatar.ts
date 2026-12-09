import { getImage } from 'astro:assets';
import config from 'virtual:yoakari/config';
import images from 'virtual:yoakari/images';

/**
 * Absolute URL of the author's avatar, for the feed's icon and the JSON-LD of the author; undefined without one.
 * A `./path` avatar is cut down to a 144px PNG (the largest image an RSS channel may name, in a format every
 * reader takes); a `public/` path or URL is used as written.
 */
export async function avatarUrl(site: URL): Promise<string | undefined> {
  if (images.avatar) return new URL((await getImage({ src: images.avatar, width: 144, height: 144, format: 'png' })).src, site).href;
  return config.author.avatar && new URL(config.author.avatar, site).href;
}

/** The letter shown in place of an avatar picture (`author.avatarText`, else the first of the name). */
export const avatarInitial = () => (config.author.avatarText ?? config.author.name).slice(0, 1);
