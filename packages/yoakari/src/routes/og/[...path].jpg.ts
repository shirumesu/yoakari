// Open Graph images, made at build time: og/site.jpg for the home page and every page that is not a post,
// og/posts/<id>.jpg for each post (Seo.astro points og:image and twitter:image at them).
/// <reference path="../../og/virtual.d.ts" />
import { fileURLToPath } from 'node:url';
import type { APIContext, GetStaticPaths, InferGetStaticPropsType } from 'astro';
import { publicDir } from 'astro:config/server';
import config from 'virtual:yoakari/config';
import images from 'virtual:yoakari/images';
import fontFiles from 'virtual:yoakari/og-fonts';
import { COVER_WIDTH, OG_HEIGHT, postCard, type SiteMark, siteCard } from '../../og/cards.ts';
import { imageData, type OgFont, ogFonts, renderJpeg } from '../../og/render.ts';
import { avatarInitial } from '../../utils/avatar.ts';
import { sourceOf } from '../../utils/lqip.ts';
import { formatDate, getPosts, type Post } from '../../utils/posts.ts';
import { toneOf } from '../../utils/tone.ts';

export const getStaticPaths = (async () => {
  const posts = await getPosts();
  return [
    { params: { path: 'site' }, props: { post: null } },
    ...posts.map((post) => ({ params: { path: `posts/${post.id}` }, props: { post: post as Post | null } })),
  ];
}) satisfies GetStaticPaths;

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

const { author } = config;
const avatarText = avatarInitial();
/** Under the title of the site card. */
const siteLine = config.hero.motto ?? (config.description || undefined);

/** What every image of a build shares: one subset of the fonts for all their text, and the avatar. */
let shared: Promise<{ fonts: OgFont[]; site: SiteMark }> | undefined;

async function load() {
  const posts = await getPosts();
  const text = [config.title, config.subtitle, author.name, avatarText, siteLine, ...posts.flatMap((p) => [p.data.title, p.data.category, ...p.data.tags])];
  const [fonts, avatar] = await Promise.all([ogFonts(text.join(''), fontFiles), avatarData()]);
  return { fonts, site: { title: config.title, author: author.name, avatar, avatarText, hue: config.hue } };
}

/**
 * The avatar as a `./path` or `public/` image. One given as a URL is not fetched (nothing is downloaded at build
 * time): the cards draw its letter, as the profile card does without an avatar.
 */
function avatarData(): Promise<string | null> {
  if (images.avatar) return imageData(sourceOf(images.avatar), 240, 240);
  const path = author.avatar;
  if (!path || !/^\/(?!\/)/.test(path)) return Promise.resolve(null);
  // a public/ file is served under the site's base path
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const inPublic = base && path.startsWith(`${base}/`) ? path.slice(base.length) : path;
  return imageData(fileURLToPath(new URL(`.${inPublic}`, publicDir)), 240, 240);
}

export async function GET({ props, site }: APIContext<Props>) {
  const { fonts, site: mark } = await (shared ??= load());
  const { post } = props;
  if (!post) {
    const jpeg = await renderJpeg(siteCard({ site: mark, subtitle: config.subtitle, line: siteLine, host: site!.host }), fonts, 'og/site.jpg');
    return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
  }
  const { data } = post;
  // a cover given as a URL is not fetched either: the post's gradient cover stands in
  const cover = typeof data.image === 'object' ? await imageData(sourceOf(data.image), COVER_WIDTH, OG_HEIGHT) : null;
  const card = postCard({ title: data.title, category: data.category, date: formatDate(data.published), tags: data.tags, cover, tone: toneOf(post.id), site: mark });
  const jpeg = await renderJpeg(card, fonts, `og/posts/${post.id}.jpg`);
  return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
}
