// Page-wide UI state: messages, open panels, the documents in the repository.
import { isSignInLost } from './account.svelte.ts';
import { listDocs, type RepoDoc } from './github.ts';
import { type Kind, shownKinds } from './kinds.ts';

export interface Toast {
  id: number;
  kind: 'info' | 'error';
  text: string;
}

type View = 'edit' | 'split' | 'preview';
const LAYOUT = 'yoakari-studio-layout';
/** How the writing area was laid out last time (kept per browser). */
const layout = JSON.parse(localStorage.getItem(LAYOUT) ?? '{}') as { view?: View; sidebar?: boolean; props?: boolean };

export const ui = $state({
  tab: (location.hash === '#settings' ? 'settings' : 'write') as 'write' | 'settings',
  /** which documents the list shows */
  kind: 'posts' as Kind,
  /** what the writing area shows */
  view: layout.view ?? ('split' as View),
  /** the document list (on narrow screens it is a drawer: `drawer`) */
  sidebar: layout.sidebar ?? true,
  drawer: false,
  /** the panel on the right, and which of its tabs is open (on a phone it covers the text: not opened by itself) */
  props: (layout.props ?? false) && !matchMedia('(max-width: 760px)').matches,
  panel: 'props' as 'props' | 'outline',
  /** focus mode: only the text, the other paragraphs faded */
  focus: false,
  /** the commit dialog */
  commit: false,
  /** the dialog for a new post or page (moments start without one) */
  newDoc: false,
  /** a .md file picked with 导入, handed to the new-document dialog */
  importing: null as File | null,
  shortcuts: false,
  /** the editor moves its cursor to this line (the outline asks; `seq` makes the same line count again) */
  goto: null as { line: number; seq: number } | null,
  toasts: [] as Toast[],
});

$effect.root(() => {
  $effect(() => {
    localStorage.setItem(LAYOUT, JSON.stringify({ view: ui.view, sidebar: ui.sidebar, props: ui.props }));
  });
});

/** Puts a block of Markdown at the cursor of the open editor (Editor.svelte sets it while it is open). */
export const openEditor: { insertBlock: ((md: string) => void) | null } = { insertBlock: null };

let jumps = 0;
export const gotoLine = (line: number) => (ui.goto = { line, seq: ++jumps });

let seq = 0;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = ++seq;
  ui.toasts.push({ id, kind, text });
  if (kind === 'info') setTimeout(() => dismiss(id), 3200);
}
export const dismiss = (id: number) => {
  ui.toasts = ui.toasts.filter((t) => t.id !== id);
};

/** What a failure says to the user (a lost sign-in also says that nothing was lost). */
function errorText(err: unknown, what?: string) {
  if (isSignInLost(err)) return `${(err as Error).message}。没提交的内容都还在本地。`;
  return `${what ? `${what}：` : ''}${err instanceof Error ? err.message : String(err)}`;
}

/** A failed action with no place of its own on screen (a background save, a drop): a message in the corner that
 *  stays until closed, and the error logged with its stack. */
export function fail(err: unknown, what?: string) {
  console.error(`yoakari studio: ${what ?? 'error'}`, err);
  toast(errorText(err, what), 'error');
}

/** A failed action of one control (提交, 下载, 删除…): logged, and its text returned for the control to show beside
 *  itself, where the user is looking. */
export function failHere(err: unknown, what: string): string {
  console.error(`yoakari studio: ${what}`, err);
  return errorText(err, what);
}

export const repo = $state({
  docs: [] as RepoDoc[],
  status: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
  error: '',
});

let reading: Promise<void> | undefined;
let commits = 0;

/** Reads the documents of every kind from the repository (one read at a time; callers report the error). */
export function loadRepo(): Promise<void> {
  reading ??= readRepo().finally(() => {
    reading = undefined;
  });
  return reading;
}

async function readRepo() {
  repo.status = 'loading';
  try {
    for (;;) {
      const before = commits;
      const lists = await Promise.all(shownKinds.map(listDocs));
      if (before === commits) {
        repo.docs = lists.flat();
        break;
      }
      // this tab committed while the list was on its way, so the list may predate the commit: read again
    }
    repo.status = 'ready';
    repo.error = '';
  } catch (err) {
    repo.status = 'error';
    repo.error = (err as Error).message;
    throw err;
  }
}

/** A commit from this tab changed the documents: update the list in place (and make a list read under way read again). */
export function afterCommit(update: (docs: RepoDoc[]) => RepoDoc[]) {
  commits++;
  repo.docs = update(repo.docs);
}

export const repoDoc = (path: string | null) => (path ? repo.docs.find((p) => p.path === path) : undefined);
