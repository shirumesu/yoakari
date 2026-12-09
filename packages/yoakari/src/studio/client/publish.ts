// Committing a document (or deleting one): checks first, then one commit with the Markdown file and its pictures.
import { type Doc, committed } from './docs.svelte.ts';
import { split, tryRead } from './frontmatter.ts';
import { base64, commit, type FileChanges, gitOid, type RepoDoc, snapshot } from './github.ts';
import { KINDS, reservedPages, targetPath, validPageName, validSlug } from './kinds.ts';
import { isExternal } from './names.ts';
import { afterCommit } from './ui.svelte.ts';

/** Problems that keep a document from building, in words for the properties panel. Empty when fine. */
export function problems(doc: Doc): string[] {
  const { fm, body } = split(doc.text);
  const { fields, error } = tryRead(fm);
  if (error !== null) return [`frontmatter 的 YAML 写错了：${error}`];
  const out: string[] = [];
  if (!doc.path && doc.kind === 'pages') {
    if (!validPageName(doc.slug)) out.push('页面名只能用小写字母、数字和 -，不能为空');
    else if (reservedPages.has(doc.slug)) out.push(`/${doc.slug}/ 是站点自带的页面，换一个名字`);
  } else if (!doc.path && !validSlug(doc.slug)) out.push('文件夹名只能用字母、数字、中文、- 和 _，不能为空');
  const parsed = KINDS[doc.kind].schema.safeParse(fields);
  if (!parsed.success) for (const i of parsed.error.issues) out.push(`${i.path.join('.') || '属性'}：${i.message}`);
  // pictures given as files next to the document have to be in its folder
  const missing = (src: unknown) => typeof src === 'string' && src !== '' && !isExternal(src) && !doc.assets.some((a) => a.name === src.replace(/^\.\//, '') && a.state !== 'deleted');
  if (doc.kind === 'posts' && missing(fields.image)) out.push(`封面图 ${fields.image} 不在这篇文章的文件夹里`);
  if (doc.kind === 'moments') {
    const images = Array.isArray(fields.images) ? fields.images : [];
    for (const src of images.filter(missing)) out.push(`图片 ${src} 不在这条动态的文件夹里`);
    if (!body.trim() && !images.length) out.push('动态还是空的：写几句话，或者放几张图片');
  }
  return out;
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

/** The files a commit of this document adds and deletes. */
export function changeList(doc: Doc) {
  const path = targetPath(doc);
  const dir = dirOf(path);
  return {
    path,
    write: [...(doc.text !== doc.baseText ? [path] : []), ...doc.assets.filter((a) => a.state === 'added').map((a) => `${dir}/${a.name}`)],
    remove: doc.assets.filter((a) => a.state === 'deleted' && a.oid).map((a) => `${dir}/${a.name}`),
  };
}

export class Conflict extends Error {}

/**
 * Commits the document. Refuses (Conflict) when the file changed in the repository after the studio
 * loaded it, unless `overwrite`; refuses a new document whose name is taken.
 */
export async function publishDoc(doc: Doc, message: string, overwrite: boolean) {
  // read once: the text could still change while the commit is under way
  const text = doc.text;
  const issues = problems(doc);
  if (issues.length) throw new Error(issues.join('；'));
  const { path, write, remove } = changeList(doc);
  if (!write.length && !remove.length) throw new Error('没有要提交的修改');

  // Each file this commit touches must still be what the studio loaded (images: absent if they are new).
  // A new document also needs a name nobody uses yet, as a folder or as a single file.
  const dir = dirOf(path);
  const added = doc.assets.filter((x) => x.state === 'added');
  const expected = new Map<string, string | null>([[path, doc.baseOid]]);
  for (const a of doc.assets) if (a.state === 'added' || (a.state === 'deleted' && a.oid)) expected.set(`${dir}/${a.name}`, a.oid ?? null);
  const kindDir = KINDS[doc.kind].dir;
  const taken = doc.path ? [] : [`${kindDir}/${doc.slug}`, `${kindDir}/${doc.slug}.md`, `${kindDir}/${doc.slug}.mdx`];
  const checked = [...expected.keys(), ...taken];
  const { head, oids } = await snapshot(checked);
  const now = new Map(checked.map((p, i) => [p, oids[i]]));
  const clash = taken.find((p) => now.get(p) !== null);
  if (clash) throw new Conflict(`仓库里已经有 ${clash} 了，换一个${doc.kind === 'pages' ? '页面名' : '文件夹名'}`);
  if (!overwrite) {
    const one = KINDS[doc.kind].one;
    if (doc.path && now.get(path) !== doc.baseOid) {
      throw new Conflict(now.get(path) ? `${one}在你打开之后，仓库里又被改过（可能是在别处提交的）` : `${one}在仓库里已经被删掉了`);
    }
    const moved = [...expected].filter(([p, oid]) => p !== path && now.get(p) !== oid).map(([p]) => p.slice(dir.length + 1));
    if (moved.length) throw new Conflict(`这些图片在你打开之后，仓库里又有了变化：${moved.join('、')}`);
  }

  const changes: FileChanges = { additions: [], deletions: remove };
  if (write.includes(path)) changes.additions.push({ path, contents: await base64(text) });
  const assetOids = new Map<string, string>();
  for (const a of added) {
    if (!a.blob) throw new Error(`图片 ${a.name} 的内容丢了，删掉后重新添加`);
    changes.additions.push({ path: `${dir}/${a.name}`, contents: await base64(a.blob) });
    assetOids.set(a.name, await gitOid(a.blob));
  }

  const result = await commit(message, changes, head);
  const oid = await gitOid(text);
  for (const a of doc.assets) if (assetOids.has(a.name)) a.oid = assetOids.get(a.name);
  const { kind, slug, folder } = doc;
  const assets = doc.assets.filter((a) => a.state !== 'deleted' && a.oid).map((a) => ({ name: a.name, path: `${dir}/${a.name}`, oid: a.oid!, size: a.size }));
  committed(doc, path, oid, text);

  // keep the list in step without reading the whole folder again
  const entry: RepoDoc = { kind, path, dir: folder ? dir : KINDS[kind].dir, slug, oid, text, assets };
  afterCommit((list) => (list.some((p) => p.path === path) ? list.map((p) => (p.path === path ? entry : p)) : [entry, ...list]));
  return result;
}

/** Deletes a committed document with all files in its folder. */
export async function deleteDoc(post: RepoDoc, baseOid: string | null, message: string) {
  const one = KINDS[post.kind].one;
  const { head, oids } = await snapshot([post.path]);
  if (!oids[0]) throw new Conflict(`仓库里已经没有${one}了`);
  if (baseOid && oids[0] !== baseOid) throw new Conflict(`${one}在你打开之后，仓库里又被改过；先重新载入看看`);
  const result = await commit(message, { additions: [], deletions: [post.path, ...post.assets.map((a) => a.path)] }, head);
  afterCommit((list) => list.filter((p) => p.path !== post.path));
  return result;
}
