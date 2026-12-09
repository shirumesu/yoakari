// The build side of the Open Graph images (routes/og): what the pages need from the theme's own files.
import { fontFile } from '../fonts.ts';

/** Paths of the full body fonts (routes are bundled into the build folder, away from the theme's fonts/). */
const FONTS_ID = 'virtual:yoakari/og-fonts';
/**
 * Dependencies that read their own wasm files from disk when they run, which breaks once Vite bundles them into
 * the pages. A site does not depend on them itself (so Vite cannot leave them for the site to resolve): the
 * pages import them from where the theme has them.
 */
const UNBUNDLED = ['satori', 'subset-font'];

export function ogImages() {
  // file: URLs rather than paths, which Node would not take as import specifiers on Windows
  const external = new Map(UNBUNDLED.map((name) => [name, import.meta.resolve(name)]));
  return {
    name: 'yoakari:og',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (id === FONTS_ID) return `\0${FONTS_ID}`;
      const url = external.get(id);
      if (url) return { id: url, external: true };
    },
    load(id: string) {
      if (id === `\0${FONTS_ID}`) return `export default ${JSON.stringify({ 400: fontFile(400), 700: fontFile(700) })};`;
    },
  };
}
