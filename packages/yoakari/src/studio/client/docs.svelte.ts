// The documents being written (posts, moments, pages). A document is a whole Markdown file (frontmatter +
// body) plus the pictures in its folder. Anything not yet committed is kept in IndexedDB, so a closed tab or a
// lost sign-in loses nothing.
import { site } from './env.ts';
import { isoInZone, join, split, tryRead, write } from './frontmatter.ts';
import { blobBytes, type RepoDoc } from './github.ts';
import { idbDel, idbEntries, idbSet } from './idb.ts';
import { frontmatterFor, type Kind, KINDS, shownKinds } from './kinds.ts';
import { fileNameFor, uniqueFileName } from './names.ts';
import { fail, repo, ui } from './ui.svelte.ts';

export interface Asset {
  name: string;
  /** `repo`: committed (fetched by `oid` when shown); `added`: pasted in the studio; `deleted`: removed in the studio. */
  state: 'repo' | 'added' | 'deleted';
  oid?: string;
  size: number;
  blob?: Blob;
}

export interface Doc {
  kind: Kind;
  /** `repo:<path>` for documents in the repository, `local:<id>` for ones that were never committed. */
  key: string;
  /** Repository path of the Markdown file; null until the document is first committed. */
  path: string | null;
  /** Folder name under the kind's folder (`slug/index.md`), or the file name without extension (`slug.md`). */
  slug: string;
  /** `slug/index.md` documents keep pictures next to them; `slug.md` ones (all pages) cannot take new pictures. */
  folder: boolean;
  /** Blob id and text of the file when editing started (null for documents not in the repository). */
  baseOid: string | null;
  baseText: string | null;
  text: string;
  assets: Asset[];
  updatedAt: number;
}

export const docs = $state({
  all: {} as Record<string, Doc>,
  current: null as string | null,
});

export const currentDoc = () => (docs.current ? docs.all[docs.current] ?? null : null);

export const isDirty = (d: Doc) => d.text !== d.baseText || d.assets.some((a) => a.state !== 'repo');

/** Documents with changes the repository does not have (new ones included), most recently edited first. */
export const dirtyDocs = () => Object.values(docs.all).filter(isDirty).sort((a, b) => b.updatedAt - a.updatedAt);

const LAST_KEY = 'yoakari-studio-current';

export async function loadDocs() {
  // drafts saved before the studio wrote moments and pages are posts
  for (const [, doc] of await idbEntries<Omit<Doc, 'kind'> & { kind?: Kind }>('doc:')) docs.all[doc.key] = { ...doc, kind: doc.kind ?? 'posts' };
  const last = localStorage.getItem(LAST_KEY);
  if (last && docs.all[last]) {
    docs.current = last;
    if (shownKinds.includes(docs.all[last].kind)) ui.kind = docs.all[last].kind;
  }
}

export function select(key: string | null) {
  docs.current = key;
  if (key) localStorage.setItem(LAST_KEY, key);
  else localStorage.removeItem(LAST_KEY);
}

/* ---------- saving work to IndexedDB (debounced) ---------- */
const timers = new Map<string, number>();
function save(key: string) {
  timers.delete(key);
  const live = docs.all[key];
  if (!live) return;
  // committed work with nothing new is not kept: reopening reads it from the repository
  const done = isDirty(live) || !live.path ? idbSet(`doc:${key}`, $state.snapshot(live)) : idbDel(`doc:${key}`);
  done.catch((err) => fail(err, `没能把「${live.slug}」存进浏览器`));
}
function persist(doc: Doc) {
  clearTimeout(timers.get(doc.key));
  timers.set(doc.key, window.setTimeout(() => save(doc.key), 300));
}
/** Writes pending saves now (the tab is being hidden or closed). */
export function flushDocs() {
  for (const [key, t] of timers) {
    clearTimeout(t);
    save(key);
  }
}

/** Saves a change made directly on the document (e.g. its folder name). */
export function touch(doc: Doc) {
  doc.updatedAt = Date.now();
  persist(doc);
}

export function setText(doc: Doc, text: string) {
  if (doc.text === text) return;
  doc.text = text;
  doc.updatedAt = Date.now();
  persist(doc);
}

