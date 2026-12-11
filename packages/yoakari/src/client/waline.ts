// Waline: comment boxes, page-view and comment counters, likes, the visitor's login in the nav, and the
// recent-comments card. Up front only `@waline/api` (a few fetch calls) loads; the comment box itself
// (Vue, markdown, emoji…) and its stylesheet are fetched once a box comes near the window.
import { fetchCommentCount, getArticleCounter, getPageview, getRecentComment, login, updateArticleCounter, updatePageview, type UserInfo } from '@waline/api';
import walineCssUrl from '@waline/client/waline.css?url';
import config from 'virtual:yoakari/config';
import { anchorUnder } from './popover.ts';
import { tabFromKey } from './tabs.ts';

const lang = 'zh-CN';
// the emoji sets come from npmmirror: unpkg (Waline's default) is slow to unreachable in mainland China
const EMOJI = ['bilibili', 'qq', 'tw-emoji'].map((set) => `https://registry.npmmirror.com/@waline/emojis/1.2.0/files/${set}` as const);
// where Waline's own comment box keeps the logged-in visitor; the nav reads and writes the same entry
const USER = 'WALINE_USER';
const USER_META = 'WALINE_USER_META';
const LIKES = 'yoakari-likes';
/** How far below the window a comment box starts loading. */
const NEAR = '600px';
/** How long a link to one comment (#its-id) waits for the comments to arrive. */
const ANCHOR_WAIT = 15_000;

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

/** Waline's stylesheet, linked into this page (a navigation drops it from <head> with the rest of the old page's). */
function walineStyles(): Promise<void> {
  const linked = document.querySelector<HTMLLinkElement>('link[data-yk-waline-css]');
  if (linked?.sheet) return Promise.resolve();
  const link = linked ?? Object.assign(document.createElement('link'), { rel: 'stylesheet', href: walineCssUrl });
  link.dataset.ykWalineCss = '';
  return new Promise((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => {
      link.remove(); // the next comment box adds it again instead of waiting on a link that has already failed
      reject(new Error(`yoakari: could not load Waline's stylesheet ${walineCssUrl}`));
    }, { once: true });
    if (!linked) document.head.append(link);
  });
}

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

  /* counters: this page's views go up by one; any other path shown is only read. A page shown in a frame (the
     studio's preview of it, PagePreview.svelte) only reads its own too: the author looking at it is not a visit */
  const views = $$('[data-yk-count="pageview"]');
  if (W.pageview && views.length) {
    const path = window.top === window.self ? here() : null;
    const mine = views.filter((el) => el.dataset.path === path);
    const others = views.filter((el) => el.dataset.path !== path);
    if (path) {
      updatePageview({ serverURL, lang, path }).then(([c]) => {
        for (const el of mine) el.textContent = String(c.time ?? 0);
      }, failed(mine));
    }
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
        if (undo) return;
        // the heart pops on every like, not only the first one
        b.classList.remove('pop');
        void b.offsetWidth;
        b.classList.add('pop');
      }, failed([b.querySelector('b')!])).finally(() => (b.disabled = false));
    };
    document.addEventListener('click', onLike);
    stops.push(() => document.removeEventListener('click', onLike));
  }

  /* comment boxes: mounted once they come near the window, or (moments) when their thread is opened */
  const mounted: Array<Promise<{ destroy: () => void }>> = [];
  const near = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) mount(en.target as HTMLElement);
  }, { rootMargin: `0px 0px ${NEAR} 0px` });
  // `init` gives null only when it finds no element to mount on, which can't happen here
  const mount = (el: HTMLElement) => {
    if (el.dataset.mounted !== undefined) return;
    el.dataset.mounted = '';
    near.unobserve(el);
    mounted.push(Promise.all([import('@waline/client'), walineStyles()]).then(([{ init }]) =>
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
  const watch = (root: ParentNode) => {
    for (const el of $$('[data-yk-waline]', root)) if (!el.closest('[hidden]') && el.dataset.mounted === undefined) near.observe(el);
  };
  stops.push(() => near.disconnect(), () => mounted.forEach((m) => m.then((w) => w.destroy())));

  const openThread = (b: HTMLButtonElement, open: boolean) => {
    const box = document.querySelector<HTMLElement>(`[data-yk-thread-box="${CSS.escape(b.dataset.ykThread!)}"]`)!;
    box.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    if (open) mount(box.querySelector<HTMLElement>('[data-yk-waline]')!);
  };
  const onThread = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-yk-thread]');
    if (b) openThread(b, b.getAttribute('aria-expanded') !== 'true');
  };
  document.addEventListener('click', onThread);
  stops.push(() => document.removeEventListener('click', onThread));

  /* the moments page's two tabs (arrow keys move between them, as in any tab list) */
  const tabs = $$<HTMLButtonElement>('[data-yk-tab]');
  const select = (t: HTMLButtonElement) => {
    for (const other of tabs) {
      const on = other === t;
      other.setAttribute('aria-selected', String(on));
      other.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(other.getAttribute('aria-controls')!)!;
      panel.hidden = !on;
      if (on) watch(panel);
    }
  };
  const onTab = (e: Event) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[data-yk-tab]');
    if (t) select(t);
  };
  const onTabKey = (e: KeyboardEvent) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[data-yk-tab]');
    const next = t && (tabFromKey(e, tabs, t) as HTMLButtonElement | undefined);
    if (!next) return;
    select(next);
    next.focus();
  };

  /* where the address points: a tab's panel (#yk-m-all, from the friends page), a moment (#m-…, from the latest
     comments: its thread opens), or one comment (#its-id), which only exists once its box has loaded */
  const wanted = hashTarget();
  const target = wanted ? document.getElementById(wanted) : null;
  const linkedTab = tabs.find((t) => t.getAttribute('aria-controls') === wanted);
  if (tabs.length) {
    document.addEventListener('click', onTab);
    document.addEventListener('keydown', onTabKey);
    stops.push(() => document.removeEventListener('click', onTab), () => document.removeEventListener('keydown', onTabKey));
    // a comment the page doesn't have yet can only be on the wall: moments' own comments link to the moment
    const wall = tabs.find((t) => t.dataset.ykTab === 'all');
    const open = linkedTab ?? (wanted && !target ? wall : undefined);
    if (open) {
      select(open);
      if (open === linkedTab) open.scrollIntoView({ block: 'start' });
    }
  }
  const thread = target?.querySelector<HTMLButtonElement>('[data-yk-thread]');
  if (thread) openThread(thread, true);
  if (wanted && !target) {
    for (const el of $$('[data-yk-waline]')) if (!el.closest('[hidden]')) mount(el);
    stops.push(scrollWhenThere(wanted));
  }
  watch(document);

  stops.push(recentComments(serverURL, signal), account(serverURL));
  return () => stops.forEach((s) => s());
}

