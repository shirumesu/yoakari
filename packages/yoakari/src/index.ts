import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import svelte from '@astrojs/svelte';
import type { AstroIntegration } from 'astro';
import expressiveCode from 'astro-expressive-code';
// imported up front: a dynamic import() in build:done would go through Vite's module runner, closed by then
import * as pagefind from 'pagefind';
import rehypeKatex from 'rehype-katex';
import remarkBreaks from 'remark-breaks';
import remarkDirective from 'remark-directive';
import remarkMath from 'remark-math';
import { parseEnv } from 'node:util';
import { z } from 'astro/zod';
import { postDates, writeHeaders } from './build-output.ts';
import { configSchema, parseConfig, type YoakariConfig, type YoakariUserConfig } from './config.ts';
import { bodyFontCss, bodyFontPreload, type FontBuild, fontCssPlugin, monoStylesheets, subsetBodyFont } from './fonts.ts';
import { codeBlocks } from './markdown/expressive-code.ts';
import { rehypePostImages } from './markdown/rehype-post-images.ts';
import { rehypeYoakari } from './markdown/rehype-yoakari.ts';
import { remarkComponents } from './markdown/remark-components.ts';
import { remarkRehypeOptions } from './markdown/remark-rehype-options.ts';
import { remarkYoakari } from './markdown/remark-yoakari.ts';
import { ogImages } from './og/vite.ts';
import { devAuthMiddleware } from './studio/dev-auth.ts';
import { githubRepo, linkMeta } from './utils/remote.ts';

export type { YoakariUserConfig } from './config.ts';

/** Routes the theme provides. A site that has its own file for the same route (a page, or a file in public/) keeps its own. */
const ROUTES: Array<[pattern: string, file: string]> = [
  ['/', 'index'],
  ['/page/[page]', 'page/[page]'],
  ['/posts/[...slug]', 'posts/[...slug]'],
  ['/archive', 'archive'],
  ['/tags/[tag]', 'tags/[tag]'],
  ['/categories/[category]', 'categories/[category]'],
  ['/series/[series]', 'series/[series]'],
  ['/rss.xml', 'rss.xml'],
  ['/rss.xsl', 'rss.xsl'],
  ['/rss.css', 'rss.css'],
  ['/robots.txt', 'robots.txt'],
  ['/og/[...path].jpg', 'og/[...path].jpg'],
  ['/404', '404'],
];
const PAGE_EXTENSIONS = ['.astro', '.md', '.mdx', '.ts', '.js', '.html'];

/** Read when `yoakari()` gets no options. Keeping the options in this file lets the studio's settings page edit them. */
export const CONFIG_FILE = 'yoakari.config.json';

/** What the studio page needs to know at build time (virtual:yoakari/studio). */
export interface StudioBuildInfo {
  /** Path of the options file relative to the site folder, or null when the options are written in astro.config. */
  configFile: string | null;
  /** The options file as written (without defaults filled in), so the settings page starts from what is in the repo. */
  configText: string | null;
}

/**
 * `yoakari({...})` takes the options inline; `yoakari()` reads them from `yoakari.config.json`
 * next to astro.config (that is the form the studio's settings page can edit).
 */
