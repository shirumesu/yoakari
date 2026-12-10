// The stylesheet rss.xml names: a browser that opens the feed shows it as a page in the theme's colours, saying
// what the feed is for and how to subscribe, with the latest posts. Feed readers never load it. Everything on
// the page comes from the feed itself; the colours (tokens.css, at the site's hue) and the body font come from
// the theme.
import config from 'virtual:yoakari/config';
import fontFaces from 'virtual:yoakari/fonts';
import tokens from '../styles/tokens.css?raw';

// tokens.css without its comments (whose characters would otherwise go into the site's font subset); it sits in
// a cascade layer, so the plain rule after it sets the hue (as Base.astro does on <html>)
const css = `${fontFaces}
${tokens.replace(/\/\*[\s\S]*?\*\//g, '')}
:root{--h:${config.hue};color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.85 var(--font-body);-webkit-font-smoothing:antialiased}
a{color:var(--primary-text);text-decoration:none}a:hover{text-decoration:underline}
.hero{padding:72px 20px 88px;text-align:center;color:var(--on-hero);
  background:radial-gradient(ellipse at 18% 28%,var(--hero-1) 0,transparent 52%),radial-gradient(ellipse at 82% 22%,var(--hero-2) 0,transparent 48%),
    radial-gradient(ellipse at 62% 86%,var(--hero-3) 0,transparent 55%),linear-gradient(160deg in oklch,var(--hero-4a),var(--hero-4b))}
.chip{display:inline-flex;align-items:center;gap:6px;padding:2px 14px;border-radius:999px;background:var(--hero-chip);font-size:13px;letter-spacing:.1em}
.chip svg{width:14px;height:14px}
h1{margin:12px 0 4px;font-size:clamp(28px,5vw,44px);letter-spacing:.06em;line-height:1.3}
.hero p{margin:0;opacity:.85}
main{max-width:760px;margin:-48px auto 0;padding:0 16px 56px;display:grid;gap:20px}
.card{background:var(--card);border-radius:14px;box-shadow:var(--shadow);padding:26px 30px}
h2{margin:0 0 10px;font-size:19px;display:flex;align-items:center;gap:8px}
h2::before{content:"";width:6px;height:18px;border-radius:3px;background:var(--primary)}
.card>p{margin:0 0 14px}
.feed{display:flex;gap:10px;margin:16px 0}
.feed input{flex:1;min-width:0;padding:10px 14px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--fg);font:14px var(--font-mono)}
.feed button{padding:0 20px;border:0;border-radius:10px;cursor:pointer;font:inherit;font-size:14px;color:var(--on-accent);background:var(--btn)}
.hint{margin:0;font-size:14px;color:var(--muted)}
ol{list-style:none;margin:0;padding:0}
li{padding:14px 0;border-top:1px dashed var(--line)}li:first-child{border-top:0;padding-top:4px}
li a{font-weight:700;font-size:17px}
li time{display:block;font-size:13px;color:var(--muted);letter-spacing:.04em}
li p{margin:4px 0 0;font-size:14px;color:var(--muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
footer{text-align:center;font-size:14px}
`;

const copy = `
document.getElementById('copy').addEventListener('click', function () {
  var field = document.getElementById('feed-url'), button = this;
  navigator.clipboard.writeText(field.value).then(function () { button.textContent = '已复制'; }, function () { field.select(); });
});`;

/** The site's icon on the page too: a page without one makes the browser ask for /favicon.ico. */
const icon = config.favicon ? `<link rel="icon" href="${config.favicon.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"/>` : '';
const RSS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 4a15 15 0 0 1 15 15M5 10a9 9 0 0 1 9 9"/><circle cx="6" cy="18" r="1.5" fill="currentColor"/></svg>';

const xsl = `<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
<xsl:output method="html" encoding="UTF-8" indent="no"/>
<xsl:variable name="channel" select="/rss/channel"/>

<xsl:template match="/">
<xsl:text disable-output-escaping="yes">&lt;!doctype html&gt;</xsl:text>
<html lang="{$channel/language}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="robots" content="noindex"/>
<title><xsl:value-of select="$channel/title"/> 的 RSS 订阅</title>
${icon}
<style><![CDATA[${css}]]></style>
</head>
<body>
<header class="hero">
  <span class="chip">${RSS_ICON}RSS 订阅源</span>
  <h1><xsl:value-of select="$channel/title"/></h1>
  <p><xsl:value-of select="$channel/description"/></p>
</header>
<main>
  <section class="card">
    <h2>这是什么</h2>
    <p>你打开的是这个站点的 RSS 订阅源，它本来是给阅读器读的。把下面的地址加进 RSS 阅读器，以后有新文章，阅读器会替你收着，不用时常回来看有没有更新。</p>
    <div class="feed">
      <input id="feed-url" readonly="readonly" aria-label="订阅地址" value="{$channel/atom:link[@rel='self']/@href}"/>
      <button type="button" id="copy">复制地址</button>
    </div>
    <p class="hint">还没有阅读器的话，可以试试 Folo、Inoreader、NetNewsWire（macOS / iOS）或 Feedly，浏览器的 RSS 扩展也行。</p>
  </section>
  <section class="card">
    <h2>最近的文章</h2>
    <ol>
      <xsl:for-each select="$channel/item">
        <li>
          <time><xsl:call-template name="date"><xsl:with-param name="rfc822" select="pubDate"/></xsl:call-template></time>
          <a href="{link}"><xsl:value-of select="title"/></a>
          <p><xsl:value-of select="description"/></p>
        </li>
      </xsl:for-each>
    </ol>
  </section>
  <footer><a href="{$channel/link}">回到 <xsl:value-of select="$channel/title"/></a></footer>
</main>
<script><![CDATA[${copy}]]></script>
</body>
</html>
</xsl:template>

<!-- "Thu, 12 Nov 2026 00:00:00 GMT" as 2026-11-12 -->
<xsl:template name="date">
  <xsl:param name="rfc822"/>
  <xsl:variable name="month" select="string-length(substring-before('JanFebMarAprMayJunJulAugSepOctNovDec', substring($rfc822, 9, 3))) div 3 + 1"/>
  <xsl:value-of select="concat(substring($rfc822, 13, 4), '-', format-number($month, '00'), '-', substring($rfc822, 6, 2))"/>
</xsl:template>
</xsl:stylesheet>
`;

export function GET() {
  return new Response(xsl, { headers: { 'Content-Type': 'text/xsl; charset=utf-8' } });
}