export function setBody(doc: Doc, body: string) {
  setText(doc, join(split(doc.text).fm, body));
}

/** Throws when the YAML cannot be parsed (the form shows it). */
export function setField(doc: Doc, key: string, value: unknown) {
  setText(doc, join(write(split(doc.text).fm ?? '', key, value), split(doc.text).body));
}

/* ---------- opening and creating ---------- */
export function fromRepo(post: RepoDoc): Doc {
  return {
    kind: post.kind,
    key: `repo:${post.path}`,
    path: post.path,
    slug: post.slug,
    folder: post.dir !== KINDS[post.kind].dir,
    baseOid: post.oid,
    baseText: post.text,
    text: post.text,
    assets: post.assets.map((a) => ({ name: a.name, state: 'repo', oid: a.oid, size: a.size })),
    updatedAt: Date.now(),
  };
}

/** Opens a document from the repository, or the local copy of it with unsubmitted changes. */
export function openRepo(post: RepoDoc) {
  const key = `repo:${post.path}`;
  const open = docs.all[key];
  // a document without changes follows the repository (the list may be newer than when it was first opened)
  if (!open || (!isDirty(open) && !sameAsRepo(open, post))) docs.all[key] = fromRepo(post);
  select(key);
}

const sameAsRepo = (doc: Doc, post: RepoDoc) =>
  doc.baseOid === post.oid && doc.assets.length === post.assets.length && post.assets.every((a) => doc.assets.some((x) => x.name === a.name && x.oid === a.oid));

/** Throws away the studio's changes to a document and loads it as `post` (read fresh from the repository). */
export function reload(doc: Doc, post: RepoDoc) {
  clearTimeout(timers.get(doc.key));
  timers.delete(doc.key);
  docs.all[doc.key] = fromRepo(post);
  idbDel(`doc:${doc.key}`).catch((err) => fail(err, `没能从浏览器里删掉「${doc.slug}」的旧草稿`));
}

/** Frontmatter of a new document, published now. */
export const newFrontmatter = (kind: Kind, title: string) => frontmatterFor(kind, title, isoInZone(new Date(), site.timezone));

export function create(kind: Kind, slug: string, text: string): Doc {
  const doc: Doc = { kind, key: `local:${crypto.randomUUID()}`, path: null, slug, folder: KINDS[kind].folders, baseOid: null, baseText: null, text, assets: [], updatedAt: Date.now() };
  docs.all[doc.key] = doc;
  persist(doc);
  select(doc.key);
  return doc;
}

/** A moment needs no name or title: it starts right away, its folder named after the minute (2026-04-10-1612). */
export function createMoment(): Doc {
  const published = isoInZone(new Date(), site.timezone);
  const minute = `${published.slice(0, 10)}-${published.slice(11, 13)}${published.slice(14, 16)}`;
  const taken = new Set([...repo.docs, ...Object.values(docs.all)].filter((d) => d.kind === 'moments').map((d) => d.slug));
  let slug = minute;
  for (let i = 2; taken.has(slug); i++) slug = `${minute}-${i}`;
  return create('moments', slug, join(frontmatterFor('moments', '', published), '\n'));
}

/** Drops a document: a never-committed one is gone, a repository one goes back to its committed state. */
export function discard(doc: Doc) {
  clearTimeout(timers.get(doc.key));
  timers.delete(doc.key);
  delete docs.all[doc.key];
  idbDel(`doc:${doc.key}`).catch((err) => fail(err, `没能从浏览器里删掉「${doc.slug}」`));
  if (docs.current === doc.key) select(null);
}

/* ---------- images ---------- */
export function addAsset(doc: Doc, blob: Blob, wanted: string): string {
  if (!doc.folder) {
    throw new Error(doc.kind === 'pages'
      ? '页面是单个 .md 文件，没有自己的文件夹放图片；图片可以放进 public/，再用 /图片名 引用'
      : '这篇文章是单个 .md 文件，没有自己的文件夹放图片；改成 文章名/index.md 的形式后再加图片');
  }
  const name = uniqueFileName(wanted, new Set(doc.assets.filter((a) => a.state !== 'deleted').map((a) => a.name)));
  const old = doc.assets.find((a) => a.name === name && a.state === 'deleted');
  if (old) Object.assign(old, { state: 'added', blob, size: blob.size });
  else doc.assets.push({ name, state: 'added', size: blob.size, blob });
  doc.updatedAt = Date.now();
  persist(doc);
  return name;
}

