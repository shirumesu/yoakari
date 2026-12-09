// Waline: comment boxes, page-view and comment counters, likes, the visitor's login in the nav, and the
// recent-comments card. Up front only `@waline/api` (a few fetch calls) loads; the comment box itself
// (Vue, markdown, emoji…) is fetched the first time a page shows one.
import { fetchCommentCount, getArticleCounter, getPageview, getRecentComment, login, updateArticleCounter, updatePageview, type UserInfo } from '@waline/api';
import config from 'virtual:yoakari/config';

const lang = 'zh-CN';
// the emoji sets come from npmmirror: unpkg (Waline's default) is slow to unreachable in mainland China
const EMOJI = ['bilibili', 'qq', 'tw-emoji'].map((set) => `https://registry.npmmirror.com/@waline/emojis/1.2.0/files/${set}` as const);
// where Waline's own comment box keeps the logged-in visitor; the nav reads and writes the same entry
const USER = 'WALINE_USER';
const USER_META = 'WALINE_USER_META';
const LIKES = 'yoakari-likes';

const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
const here = () => decodeURI(location.pathname);

/** A request cut short by leaving the page is expected; anything else marks the counters and surfaces. */
const failed = (els: HTMLElement[]) => (err: unknown) => {
  if (err instanceof DOMException && err.name === 'AbortError') return;
  for (const el of els) {
    el.textContent = '–';
    el.title = '评论服务暂时连不上';
  }
  throw err;
};

type User = Partial<UserInfo>;
const readUser = (): User => JSON.parse(localStorage.getItem(USER) || '{}') as User;
/** Writes the visitor and tells Waline's comment box on this page (it listens for storage events). */
function writeUser(user: User) {
  const oldValue = localStorage.getItem(USER);
  const newValue = JSON.stringify(user);
  localStorage.setItem(USER, newValue);
  window.dispatchEvent(new StorageEvent('storage', { key: USER, oldValue, newValue, storageArea: localStorage }));
}

export function waline() {
  const W = config.waline;
  if (!W) return () => {};
  const serverURL = W.server;
  const abort = new AbortController();
  const { signal } = abort;
  const stops: Array<() => void> = [() => abort.abort()];

  /* counters: this page's views go up by one; any other path shown is only read */
  const views = $$('[data-yk-count="pageview"]');
  if (W.pageview && views.length) {
    const path = here();
    const mine = views.filter((el) => el.dataset.path === path);
    const others = views.filter((el) => el.dataset.path !== path);
    updatePageview({ serverURL, lang, path }).then(([c]) => {
      for (const el of mine) el.textContent = String(c.time ?? 0);
    }, failed(mine));
    if (others.length) {
      getPageview({ serverURL, lang, paths: others.map((el) => el.dataset.path!), signal }).then((list) => {
        others.forEach((el, i) => (el.textContent = String(list[i].time ?? 0)));
      }, failed(others));
    }
  }
  const counts = $$('[data-yk-count="comments"]');
  if (counts.length) {
    fetchCommentCount({ serverURL, lang, paths: counts.map((el) => el.dataset.path!), signal }).then((list) => {
      counts.forEach((el, i) => (el.textContent = String(list[i])));
    }, failed(counts));
  }

  /* likes: one per visitor and path, remembered in this browser (Waline's `reaction0` counter) */
  const likeButtons = $$<HTMLButtonElement>('[data-yk-like]');
  if (likeButtons.length) {
    const liked = new Set(JSON.parse(localStorage.getItem(LIKES) || '[]') as string[]);
    const show = (b: HTMLButtonElement, n: number) => {
      b.querySelector('b')!.textContent = n ? String(n) : '';
      b.setAttribute('aria-pressed', String(liked.has(b.dataset.ykLike!)));
    };
    const paths = [...new Set(likeButtons.map((b) => b.dataset.ykLike!))];
    getArticleCounter({ serverURL, lang, paths, type: ['reaction0'], signal }).then((list) => {
      for (const b of likeButtons) show(b, list[paths.indexOf(b.dataset.ykLike!)].reaction0 ?? 0);
    }, failed(likeButtons.map((b) => b.querySelector('b')!)));
    const onLike = (e: Event) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-yk-like]');
      if (!b || b.disabled) return;
      const path = b.dataset.ykLike!;
      const undo = liked.has(path);
      b.disabled = true;
      updateArticleCounter({ serverURL, lang, path, type: 'reaction0', action: undo ? 'desc' : 'inc' }).then(([c]) => {
        if (undo) liked.delete(path);
        else liked.add(path);
        localStorage.setItem(LIKES, JSON.stringify([...liked]));
        show(b, c.reaction0 ?? 0);
        if (!undo) b.classList.add('pop');
      }, failed([b.querySelector('b')!])).finally(() => (b.disabled = false));
    };
    document.addEventListener('click', onLike);
    stops.push(() => document.removeEventListener('click', onLike));
  }

  /* comment boxes: mounted now, or (moments) when their thread is first opened */
  const mounted: Array<Promise<{ destroy: () => void }>> = [];
  // `init` gives null only when it finds no element to mount on, which can't happen here
  const mount = (el: HTMLElement) => {
    el.dataset.mounted = '';
    mounted.push(Promise.all([import('@waline/client'), import('@waline/client/waline.css')]).then(([{ init }]) =>
      init({
        el,
        serverURL,
        path: el.dataset.ykWaline!,
        lang,
        login: W.login,
        emoji: EMOJI,
        // no GIF search (a third-party service) and no pasted images (they'd be stored inline in the database)
        search: false,
        imageUploader: false,
        requiredMeta: ['nick'],
        pageSize: 10,
        locale: el.dataset.placeholder ? { placeholder: el.dataset.placeholder } : undefined,
      })!));
  };
  for (const el of $$('[data-yk-waline]')) if (!el.closest('[hidden]')) mount(el);
  stops.push(() => mounted.forEach((m) => m.then((w) => w.destroy())));

  const onThread = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-yk-thread]');
    if (!b) return;
    const box = document.querySelector<HTMLElement>(`[data-yk-thread-box="${CSS.escape(b.dataset.ykThread!)}"]`)!;
    box.hidden = !box.hidden;
    b.setAttribute('aria-expanded', String(!box.hidden));
    const el = box.querySelector<HTMLElement>('[data-yk-waline]')!;
    if (!box.hidden && el.dataset.mounted === undefined) mount(el);
  };
  document.addEventListener('click', onThread);
  stops.push(() => document.removeEventListener('click', onThread));

  /* the moments page's two tabs */
  const tabs = $$<HTMLButtonElement>('[data-yk-tab]');
  const select = (t: HTMLButtonElement) => {
    for (const other of tabs) {
      const on = other === t;
      other.setAttribute('aria-selected', String(on));
      const panel = document.getElementById(other.getAttribute('aria-controls')!)!;
      panel.hidden = !on;
      for (const el of $$('[data-yk-waline]', panel)) if (on && el.dataset.mounted === undefined && !el.closest('[hidden]')) mount(el);
    }
  };
  const onTab = (e: Event) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[data-yk-tab]');
    if (t) select(t);
  };
  if (tabs.length) {
    document.addEventListener('click', onTab);
    stops.push(() => document.removeEventListener('click', onTab));
    // a link to a tab's panel (#yk-m-all, from the friends page) opens that tab; the browser can't scroll to it while hidden
    const linked = tabs.find((t) => `#${t.getAttribute('aria-controls')}` === location.hash);
    if (linked) {
      select(linked);
      linked.scrollIntoView({ block: 'start' });
    }
  }

  stops.push(recentComments(serverURL, signal), account(serverURL));
  return () => stops.forEach((s) => s());
}