export default function yoakari(userConfig?: YoakariUserConfig): AstroIntegration {
  const inline = userConfig === undefined ? undefined : parseConfig(userConfig);
  /** Set by a build with `webFonts`: where the body font subsets go once the pages are written. */
  let fontBuild: Omit<FontBuild, 'outDir'> | null = null;
  /** Set by a build of a site with the studio: the folder whose git commit goes into /studio/build.json. */
  let stampRoot: URL | null = null;
  /** Where a build's assets go (for _headers), and each post's last change by path (for the sitemap's lastmod). */
  let output = { base: '/', assetsDir: '_astro' };
  let lastmod = new Map<string, Date>();

  return {
    name: 'yoakari',
    hooks: {
      'astro:config:setup': ({ config: astroConfig, command, injectRoute, updateConfig, addWatchFile, logger }) => {
        if (!astroConfig.site) {
          throw new Error('yoakari: set `site` in astro.config (RSS, sitemap and canonical links need the full URL).');
        }
        const studioInfo: StudioBuildInfo = { configFile: null, configText: null };
        let config: YoakariConfig;
        if (inline) config = inline;
        else {
          const file = new URL(CONFIG_FILE, astroConfig.root);
          if (!existsSync(file)) throw new Error(`yoakari: no options given and ${CONFIG_FILE} not found next to astro.config`);
          const text = readFileSync(file, 'utf8');
          let json: unknown;
          try {
            json = JSON.parse(text);
          } catch (err) {
            throw new Error(`yoakari: ${CONFIG_FILE} is not valid JSON: ${(err as Error).message}`);
          }
          config = parseConfig(json);
          addWatchFile(file);
          studioInfo.configFile = CONFIG_FILE;
          studioInfo.configText = text;
        }
        // JSON Schema of the options file, for editor completion: "$schema": "./.astro/yoakari.schema.json"
        const dotAstro = new URL('.astro/', astroConfig.root);
        mkdirSync(dotAstro, { recursive: true });
        writeFileSync(new URL('yoakari.schema.json', dotAstro), `${JSON.stringify(z.toJSONSchema(configSchema, { io: 'input' }), null, 2)}\n`);

        for (const [pattern, file] of ROUTES) {
          const endpoint = /\.(xml|xsl|css|jpg|txt)$/.test(file);
          const own = PAGE_EXTENSIONS.some((ext) => existsSync(new URL(`pages/${file}${ext}`, astroConfig.srcDir)))
            || (endpoint && existsSync(new URL(file, astroConfig.publicDir)));
          if (own) logger.info(`${pattern}: using the site's own file`);
          else injectRoute({ pattern, entrypoint: `astro-yoakari/routes/${file}${endpoint ? '.ts' : '.astro'}` });
        }
        // optional pages: only built when configured, at the path the site chose
        if (config.bookmarks) injectRoute({ pattern: config.bookmarks.path.replace(/\/$/, ''), entrypoint: 'astro-yoakari/routes/bookmarks.astro' });
        if (config.bangumi) injectRoute({ pattern: config.bangumi.path.replace(/\/$/, ''), entrypoint: 'astro-yoakari/routes/bangumi.astro' });
        if (config.moments) injectRoute({ pattern: config.moments.path.replace(/\/$/, ''), entrypoint: 'astro-yoakari/routes/moments.astro' });
        if (config.projects) injectRoute({ pattern: config.projects.path.replace(/\/$/, ''), entrypoint: 'astro-yoakari/routes/projects.astro' });
        if (config.friends) {
          injectRoute({ pattern: config.friends.path.replace(/\/$/, ''), entrypoint: 'astro-yoakari/routes/friends.astro' });
          if (config.friends.screenshot !== false) injectRoute({ pattern: `${config.friends.path}shots/[shot].webp`, entrypoint: 'astro-yoakari/routes/friend-shots/[shot].webp.ts' });
        }
        if (config.studio) {
          injectRoute({ pattern: '/studio', entrypoint: 'astro-yoakari/routes/studio.astro' });
          if (command === 'build') stampRoot = astroConfig.root;
        }
        // Markdown pages of the site's own (`pages` collection, see loaders.ts): `src/content/pages/now.md` → /now/
        if (existsSync(new URL('content/pages/', astroConfig.srcDir))) injectRoute({ pattern: '/[slug]', entrypoint: 'astro-yoakari/routes/page-entry.astro' });

        // images of the site given as `./path` (relative to the project) go through Astro's image pipeline
        const siteImages = {
          hero: localImage(config.hero.image, astroConfig.root, 'hero.image'),
          avatar: localImage(config.author.avatar, astroConfig.root, 'author.avatar'),
          // a slide given as a public/ path or URL stays a string
          slides: config.hero.slides.map((s, i) => localImage(s, astroConfig.root, `hero.slides.${i}`) ?? { url: s }),
          // friends.items[i].screenshot as `./path` (one given as a public/ path or URL is used as written)
          friends: (config.friends?.items ?? []).map((f, i) => localImage(f.screenshot, astroConfig.root, `friends.items.${i}.screenshot`)),
          // projects.items[i].image as `./path`, likewise
          projects: (config.projects?.items ?? []).map((p, i) => localImage(p.image, astroConfig.root, `projects.items.${i}.image`)),
        };

        const fonts = config.webFonts
          ? { css: bodyFontCss(command === 'dev', astroConfig.base), preload: bodyFontPreload(command === 'dev'), stylesheets: monoStylesheets() }
          : { css: '', preload: '', stylesheets: [] };
        output = { base: astroConfig.base, assetsDir: astroConfig.build.assets };
        if (config.webFonts && command === 'build') {
          const studioPage = /^studio(?:[\\/]index)?\.html$/;
          fontBuild = { base: astroConfig.base, assetsDir: astroConfig.build.assets, skip: (page) => config.studio !== undefined && studioPage.test(page) };
        }

        const customCss = config.customCss.map((path) =>
          path.startsWith('.') || path.startsWith('/') ? fileURLToPath(new URL(path, astroConfig.root)) : path,
        );

        updateConfig({
          // Expressive Code has to come before MDX so that code blocks in .mdx are handled too.
          integrations: [
            expressiveCode(codeBlocks(config)),
            mdx(),
            sitemap({
              filter: (page) => !new URL(page).pathname.endsWith('/studio/'),
              // filled in by this integration's astro:build:done, which runs before the sitemap's
              serialize: (item) => {
                const changed = lastmod.get(decodeURI(new URL(item.url).pathname));
                return changed ? { ...item, lastmod: changed.toISOString() } : item;
              },
            }),
            svelte(),
          ],
          // Astro 7 defaults to Sätteri; the extensions below (directives, math) only exist as remark plugins.
          markdown: {
            processor: unified({
              remarkPlugins: [
                remarkMath,
                remarkDirective,
                [remarkComponents, { remote: { linkMeta, githubRepo } }],
                remarkYoakari,
                ...(config.breaks ? [remarkBreaks] : []),
              ],
              remarkRehype: remarkRehypeOptions,
              rehypePlugins: [rehypeKatex, rehypeYoakari, rehypePostImages],
            }),
          },
          vite: {
            plugins: [
              virtualModules(config, customCss, fonts, siteImages, studioInfo),
              fontCssPlugin(),
              ogImages(),
              // `astro dev` answers /studio/auth/* itself (the deployed site has the Worker for that), reading GITHUB_* from .env
              ...(config.studio && command === 'dev' ? [devAuthMiddleware(devEnv(astroConfig.root))] : []),
            ],
          },
        });
      },

      'astro:config:done': ({ injectTypes }) => {
        injectTypes({
          filename: 'yoakari.d.ts',
          content: `declare module 'virtual:yoakari/config' {
  const config: import('astro-yoakari/config').YoakariConfig;
  export default config;
}
declare module 'virtual:yoakari/custom-css' {}
declare module 'virtual:yoakari/fonts' {
  /** @font-face rules of the body font, to inline in the page's head: the full font in dev, a placeholder that the build fills in ('' with \`webFonts: false\`). */
  const css: string;
  export default css;
  /** The body font's preload: a placeholder that the build turns into the page's preloads ('' in dev and with \`webFonts: false\`). */
  export const preload: string;
}
declare module 'virtual:yoakari/images' {
  /** The hero and avatar images when the options give them as \`./path\` (null otherwise: a public/ path or a URL, used as written). */
  const images: {
    hero: import('astro').ImageMetadata | null;
    avatar: import('astro').ImageMetadata | null;
    /** \`hero.slides\`: imported images, or the public/ path or URL as written. */
    slides: Array<import('astro').ImageMetadata | string>;
    /** \`friends.items[i].screenshot\` when given as \`./path\`, null otherwise. */
    friends: Array<import('astro').ImageMetadata | null>;
    /** \`projects.items[i].image\` when given as \`./path\`, null otherwise. */
    projects: Array<import('astro').ImageMetadata | null>;
  };
  export default images;
}
declare module 'virtual:yoakari/studio' {
  const info: import('astro-yoakari').StudioBuildInfo;
  export default info;
}`,
        });
      },

      'astro:build:done': async ({ dir, logger }) => {
        await writeHeaders(dir, output.base, output.assetsDir);
        lastmod = await postDates(dir, output.base);
        if (stampRoot) {
          // the studio follows a commit until the site serves it (studio/client/deploy.svelte.ts)
          const commit = gitHead(stampRoot, logger);
          mkdirSync(new URL('studio/', dir), { recursive: true });
          writeFileSync(new URL('studio/build.json', dir), `${JSON.stringify({ commit })}\n`);
        }
        if (fontBuild) {
          const fonts = await subsetBodyFont({ ...fontBuild, outDir: dir });
          const kb = (b: number) => `${Math.round(b / 1024)} KB`;
          const own = fonts.own.length ? `; each page's own characters: ${kb(fonts.own.reduce((a, b) => a + b, 0) / fonts.own.length)} on average, ${kb(Math.max(...fonts.own))} at most` : '';
          logger.info(`body font: ${fonts.shared.characters} characters shared by the ${fonts.pages} pages, ${fonts.shared.sizes.map(kb).join(' + ')}${own}`);
        }
        const { index, errors } = await pagefind.createIndex({});
        if (!index) throw new Error(`yoakari: could not start Pagefind: ${errors.join('; ')}`);
        const added = await index.addDirectory({ path: fileURLToPath(dir) });
        if (added.errors.length) throw new Error(`yoakari: Pagefind indexing failed: ${added.errors.join('; ')}`);
        const written = await index.writeFiles({ outputPath: fileURLToPath(new URL('pagefind/', dir)) });
        if (written.errors.length) throw new Error(`yoakari: Pagefind could not write the index: ${written.errors.join('; ')}`);
        await pagefind.close();
        logger.info(`search index: ${added.page_count} pages`);
      },
    },
  };
}