/**
 * Pictures dropped, pasted or picked for the text go into the document's folder; returns the Markdown that shows
 * them. A moment's pictures are not placed in the text but listed in `images` (the grid under the note), so
 * nothing is returned for them.
 */
export function addImages(doc: Doc, files: File[]): string {
  const names = files.map((f) => addAsset(doc, f, fileNameFor(f)));
  if (doc.kind === 'moments') {
    const images = tryRead(split(doc.text).fm).fields?.images;
    setField(doc, 'images', [...(Array.isArray(images) ? images : []), ...names.map((n) => `./${n}`)]);
    return '';
  }
  return names.map((n) => `![](./${encodeURI(n)})`).join('\n');
}

export function removeAsset(doc: Doc, name: string) {
  const a = doc.assets.find((x) => x.name === name);
  if (!a) return;
  if (a.state === 'added' && !a.oid) doc.assets.splice(doc.assets.indexOf(a), 1);
  else a.state = 'deleted';
  persist(doc);
}

export function restoreAsset(doc: Doc, name: string) {
  const a = doc.assets.find((x) => x.name === name);
  // a blob is content the repository does not have yet (a new image, or a replacement of a committed one)
  if (a?.state === 'deleted') a.state = a.blob ? 'added' : 'repo';
  persist(doc);
}

/* ---------- after a commit ---------- */
/**
 * The document is in the repository as `text` now. `from` is what the commit was made from: when the text is
 * still that, it becomes `text` (which differs when the commit published a draft); text typed while the
 * commit was under way stays, as a change on top of it.
 */
export function committed(doc: Doc, path: string, oid: string, text: string, from: string) {
  const assets: Asset[] = [];
  for (const a of doc.assets) {
    if (a.state === 'deleted') continue;
    if (a.blob) {
      // in the repository now: drop the blob (so it is no longer a change), keep showing it without a download
      if (!a.oid) throw new Error(`图片 ${a.name} 提交后没有 blob id`);
      urls.set(a.oid, objectUrl(a.blob));
    }
    assets.push({ name: a.name, state: 'repo', oid: a.oid, size: a.size });
  }
  const key = `repo:${path}`;
  const next: Doc = { ...$state.snapshot(doc), key, path, baseOid: oid, baseText: text, text: doc.text === from ? text : doc.text, assets, updatedAt: Date.now() };
  clearTimeout(timers.get(doc.key));
  timers.delete(doc.key);
  idbDel(`doc:${doc.key}`).catch((err) => fail(err, `「${doc.slug}」已经提交，但浏览器里的草稿没能删掉`));
  if (key !== doc.key) delete docs.all[doc.key];
  docs.all[key] = next;
  if (docs.current === doc.key) select(key);
  persist(next);
}

/* ---------- image URLs for the preview ---------- */
const urls = new Map<string, string>(); // oid or blob identity → object URL
const blobUrls = new WeakMap<Blob, string>();
export const assetVersion = $state({ n: 0 });

function objectUrl(blob: Blob) {
  let u = blobUrls.get(blob);
  if (!u) {
    u = URL.createObjectURL(blob);
    blobUrls.set(blob, u);
  }
  return u;
}

/** URL of an image of the document for the preview, or undefined while a committed image is still downloading. */
export function assetUrl(doc: Doc, name: string, onError: (err: unknown) => void): string | undefined {
  const a = doc.assets.find((x) => x.name === name && x.state !== 'deleted');
  if (!a) return undefined;
  if (a.blob) return objectUrl(a.blob);
  if (!a.oid) return undefined;
  if (urls.has(a.oid)) return urls.get(a.oid) || undefined; // '' while downloading
  urls.set(a.oid, '');
  blobBytes(a.oid).then(
    (bytes) => {
      urls.set(a.oid!, URL.createObjectURL(new Blob([bytes as BlobPart])));
      assetVersion.n++;
    },
    (err) => {
      urls.delete(a.oid!);
      onError(err);
    },
  );
  return undefined;
}
