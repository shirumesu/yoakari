// Page-wide UI state: messages, open panels, the documents in the repository.
import { isSignInLost } from './account.svelte.ts';
import { listDocs, type RepoDoc } from './github.ts';
import { type Kind, shownKinds } from './kinds.ts';

export interface Toast {
  id: number;
  kind: 'info' | 'error';
  text: string;
}

export const ui = $state({
  tab: (location.hash === '#settings' ? 'settings' : 'write') as 'write' | 'settings',
  /** which documents the list shows */
  kind: 'posts' as Kind,
  /** what the writing area shows */
  view: 'split' as 'edit' | 'split' | 'preview',
  props: false,
  publish: false,
  /** the dialog for a new post or page (moments start without one) */
  newDoc: false,
  /** a .md file picked with 导入, handed to the new-document dialog */
  importing: null as File | null,
  toasts: [] as Toast[],
});

let seq = 0;
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const id = ++seq;
  ui.toasts.push({ id, kind, text });
  if (kind === 'info') setTimeout(() => dismiss(id), 3200);
}
export const dismiss = (id: number) => {
  ui.toasts = ui.toasts.filter((t) => t.id !== id);
};

/** Every failed action ends here: shown to the user (errors stay until closed) and logged with its stack. */
export function fail(err: unknown, what?: string) {
  console.error(`yoakari studio: ${what ?? 'error'}`, err);
  if (isSignInLost(err)) {
    toast(`${(err as Error).message}。没提交的内容都还在本地。`, 'error');
    return;
  }
  toast(`${what ? `${what}：` : ''}${err instanceof Error ? err.message : String(err)}`, 'error');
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