/* the sidebar card with the latest comments, site-wide */
function recentComments(serverURL: string, signal: AbortSignal) {
  const lists = $$('[data-yk-recent-comments]');
  if (!lists.length) return () => {};
  getRecentComment({ serverURL, lang, count: 5, signal }).then((comments) => {
    const items = comments.map((c) => {
      const li = document.createElement('li');
      const img = Object.assign(document.createElement('img'), { src: c.avatar, alt: '', loading: 'lazy', width: 28, height: 28 });
      const who = Object.assign(document.createElement('span'), { className: 'who', textContent: c.nick });
      // the comment comes as HTML: only its text is shown
      const text = new DOMParser().parseFromString(c.comment, 'text/html').body.textContent!.trim();
      const a = Object.assign(document.createElement('a'), { href: c.url.includes('#') ? c.url : `${c.url}#${c.objectId}`, textContent: text });
      li.append(img, who, a);
      return li;
    });
    if (!items.length) items.push(Object.assign(document.createElement('li'), { className: 'muted', textContent: '还没有评论' }));
    for (const ol of lists) ol.replaceChildren(...items.map((li) => li.cloneNode(true)));
  }, failed(lists));
  return () => {};
}

/* the nav's account button: Waline's login window, then the visitor's avatar and a small menu */
function account(serverURL: string) {
  const btn = document.querySelector<HTMLButtonElement>('[data-yk-user]');
  if (!btn) return () => {};
  const menu = document.getElementById('yk-user-menu')!;
  const draw = () => {
    const user = readUser();
    const on = !!user.token;
    btn.title = on ? user.display_name! : '登录';
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('signed', on);
    const old = btn.querySelector('img');
    if (on && user.avatar) {
      if (old?.src !== user.avatar) {
        old?.remove();
        btn.append(Object.assign(document.createElement('img'), { src: user.avatar, alt: '' }));
      }
    } else old?.remove();
    menu.querySelector('[data-yk-user-name]')!.textContent = user.display_name ?? '';
    menu.querySelector<HTMLElement>('[data-yk-admin]')!.hidden = user.type !== 'administrator';
    if (!on) close();
  };
  const close = () => {
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };
  const onClick = (e: Event) => {
    const t = e.target as Element;
    if (t.closest('[data-yk-user]')) {
      if (readUser().token) {
        menu.hidden = !menu.hidden;
        btn.setAttribute('aria-expanded', String(!menu.hidden));
        return;
      }
      login({ serverURL, lang }).then((user) => {
        writeUser(user);
        localStorage.setItem(USER_META, JSON.stringify({ nick: user.display_name, mail: user.email, link: user.url }));
        draw();
      });
      return;
    }
    if (t.closest('[data-yk-logout]')) {
      writeUser({});
      draw();
      return;
    }
    if (!menu.hidden && !t.closest('#yk-user-menu')) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !menu.hidden) {
      close();
      btn.focus();
    }
  };
  // logging in or out inside a comment box (this tab or another) shows up here too
  const onStorage = (e: StorageEvent) => {
    if (e.key === USER || e.key === null) draw();
  };
  draw();
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('storage', onStorage);
  return () => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('storage', onStorage);
  };
}
