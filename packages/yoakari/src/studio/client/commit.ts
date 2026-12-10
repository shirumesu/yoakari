// Committing what the studio changed: every document (posts, moments, pages) and the site settings that differ
// from the repository go into one commit. Each part is checked first against what the repository has now.
import { committed, type Doc, dirtyDocs, docs } from './docs.svelte.ts';
import { configPath, repoPath } from './env.ts';
import { join, split, tryRead, write } from './frontmatter.ts';
import { base64, commit, type FileChanges, gitOid, type RepoDoc, snapshot } from './github.ts';
import { docUrl, KINDS, reservedPages, targetPath, titleOf, validPageName, validSlug } from './kinds.ts';
import { isExternal } from './names.ts';
import { settings, settingsDirty, settingsPlan, settingsText, usedUploads } from './settings.svelte.ts';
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

/** Posts and moments can be drafts; pages cannot. */
export const draftOf = (doc: Doc): boolean | null => (doc.kind === 'pages' ? null : tryRead(split(doc.text).fm).fields?.draft === true);

/** The document's text with `draft: true` taken out, as it is committed when published right from the commit dialog. */
export function undraft(text: string) {
  const { fm, body } = split(text);
  return join(write(fm, 'draft', false), body);
}

const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/'));

export interface FileChange {
  op: '加' | '改' | '删';
  path: string;
}

/** One part of the next commit, as the commit dialog lists it. */
export interface Change {
  /** The document's key, or SETTINGS. */
  id: string;
  group: string;
  title: string;
  files: FileChange[];
  issues: string[];
  /** true / false for posts and moments, null for pages and the settings */
  draft: boolean | null;
  /** The text in the repository and the text now, for the diff. */
  before: string;
  after: string;
}

export const SETTINGS = 'settings';

function docFiles(doc: Doc, textChanged: boolean): FileChange[] {
  const path = targetPath(doc);
  const dir = dirOf(path);
  return [
    ...(textChanged ? [{ op: doc.path ? '改' : '加', path } as FileChange] : []),
    ...doc.assets.filter((a) => a.state === 'added').map((a): FileChange => ({ op: a.oid ? '改' : '加', path: `${dir}/${a.name}` })),
    ...doc.assets.filter((a) => a.state === 'deleted' && a.oid).map((a): FileChange => ({ op: '删', path: `${dir}/${a.name}` })),
  ];
}

/** Everything the next commit can take: the changed documents, then the settings. */
export function pendingChanges(): Change[] {
  const out: Change[] = dirtyDocs().map((doc) => ({
    id: doc.key,
    group: KINDS[doc.kind].label,
    title: titleOf(doc),
    files: docFiles(doc, doc.text !== doc.baseText),
    issues: problems(doc),
    draft: draftOf(doc),
    before: doc.baseText ?? '',
    after: doc.text,
  }));
  if (configPath && settingsDirty()) {
    out.push({ id: SETTINGS, group: '设置', title: '站点设置', files: settingsFiles(), issues: [], draft: null, before: settings.baseText!, after: settingsText() });
  }
  return out;
}

function settingsFiles(): FileChange[] {
  return [{ op: '改', path: configPath! }, ...usedUploads().map(([p]): FileChange => ({ op: '加', path: repoPath(p) }))];
}

/** How a part of the commit is checked against the repository and written. */
export interface CommitPlan {
  /** Paths to look up in the repository before committing. */
  paths: string[];
  /** Paths that must not exist yet (the name of a new document): never overwritten. */
  taken: string[];
  takenMessage: (path: string) => string;
  /** Why the repository moved on from what the edit started from (overwriting goes ahead anyway), or null. */
  conflict: (now: Map<string, string | null>) => string | null;
  files: (now: Map<string, string | null>) => Promise<FileChanges>;
  /** After the commit went through. */
  done: () => void;
}

export class Conflict extends Error {
  /** Committing anyway would replace what the repository has (a clash of names cannot be overwritten). */
  constructor(message: string, readonly overwritable: boolean) {
    super(message);
  }
}

