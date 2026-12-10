// subset-font and fontverter ship no types; the parts of their APIs the theme uses (fonts.ts).
declare module 'subset-font' {
  /** A copy of `font` with only the glyphs `text` needs, in `targetFormat` (default: the input's format). */
  export default function subsetFont(
    font: Uint8Array,
    text: string,
    options?: { targetFormat?: 'sfnt' | 'truetype' | 'woff' | 'woff2'; preserveNameIds?: number[]; noLayoutClosure?: boolean },
  ): Promise<Buffer>;
}

declare module 'fontverter' {
  /** `font` (TrueType / OpenType, WOFF or WOFF2) converted to `format`. */
  export function convert(font: Uint8Array, format: 'sfnt' | 'truetype' | 'woff' | 'woff2'): Promise<Buffer>;
}
