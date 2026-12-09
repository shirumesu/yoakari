// Previews of the site's images in the settings form. An option can hold an image picked in the studio (not
// committed yet), a URL or a path under public/ (loaded as is), or a file in the project (`./src/assets/a.webp`),
// which is read from the repository when signed in.
import { signedIn } from './account.svelte.ts';
import { repoPath } from './env.ts';
import { blobBytes, snapshot } from './github.ts';
import { settings } from './settings.svelte.ts';

export type Preview = { url: string } | { note: string };

/** Project files read from the repository (path → preview); 'loading' while the request is out. */
const fetched = new Map<string, Preview | 'loading'>();
const version = $state({ n: 0 });
const blobUrls = new WeakMap<Blob, string>();

function blobUrl(blob: Blob) {
  let u = blobUrls.get(blob);
  if (!u) {
    u = URL.createObjectURL(blob);
    blobUrls.set(blob, u);
  }
  return u;
}

async function fromRepo(path: string): Promise<Preview> {
  const { oids } = await snapshot([repoPath(path)]);
  if (!oids[0]) return { note: `仓库里没有 ${path}` };
  // an SVG only shows as an image with its type
  return { url: URL.createObjectURL(new Blob([(await blobBytes(oids[0])) as BlobPart], path.endsWith('.svg') ? { type: 'image/svg+xml' } : {})) };
}

/** What to show for an image option's value (null when it is empty). */
export function previewOf(value: string): Preview | null {
  version.n;
  if (!value) return null;
  if (/^(https?:\/\/|\/)/.test(value)) return { url: value };
  if (!value.startsWith('./')) return { note: '项目里的图片写 ./ 开头的路径，public/ 下的写 / 开头，或者填完整网址' };
  const path = value.slice(2);
  const upload = settings.uploads[path];
  if (upload) return { url: blobUrl(upload) };
  if (!signedIn()) return { note: '项目里的图片，登录后才能显示预览' };
  const hit = fetched.get(path);
  if (hit === 'loading') return { note: '读取中…' };
  if (hit) return hit;
  fetched.set(path, 'loading');
  fromRepo(path).then(
    (preview) => fetched.set(path, preview),
    (err: Error) => {
      console.error(`yoakari studio: reading ${path} failed`, err);
      fetched.set(path, { note: `读不到这张图：${err.message}` });
    },
  ).finally(() => version.n++);
  return { note: '读取中…' };
}
