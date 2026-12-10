// robots.txt: everything may be crawled (the studio keeps itself out of results with its own noindex), and where
// the sitemap is. A site with its own public/robots.txt keeps that one (index.ts).
import type { APIContext } from 'astro';
import { url } from '../utils/posts.ts';

export function GET(context: APIContext) {
  const sitemap = new URL(url('/sitemap-index.xml'), context.site).href;
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
