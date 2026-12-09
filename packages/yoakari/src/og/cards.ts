// Layouts of the Open Graph images (1200×630), as the element trees satori takes: the home hero's soft
// gradients, the slanted cover of the post cards, titles in 资源圆体 Bold. Plain data in, no Astro imports.
// Colours are the light palette of tokens.css (satori turns oklch() and `in oklch` gradients into sRGB).

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
/** Family name the subsets of 资源圆体 are registered under (render.ts). */
export const OG_FAMILY = 'Yoakari OG';
/** Width of the cover panel on the right of a post card. */
export const COVER_WIDTH = 460;

/** An element as satori takes it (the shape of a React element). */
export interface OgNode {
  type: string;
  props: Record<string, unknown>;
}

/** What every card shows small: who writes the site. */
export interface SiteMark {
  title: string;
  author: string;
  /** Data URI of the avatar, or null to draw `avatarText` on a gradient (as the profile card does). */
  avatar: string | null;
  avatarText: string;
  /** Primary hue of the site (OKLCH). */
  hue: number;
}

export interface PostCardData {
  title: string;
  category?: string;
  /** Already formatted (YYYY-MM-DD in the site's time zone). */
  date: string;
  tags: string[];
  /** Data URI of the cover cropped to COVER_WIDTH × OG_HEIGHT, or null for the gradient cover. */
  cover: string | null;
  /** Hue offset of the gradient cover (toneOf), so the image matches the post's card on the site. */
  tone: number;
  site: SiteMark;
}

export interface SiteCardData {
  site: SiteMark;
  subtitle?: string;
  /** Motto or description, under the title. */
  line?: string;
  /** Host name of the site, at the bottom. */
  host: string;
}

const PADDING_X = 72;
/** Width of the text column of a post card. */
const TEXT_WIDTH = OG_WIDTH - COVER_WIDTH - 2 * PADDING_X;
/** How far the cover's left edge leans in at the bottom, as the site's alternate (flipped) post cards do. */
const SLANT = 'polygon(0 0, 100% 0, 100% 100%, 16% 100%)';
// the hues the theme pairs with the primary one (tokens.css --h2, --h3: sky blue and wisteria next to the default pink)
const h2 = (h: number) => h - 120;
const h3 = (h: number) => h - 55;

/** A soft blob of colour, fading to the same colour at alpha 0 (fading to `transparent` would grey its edge). */
const blob = (at: string, color: string, reach: number) => `radial-gradient(ellipse at ${at}, oklch(${color}) 0%, oklch(${color} / 0) ${reach}%)`;

/** theme.css `.hero-art`. */
const heroBackground = (h: number) =>
  [
    blob('18% 28%', `.86 .07 ${h}`, 52),
    blob('82% 22%', `.88 .05 ${h2(h)}`, 48),
    blob('62% 86%', `.87 .06 ${h3(h)}`, 55),
    `linear-gradient(160deg in oklch, oklch(.92 .03 ${h2(h)}), oklch(.90 .04 ${h}))`,
  ].join(', ');

/** theme.css `.cover-art`, for `t` = site hue + the post's tone. */
const coverBackground = (t: number) =>
  [
    blob('28% 30%', `.86 .07 ${t}`, 58),
    blob('78% 72%', `.82 .06 ${t + 45}`, 55),
    `linear-gradient(135deg in oklch, oklch(.91 .035 ${t - 25}), oklch(.87 .045 ${t + 20}))`,
  ].join(', ');

type Style = Record<string, string | number>;
// border-box, as the theme's CSS has it (satori sizes boxes like CSS: content-box unless told otherwise)
const box = (style: Style, ...children: Array<OgNode | string>): OgNode => ({ type: 'div', props: { style: { display: 'flex', boxSizing: 'border-box', ...style }, children } });
const line = (style: Style, value: string): OgNode => ({ type: 'div', props: { style, children: value } });

/** The theme's sakura (Sprite.astro `i-flower`). */
function flower(size: number, color: string, at: Style): OgNode {
  const petal = (deg: number) => ({ type: 'ellipse', props: { cx: 12, cy: 6.4, rx: 3.2, ry: 4.6, transform: `rotate(${deg} 12 12)`, fill: color } });
  return {
    type: 'svg',
    props: {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      style: { position: 'absolute', ...at },
      children: [...[0, 72, 144, 216, 288].map(petal), { type: 'circle', props: { cx: 12, cy: 12, r: 2, fill: 'rgba(255,255,255,.75)' } }],
    },
  };
}

/** The profile card's avatar: a white ring, the picture or the letter on a gradient (theme.css `.avatar`). */
function avatar(site: SiteMark, size: number, ring: number): OgNode {
  const inner = size - ring * 2;
  const content: OgNode = site.avatar
    ? { type: 'img', props: { src: site.avatar, width: inner, height: inner, style: { borderRadius: inner / 2, objectFit: 'cover' } } }
    : box(
        {
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: Math.round(inner * 0.42),
          fontWeight: 700,
          color: `oklch(.33 .05 ${site.hue})`,
          backgroundImage: `${blob('30% 25%', `.88 .05 ${h2(site.hue)}`, 60)}, linear-gradient(135deg in oklch, oklch(.84 .07 ${site.hue}), oklch(.84 .06 ${h3(site.hue)}))`,
        },
        site.avatarText,
      );
  return box({ width: size, height: size, borderRadius: size / 2, padding: ring, backgroundColor: 'white', boxShadow: `0 0 0 2px oklch(.84 .055 ${site.hue})` }, content);
}