/**
 * The commit a build is made from. A site built outside a git checkout has none: its studio then goes by the
 * checks GitHub reports on a commit alone, which is said in the build log.
 */
function gitHead(root: URL, logger: { warn: (msg: string) => void }): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(root), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    logger.warn(`studio: no git commit for /studio/build.json (${(err as Error).message.split('\n')[0]}); the studio will tell a live build by its checks only`);
    return null;
  }
}

/** process.env plus the project's .env file (astro dev does not put .env into process.env for integrations). */
function devEnv(root: URL): Record<string, string | undefined> {
  const file = new URL('.env', root);
  return { ...process.env, ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}) };
}

/** Absolute path of a site image given as `./path` or `../path` (relative to the project), null for a public/ path or URL. */
function localImage(value: string | undefined, root: URL, option: string): string | null {
  if (!value || !/^\.\.?\//.test(value)) return null;
  const path = fileURLToPath(new URL(value, root));
  if (!existsSync(path)) throw new Error(`yoakari: ${option} is ${value}, but there is no file at ${path}`);
  return path;
}

function virtualModules(
  config: YoakariConfig,
  customCss: string[],
  fonts: { css: string; preload: string; stylesheets: string[] },
  images: { hero: string | null; avatar: string | null; slides: Array<string | { url: string }>; friends: Array<string | null>; projects: Array<string | null> },
  studio: StudioBuildInfo,
) {
  const imports = (paths: string[]) => paths.map((p) => `import ${JSON.stringify(p)};`).join('\n');
  const single = [['hero', images.hero], ['avatar', images.avatar]] as const;
  const modules: Record<string, string> = {
    'virtual:yoakari/images': [
      ...single.map(([name, path]) => (path ? `import ${name} from ${JSON.stringify(path)};` : '')),
      ...images.slides.map((s, i) => (typeof s === 'string' ? `import slide${i} from ${JSON.stringify(s)};` : '')),
      `const slides = [${images.slides.map((s, i) => (typeof s === 'string' ? `slide${i}` : JSON.stringify(s.url))).join(', ')}];`,
      ...images.friends.map((path, i) => (path ? `import friend${i} from ${JSON.stringify(path)};` : '')),
      `const friends = [${images.friends.map((path, i) => (path ? `friend${i}` : 'null')).join(', ')}];`,
      ...images.projects.map((path, i) => (path ? `import project${i} from ${JSON.stringify(path)};` : '')),
      `const projects = [${images.projects.map((path, i) => (path ? `project${i}` : 'null')).join(', ')}];`,
      `export default { ${single.map(([name, path]) => `${name}: ${path ? name : 'null'}`).join(', ')}, slides, friends, projects };`,
    ].join('\n'),
    'virtual:yoakari/config': `export default ${JSON.stringify(config)};`,
    'virtual:yoakari/custom-css': imports(customCss),
    'virtual:yoakari/fonts': `${imports(fonts.stylesheets)}\nexport default ${JSON.stringify(fonts.css)};\nexport const preload = ${JSON.stringify(fonts.preload)};`,
    'virtual:yoakari/studio': `export default ${JSON.stringify(studio)};`,
  };
  return {
    name: 'yoakari:virtual',
    resolveId(id: string) {
      if (id in modules) return `\0${id}`;
    },
    load(id: string) {
      if (id.startsWith('\0') && id.slice(1) in modules) return modules[id.slice(1)];
    },
  };
}
