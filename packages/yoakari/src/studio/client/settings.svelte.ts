// The site settings page: edits yoakari.config.json as data, validated with the theme's own schema.
// Images picked in the form go to src/assets/ and are committed together with the file.
import { configSchema } from '../../config.ts';
import { buildInfo, configPath, repoPath } from './env.ts';
import { base64, commit, gitOid, readText, snapshot } from './github.ts';
import { idbDel, idbGet, idbSet } from './idb.ts';
import { fileNameFor, uniqueFileName } from './names.ts';
import { fail } from './ui.svelte.ts';

type Json = Record<string, unknown>;

export const settings = $state({
  data: null as Json | null,
  /** The file text the edit started from (the repository's when signed in, else the build's copy). */
  baseText: null as string | null,
  /** The edit was started on an older version of the file than the repository has now. */
  stale: false,
  loading: false,
  /** Images picked in the form and not committed yet: path in the site folder (`src/assets/hero.webp`) → file. */
  uploads: {} as Record<string, Blob>,
});

const STORE_KEY = 'settings';
type Saved = { data: Json; baseText: string; uploads: Record<string, Blob> };

/** Where uploaded images go, in the site folder: the options refer to them as `./src/assets/name.ext`. */
const ASSETS = 'src/assets';

const canonical = (v: unknown) => JSON.stringify(v);
export const settingsDirty = () => settings.data !== null && settings.baseText !== null && canonical(settings.data) !== canonical(JSON.parse(settings.baseText));

/** The file as it will be written: the original key order is kept, two-space indent, final newline. */
export const settingsText = () => `${JSON.stringify(settings.data, null, 2)}\n`;

function parse(text: string): Json {
  const data = JSON.parse(text) as unknown;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${configPath} 不是一个 JSON 对象`);
  return data as Json;
}

let loads = 0;
let edits = 0;

/** Unsubmitted edits if there are any, else the repository's file (signed in) or the build's copy. */
export async function loadSettings(fromRepo: boolean) {
  if (!configPath || buildInfo.configText === null) return;
  const n = ++loads;
  const editsBefore = edits;
  settings.loading = true;
  try {
    const saved = await idbGet<Omit<Saved, 'uploads'> & { uploads?: Saved['uploads'] }>(STORE_KEY);
    const base = fromRepo ? await readText(configPath) : null;
    if (fromRepo && !base) throw new Error(`仓库里没有 ${configPath}`);
    if (n !== loads) return; // a newer load is under way
    const baseText = base ? base.text : buildInfo.configText;
    if (edits !== editsBefore) {
      // edited while this was loading: keep the edits, only tell whether they are behind the repository
      settings.stale = settings.baseText !== baseText;
      return;
    }
    // drafts saved before the settings took images have no uploads
    if (saved) Object.assign(settings, { data: saved.data, baseText: saved.baseText, uploads: saved.uploads ?? {}, stale: saved.baseText !== baseText });
    else Object.assign(settings, { data: parse(baseText), baseText, uploads: {}, stale: false });
  } finally {
    if (n === loads) settings.loading = false;
  }
}

/** Keeps unsubmitted edits in the browser; edits that match the file again are dropped from it. */
function persist() {
  const done = settingsDirty()
    ? idbSet(STORE_KEY, $state.snapshot({ data: settings.data, baseText: settings.baseText, uploads: settings.uploads }))
    : idbDel(STORE_KEY);
  done.catch((err) => fail(err, '设置的修改没能存进浏览器'));
}

export function setSettings(data: Json) {
  edits++;
  settings.data = data;
  persist();
}

/** Drops the edits and loads the settings again (the repository's current file when signed in). */
export async function resetSettings(fromRepo: boolean) {
  edits++;
  await idbDel(STORE_KEY);
  await loadSettings(fromRepo);
}

/** Problems by path ("nav.0.href" → messages), from the same schema the build uses. */
export function settingsProblems(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!settings.data) return out;
  const res = configSchema.safeParse(settings.data);
  if (res.success) return out;
  for (const i of res.error.issues) {
    const key = i.path.join('.');
    out.set(key, [...(out.get(key) ?? []), i.message]);
  }
  return out;
}

/* ---------- images picked in the form ---------- */

/** Project files the options point to (`./src/assets/a.webp` → `src/assets/a.webp`), anywhere in them. */
const localPaths = (v: unknown): string[] =>
  typeof v === 'string' ? (v.startsWith('./') ? [v.slice(2)] : []) : v && typeof v === 'object' ? Object.values(v).flatMap(localPaths) : [];

/**
 * Keeps a picked image with the draft and returns the value for the option (`./src/assets/name.ext`). The name
 * is never one the options already use, so picking a new image does not quietly replace the old one.
 */
export function addUpload(file: File): string {
  const used = [...Object.keys(settings.uploads), ...localPaths(settings.data), ...(settings.baseText ? localPaths(JSON.parse(settings.baseText)) : [])];
  const taken = new Set(used.filter((p) => p.startsWith(`${ASSETS}/`)).map((p) => p.slice(ASSETS.length + 1)));
  const path = `${ASSETS}/${uniqueFileName(fileNameFor(file), taken)}`;
  settings.uploads[path] = file;
  persist();
  return `./${path}`;
}

/** The uploads the options use (an image picked and then replaced or removed is left out of the commit). */
export function usedUploads(): Array<[path: string, file: Blob]> {
  const used = new Set(localPaths(settings.data));
  return Object.entries(settings.uploads).filter(([p]) => used.has(p));
}

/* ---------- committing ---------- */

export class SettingsConflict extends Error {}

/**
 * Commits the options file with the images they use. Refuses (SettingsConflict) when the file changed in the
 * repository after the edit started, or an image's path holds a different file there, unless `overwrite`.
 */
export async function commitSettings(message: string, overwrite: boolean) {
  if (!configPath || settings.baseText === null) throw new Error('这个站点的设置写在 astro.config 里，不能在网页上改');
  const problems = settingsProblems();
  if (problems.size) throw new Error(`设置里还有 ${problems.size} 处问题，改好再提交`);
  const text = settingsText();
  const uploads = usedUploads();
  const { head, oids } = await snapshot([configPath, ...uploads.map(([p]) => repoPath(p))]);
  const additions = [{ path: configPath, contents: await base64(text) }];
  const clashes: string[] = [];
  for (const [i, [path, file]] of uploads.entries()) {
    const there = oids[i + 1];
    if (there === (await gitOid(file))) continue; // the very same file is already in the repository
    if (there !== null) clashes.push(path);
    additions.push({ path: repoPath(path), contents: await base64(file) });
  }
  if (!overwrite) {
    const reasons = [
      ...(oids[0] !== (await gitOid(settings.baseText)) ? ['仓库里的设置和你开始编辑时的版本不一样了（在别处改过）'] : []),
      ...(clashes.length ? [`仓库里已经有 ${clashes.join('、')}，内容和你上传的图片不一样`] : []),
    ];
    if (reasons.length) throw new SettingsConflict(reasons.join('；'));
  }
  const result = await commit(message, { additions, deletions: [] }, head);
  Object.assign(settings, { baseText: text, stale: false, uploads: {} });
  persist();
  return result;
}
