// The feed laid out by plain CSS, for browsers that no longer run XSLT (Chrome since 158, Edge): rss.xsl can't
// make it a page there, so this styles the feed's own elements and says in words what rss.xsl's page says.
// Links in a feed shown this way can't be followed; the feed's address is shown so it can be copied.
// System fonts: the theme's font subset only knows the characters of its pages and of rss.xsl.
import config from 'virtual:yoakari/config';
import tokens from '../styles/tokens.css?raw';

const css = `@namespace atom url(http://www.w3.org/2005/Atom);
@namespace content url(http://purl.org/rss/1.0/modules/content/);
@namespace dc url(http://purl.org/dc/elements/1.1/);
${tokens.replace(/\/\*[\s\S]*?\*\//g, '')}
:root{--h:${config.hue};color-scheme:light dark}
rss{display:block;min-height:100vh;margin:0;padding:0 16px 56px;background:var(--bg);color:var(--fg);
  font:16px/1.85 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
channel{display:block;max-width:760px;margin:0 auto}
channel>*,item>*,content|encoded,dc|creator,atom|link{display:none}
channel>title{display:block;margin:0 -16px;padding:64px 20px 8px;text-align:center;font-size:clamp(28px,5vw,40px);font-weight:700;letter-spacing:.06em;
  background:linear-gradient(160deg in oklch,var(--hero-4a),var(--hero-4b));color:var(--on-hero)}
channel>title::before{content:"RSS 订阅源";display:block;margin:0 auto 6px;width:max-content;padding:2px 14px;border-radius:999px;background:var(--hero-chip);font-size:13px;font-weight:400;letter-spacing:.1em}
channel>description{display:block;margin:0 -16px 20px;padding:0 20px 48px;text-align:center;color:var(--on-hero);opacity:.85;
  background:linear-gradient(160deg in oklch,var(--hero-4a),var(--hero-4b))}
channel>atom|link[rel="self"]{display:block;margin:0 0 20px;padding:22px 26px;border-radius:14px;background:var(--card);box-shadow:var(--shadow);
  font:14px/1.7 ui-monospace,Menlo,monospace;color:var(--primary-text);word-break:break-all}
channel>atom|link[rel="self"]::before{content:"这是本站的 RSS 订阅源，本来是给阅读器读的。复制下面这个地址，加进 RSS 阅读器（Folo、Inoreader、NetNewsWire 都行），有新文章它会替你收着。";
  display:block;margin-bottom:12px;font:15px/1.8 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:var(--fg)}
channel>atom|link[rel="self"]::after{content:attr(href)}
item{display:block;padding:14px 26px;background:var(--card);border-top:1px dashed var(--line)}
item:first-of-type{border-radius:14px 14px 0 0;border-top:0;padding-top:20px}
item:last-of-type{border-radius:0 0 14px 14px;padding-bottom:20px}
item>title{display:block;font-weight:700;font-size:17px;color:var(--primary-text)}
item>pubDate{display:block;font-size:13px;color:var(--muted)}
item>description{display:block;font-size:14px;color:var(--muted)}
`;

export function GET() {
  return new Response(css, { headers: { 'Content-Type': 'text/css; charset=utf-8' } });
}