/** Rough width of a title in em: CJK characters are square, Latin letters and digits about half as wide. */
function emWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[\u2E80-\uFFEF]/.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.6;
  return w;
}

export function postCard(p: PostCardData): OgNode {
  const h = p.site.hue;
  const ink = `oklch(.30 .03 ${h})`;
  const muted = `oklch(.50 .015 ${h})`;
  const accent = `oklch(.52 .10 ${h})`;
  // as big as fits the title in two lines (with slack for where lines can break), between 48 and 64px; a title
  // past three lines at 48px ends in an ellipsis
  const size = Math.max(48, Math.min(64, Math.floor((2 * TEXT_WIDTH) / (emWidth(p.title) + 2.5))));

  return box(
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      position: 'relative',
      fontFamily: OG_FAMILY,
      color: ink,
      backgroundColor: `oklch(.985 .005 ${h})`,
      backgroundImage: `${blob('0% 0%', `.90 .05 ${h}`, 60)}, ${blob('40% 120%', `.92 .035 ${h2(h)}`, 55)}`,
    },
    // a white band along the slanted edge, then the cover over it
    box({ position: 'absolute', top: 0, right: 0, width: COVER_WIDTH + 18, height: OG_HEIGHT, backgroundColor: 'white', clipPath: SLANT }),
    box(
      { position: 'absolute', top: 0, right: 0, width: COVER_WIDTH, height: OG_HEIGHT, clipPath: SLANT, backgroundImage: coverBackground(h + p.tone) },
      ...(p.cover ? [{ type: 'img', props: { src: p.cover, width: COVER_WIDTH, height: OG_HEIGHT } }] : []),
    ),
    flower(46, `oklch(.80 .085 ${h} / .55)`, { left: 610, top: 46 }),
    flower(24, `oklch(.79 .07 ${h2(h)} / .55)`, { left: 662, top: 104 }),
    box(
      {
        position: 'absolute',
        top: 0,
        left: 0,
        width: OG_WIDTH - COVER_WIDTH,
        height: OG_HEIGHT,
        padding: `56px ${PADDING_X}px 52px`,
        flexDirection: 'column',
        justifyContent: 'space-between',
      },
      box(
        { alignItems: 'center', gap: 18 },
        avatar(p.site, 64, 4),
        box(
          { flexDirection: 'column', gap: 2 },
          line({ fontSize: 26, fontWeight: 700 }, p.site.title),
          line({ fontSize: 20, color: muted }, p.site.author),
        ),
      ),
      box(
        { flexDirection: 'column', alignItems: 'flex-start', gap: 22 },
        ...(p.category
          ? [line({ padding: '5px 20px', borderRadius: 999, backgroundColor: 'white', color: accent, fontSize: 22, letterSpacing: '0.1em', boxShadow: `0 0 0 1.5px oklch(.84 .055 ${h})` }, p.category)]
          : []),
        line({ display: 'block', fontSize: size, fontWeight: 700, lineHeight: 1.28, letterSpacing: '0.02em', lineClamp: 3, textWrap: 'balance', overflowWrap: 'break-word' }, p.title),
      ),
      box(
        { alignItems: 'center', gap: 24, fontSize: 22 },
        line({ color: muted, letterSpacing: '0.04em' }, p.date),
        box({ gap: 16, color: accent, overflow: 'hidden' }, ...p.tags.slice(0, 4).map((t) => line({ flexShrink: 0 }, `#${t}`))),
      ),
    ),
  );
}

export function siteCard(s: SiteCardData): OgNode {
  const h = s.site.hue;
  return box(
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      position: 'relative',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: OG_FAMILY,
      color: `oklch(.30 .03 ${h})`,
      backgroundColor: `oklch(.92 .03 ${h2(h)})`,
      backgroundImage: heroBackground(h),
    },
    flower(120, `oklch(.80 .085 ${h} / .4)`, { left: 80, top: 70 }),
    flower(60, `oklch(.79 .07 ${h2(h)} / .5)`, { left: 205, top: 190 }),
    flower(150, `oklch(.80 .085 ${h} / .35)`, { right: 70, bottom: 60 }),
    flower(56, `oklch(.87 .06 ${h3(h)} / .7)`, { right: 250, bottom: 190 }),
    avatar(s.site, 132, 6),
    ...(s.subtitle ? [line({ marginTop: 26, fontSize: 30, letterSpacing: '0.12em', color: `oklch(.45 .04 ${h})` }, s.subtitle)] : []),
    line({ marginTop: s.subtitle ? 4 : 28, fontSize: 76, fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1.25, maxWidth: 1000, textAlign: 'center' }, s.site.title),
    ...(s.line ? [line({ display: 'block', marginTop: 18, maxWidth: 940, fontSize: 26, letterSpacing: '0.2em', textAlign: 'center', color: `oklch(.42 .03 ${h})`, lineClamp: 2 }, s.line)] : []),
    line({ position: 'absolute', bottom: 40, fontSize: 20, letterSpacing: '0.06em', color: `oklch(.50 .03 ${h})` }, s.host),
  );
}
