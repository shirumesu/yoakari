// Screenshots of the friends' sites at `{friends.path}shots/<site>.webp`: taken by the screenshot service at build
// time (utils/friends.ts) and served from this site, so visitors never wait on the service or reach for it.
import { readFileSync } from 'node:fs';
import type { APIContext, GetStaticPaths, InferGetStaticPropsType } from 'astro';
import config from 'virtual:yoakari/config';
import { friendShotFile, shotSlug } from '../../utils/friends.ts';

export const getStaticPaths = (async () => {
  const page = config.friends!;
  const template = page.screenshot;
  if (template === false) throw new Error('yoakari: friend screenshots are off (friends.screenshot: false), this route should not be there');
  // a friend with their own `screenshot` needs none; one the service failed for gets none (the card shows their initial)
  const shots = await Promise.all(page.items.filter((f) => !f.screenshot).map(async (f) => ({ f, file: await friendShotFile(f, template) })));
  return shots.flatMap(({ f, file }) => (file ? [{ params: { shot: shotSlug(f) }, props: { file } }] : []));
}) satisfies GetStaticPaths;

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export function GET({ props }: APIContext<Props>) {
  return new Response(new Uint8Array(readFileSync(props.file)), { headers: { 'Content-Type': 'image/webp' } });
}