function docPlan(doc: Doc, publish: boolean): CommitPlan {
  // read once: the text could still change while the commit is under way
  const from = doc.text;
  const text = publish ? undraft(from) : from;
  const name = `「${titleOf(doc)}」`;
  const path = targetPath(doc);
  const dir = dirOf(path);
  const assets = doc.assets.filter((a) => a.state === 'added' || (a.state === 'deleted' && a.oid));
  // each file the commit touches must still be what the studio loaded (images: absent if they are new)
  const expected = new Map<string, string | null>([[path, doc.baseOid], ...assets.map((a): [string, string | null] => [`${dir}/${a.name}`, a.oid ?? null])]);
  const kindDir = KINDS[doc.kind].dir;
  // a new document needs a name nobody uses yet, as a folder or as a single file
  const taken = doc.path ? [] : [`${kindDir}/${doc.slug}`, `${kindDir}/${doc.slug}.md`, `${kindDir}/${doc.slug}.mdx`];
  const added = new Map<string, string>(); // image name → blob id once written
  let oid = '';
  return {
    paths: [...expected.keys()],
    taken,
    takenMessage: (p) => `仓库里已经有 ${p} 了，给${name}换一个${doc.kind === 'pages' ? '页面名' : '文件夹名'}`,
    conflict(now) {
      if (doc.path && now.get(path) !== doc.baseOid) return now.get(path) ? `${name}在你打开之后，仓库里又被改过（可能是在别处提交的）` : `${name}在仓库里已经被删掉了`;
      const moved = [...expected].filter(([p, o]) => p !== path && now.get(p) !== o).map(([p]) => p.slice(dir.length + 1));
      return moved.length ? `${name}的这些图片在你打开之后，仓库里又有了变化：${moved.join('、')}` : null;
    },
    async files() {
      const out: FileChanges = { additions: [], deletions: doc.assets.filter((a) => a.state === 'deleted' && a.oid).map((a) => `${dir}/${a.name}`) };
      if (text !== doc.baseText) out.additions.push({ path, contents: await base64(text) });
      for (const a of doc.assets.filter((x) => x.state === 'added')) {
        if (!a.blob) throw new Error(`${name}的图片 ${a.name} 的内容丢了，删掉后重新添加`);
        out.additions.push({ path: `${dir}/${a.name}`, contents: await base64(a.blob) });
        added.set(a.name, await gitOid(a.blob));
      }
      oid = await gitOid(text);
      return out;
    },
    done() {
      for (const a of doc.assets) if (added.has(a.name)) a.oid = added.get(a.name);
      const { kind, slug, folder } = doc;
      const files = doc.assets.filter((a) => a.state !== 'deleted' && a.oid).map((a) => ({ name: a.name, path: `${dir}/${a.name}`, oid: a.oid!, size: a.size }));
      committed(doc, path, oid, text, from);
      // keep the list in step without reading the whole folder again
      const entry: RepoDoc = { kind, path, dir: folder ? dir : KINDS[kind].dir, slug, oid, text, assets: files };
      afterCommit((list) => (list.some((p) => p.path === path) ? list.map((p) => (p.path === path ? entry : p)) : [entry, ...list]));
    },
  };
}

/**
 * Commits the chosen changes as one commit; `publish` lists drafts to commit as published. Refuses (Conflict)
 * when a file changed in the repository after the studio loaded it, unless `overwrite`, and always when the
 * name of a new document is taken.
 */
export async function commitChanges(ids: Set<string>, publish: Set<string>, message: string, overwrite: boolean) {
  const chosen = pendingChanges().filter((c) => ids.has(c.id));
  if (!chosen.length) throw new Error('没有选中要提交的修改');
  const broken = chosen.filter((c) => c.issues.length);
  if (broken.length) throw new Error(`先改好这些再提交：${broken.map((c) => `「${c.title}」${c.issues[0]}`).join('；')}`);
  const plans = await Promise.all(chosen.map((c) => (c.id === SETTINGS ? settingsPlan() : docPlan(docs.all[c.id], publish.has(c.id)))));

  const paths = [...new Set(plans.flatMap((p) => [...p.paths, ...p.taken]))];
  const { head, oids } = await snapshot(paths);
  const now = new Map(paths.map((p, i) => [p, oids[i]]));
  const clashes = plans.flatMap((p) => p.taken.filter((t) => now.get(t) !== null).map(p.takenMessage));
  if (clashes.length) throw new Conflict(clashes.join('；'), false);
  if (!overwrite) {
    const moved = plans.map((p) => p.conflict(now)).filter((m) => m !== null);
    if (moved.length) throw new Conflict(moved.join('；'), true);
  }

  const changes: FileChanges = { additions: [], deletions: [] };
  for (const p of plans) {
    const f = await p.files(now);
    changes.additions.push(...f.additions);
    changes.deletions.push(...f.deletions);
  }
  if (!changes.additions.length && !changes.deletions.length) throw new Error('仓库里已经是这些内容了，没有要提交的修改');
  const result = await commit(message, changes, head);
  for (const p of plans) p.done();
  return result;
}

/** The pages a commit shows on the site: published documents (a draft is not on the site), else the home page. */
export function linksOf(chosen: Change[], publish: Set<string>) {
  const out: Array<{ label: string; url: string }> = [];
  for (const c of chosen) {
    const doc = docs.all[c.id];
    if (!doc || (c.draft && !publish.has(c.id))) continue;
    const url = docUrl(doc);
    if (url) out.push({ label: c.title, url });
  }
  return out.length ? out : [{ label: '首页', url: '/' }];
}

/** What a commit of these changes says, unless the user writes their own. */
export function defaultMessage(chosen: Change[], publish: Set<string>) {
  const line = (c: Change) => {
    if (c.id === SETTINGS) return '更新站点设置';
    const doc = docs.all[c.id];
    const what = doc.kind === 'posts' ? '' : KINDS[doc.kind].label;
    const draft = c.draft && !publish.has(c.id);
    const verb = doc.path ? (publish.has(c.id) ? '发布' : '更新') : draft ? '新建草稿' : doc.kind === 'pages' ? '新建' : '发布';
    return `${verb}${what}《${c.title}》`;
  };
  if (chosen.length === 1) return `写作室：${line(chosen[0])}`;
  return `写作室：一次提交 ${chosen.length} 项修改\n\n${chosen.map((c) => `- ${line(c)}`).join('\n')}`;
}

/** Deletes a committed document with all files in its folder (a commit of its own). */
export async function deleteDoc(post: RepoDoc, baseOid: string | null, message: string) {
  const one = KINDS[post.kind].one;
  const { head, oids } = await snapshot([post.path]);
  if (!oids[0]) throw new Conflict(`仓库里已经没有${one}了`, false);
  if (baseOid && oids[0] !== baseOid) throw new Conflict(`${one}在你打开之后，仓库里又被改过；先重新载入看看`, false);
  const result = await commit(message, { additions: [], deletions: [post.path, ...post.assets.map((a) => a.path)] }, head);
  afterCommit((list) => list.filter((p) => p.path !== post.path));
  return result;
}
