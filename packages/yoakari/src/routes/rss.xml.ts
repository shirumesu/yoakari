// The RSS feed: every published post in full (content:encoded) with its excerpt as the description. A browser
// opening it gets rss.xsl, which shows it as a page about subscribing; browsers without XSLT (Chrome since 158,
// Edge) skip that one and lay the feed out with rss.css.
import mdxRenderer from '@astrojs/mdx/server.js';
import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import config from 'virtual:yoakari/config';
import { avatarUrl } from '../utils/avatar.ts';
import { feedHtml } from '../utils/feed.ts';
import { excerptOf, getPosts, postUrl, url } from '../utils/posts.ts';

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET(context: APIContext) {
  const site = context.site!;
  const posts = (await getPosts()).filter((p) => !p.data.draft);
  // Markdown and MDX bodies rendered the way the post pages render them (rendered.html of a Markdown entry still
  // has its local images unresolved, and MDX has none); MDX needs the JSX renderer
  const container = await AstroContainer.create();
  container.addServerRenderer({ name: 'astro:jsx', renderer: mdxRenderer });

  const items = await Promise.all(
    posts.map(async (p) => {
      const link = postUrl(p);
      const { Content } = await render(p);
      return {
        title: p.data.title,
        link,
        pubDate: p.data.published,
        description: excerptOf(p, 200),
        content: feedHtml(await container.renderToString(Content), new URL(link, site)),
        categories: [...(p.data.category ? [p.data.category] : []), ...p.data.tags],
        customData: `<dc:creator>${xml(config.author.name)}</dc:creator>`,
      };
    }),
  );

  const home = new URL(url('/'), site).href;
  // the feed's icon
  const image = (await avatarUrl(site)) ?? (config.favicon && new URL(config.favicon, site).href);
  const changed = Math.max(...posts.map((p) => (p.data.updated ?? p.data.published).getTime()));
  const channel = [
    `<language>${xml(config.lang)}</language>`,
    `<atom:link href="${xml(new URL(url('/rss.xml'), site).href)}" rel="self" type="application/rss+xml"/>`,
    posts.length ? `<lastBuildDate>${new Date(changed).toUTCString()}</lastBuildDate>` : '',
    image ? `<image><url>${xml(image)}</url><title>${xml(config.title)}</title><link>${xml(home)}</link></image>` : '',
    // lets the owner claim the feed in Folo (follow.is)
    config.follow ? `<follow_challenge><feedId>${xml(config.follow.feedId)}</feedId><userId>${xml(config.follow.userId)}</userId></follow_challenge>` : '',
  ];

  const feed = await rss({
    title: config.title,
    description: config.description,
    site,
    stylesheet: url('/rss.xsl'),
    xmlns: { atom: 'http://www.w3.org/2005/Atom', dc: 'http://purl.org/dc/elements/1.1/' },
    items,
    customData: channel.join(''),
  });
  const body = (await feed.text()).replace(/(<\?xml-stylesheet [^?]*\?>)/, `$1<?xml-stylesheet href="${url('/rss.css')}" type="text/css"?>`);
  return new Response(body, { headers: feed.headers });
}