/** The address's #fragment as text (ids with Chinese in them come percent-encoded); one that isn't valid
 *  percent-encoding (`#100%`) is taken as written. */
function hashTarget() {
  const raw = location.hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch (err) {
    if (err instanceof URIError) return raw;
    throw err;
  }
}

/** Scrolls to the element with this id once it appears (a comment, drawn after its box has fetched it). */
function scrollWhenThere(id: string) {
  const mo = new MutationObserver(() => {
    const el = document.getElementById(id);
    if (!el) return;
    stop();
    el.scrollIntoView({ block: 'center' });
  });
  const timer = window.setTimeout(() => stop(), ANCHOR_WAIT);
  const stop = () => {
    mo.disconnect();
    clearTimeout(timer);
  };
  mo.observe(document.body, { childList: true, subtree: true });
  return stop;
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
    for (const ol of lists) {
      ol.replaceChildren(...items.map((li) => li.cloneNode(true)));
      ol.removeAttribute('aria-busy');
      ol.removeAttribute('aria-label');
    }
  }, (err: unknown) => {
    for (const ol of lists) ol.removeAttribute('aria-busy');
    return failed(lists)(err);
  });
  return () => {};
}

/* the nav's account button: Waline's login window, then the visitor's avatar and a small menu (a popover the
   button toggles; a click elsewhere or Esc closes it) */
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
    if (!on && menu.matches(':popover-open')) menu.hidePopover();
  };
  const onButton = (e: Event) => {
    if (readUser().token) return; // the button's popovertarget opens or closes the menu
    e.preventDefault();
    login({ serverURL, lang }).then((user) => {
      writeUser(user);
      localStorage.setItem(USER_META, JSON.stringify({ nick: user.display_name, mail: user.email, link: user.url }));
      draw();
    });
  };
  const onMenu = (e: Event) => {
    if (!(e.target as Element).closest('[data-yk-logout]')) return;
    writeUser({});
    draw();
  };
  // logging in or out inside a comment box (this tab or another) shows up here too
  const onStorage = (e: StorageEvent) => {
    if (e.key === USER || e.key === null) draw();
  };
  draw();
  const unanchor = anchorUnder(menu, btn);
  btn.addEventListener('click', onButton);
  menu.addEventListener('click', onMenu);
  window.addEventListener('storage', onStorage);
  return () => {
    unanchor();
    window.removeEventListener('storage', onStorage);
  };
}
