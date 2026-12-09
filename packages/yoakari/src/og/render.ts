// Turns the cards of cards.ts into image files: satori lays a card out as SVG (text drawn as paths in 资源圆体),
// sharp rasterises it (its librsvg handles everything satori writes, so no second native renderer is needed).
/// <reference path="../subset-font.d.ts" />
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import type { Weight } from '../fonts.ts';
import { OG_FAMILY, OG_HEIGHT, OG_WIDTH, type OgNode } from './cards.ts';

/** Printable ASCII (dates, tags' #) and the ellipsis satori ends a clamped title with. */
const ALWAYS = `${Array.from({ length: 0x5f }, (_, i) => String.fromCharCode(0x20 + i)).join('')}…`;

export interface OgFont {
  name: string;
  data: Buffer;
  weight: Weight;
  style: 'normal';
}

/**
 * 资源圆体 Regular and Bold (the woff2 `files`) cut down to the characters of `text`, as OpenType: satori would
 * otherwise parse the full 5 MB fonts. Made once for all the images of a build, so every card draws from the
 * same two subsets.
 */
export async function ogFonts(text: string, files: Record<Weight, string>): Promise<OgFont[]> {
  const chars = [...new Set(text + ALWAYS)].filter((c) => c >= ' ').join('');
  return Promise.all(
    ([400, 700] as const).map(async (weight) => ({
      name: OG_FAMILY,
      weight,
      style: 'normal' as const,
      data: await subsetFont(await readFile(files[weight]), chars, { targetFormat: 'sfnt' }),
    })),
  );
}

/** The image file at `path` cropped to cover `width` × `height`, as a data URI for a card. */
export async function imageData(path: string, width: number, height: number): Promise<string> {
  const png = await sharp(path).resize(width, height, { fit: 'cover' }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** A card as a JPEG (a tenth of the size of a PNG of the same gradients). `name` says which image a warning is about. */
export async function renderJpeg(card: OgNode, fonts: OgFont[], name: string): Promise<Buffer> {
  const missing = new Set<string>();
  const svg = await satori(card as never, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
    // a style satori cannot draw is a mistake in cards.ts, not something to drop quietly
    onStyleError: (err) => {
      throw err;
    },
    // characters 资源圆体 does not have (emoji and the like) are left out of the image, and said so
    loadAdditionalAsset: async (_language, segment) => {
      missing.add(segment);
      return [];
    },
  });
  if (missing.size) console.warn(`yoakari: ${name}: the font has no glyphs for "${[...missing].join('')}", left out of the image`);
  // full-resolution colour (no chroma subsampling) keeps the edges of the text clean
  return sharp(Buffer.from(svg)).jpeg({ quality: 85, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
}
