// Browser behaviour of the theme. Bundled once; per-page parts re-run on every `astro:page-load`
// (Astro's ClientRouter swaps the page without reloading this module).
import { awayTitle, clickPetals, loadingBar, rollNumbers } from './effects.ts';
import { heroMotion, idleOffscreen } from './hero.ts';
import { coverMorph } from './morph.ts';
import { music } from './music.ts';
import { motionReduced, palette } from './palette.ts';
import { startPetals } from './petals.ts';
import { initProse } from './prose.ts';
import { nextStyles } from './styles.ts';
import { waline } from './waline.ts';
import { daysSince } from '../utils/days.ts';
import { calendar, sideTabs } from './widgets.ts';
import { wallPointer } from './wall.ts';

const root = document.documentElement;
// iOS Safari only applies :active (the press feedback, theme.css) on pages that listen for touches
addEventListener('touchstart', () => {}, { passive: true });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];

/* ---------- clicks: search, drawer, copy buttons (light / dark and the rest live in the palette, palette.ts) ---------- */
document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const copy = t.closest<HTMLElement>('[data-yk-copy]');
  if (copy) return copyText(copy);
  const opener = t.closest<HTMLElement>('[data-yk-open]');
  if (opener?.dataset.ykOpen === 'search') {
    closeDrawer();
    openSearch();
    return;
  }
  if (opener?.dataset.ykOpen === 'drawer') {
    $<HTMLDialogElement>('#yk-drawer')!.showModal();
    return;
  }
  // the drawer is a modal dialog: a click on the dimmed page beside it lands on the dialog itself
  const drawer = $('#yk-drawer');
  if (drawer && (t === drawer || t.closest('#yk-drawer a, [data-yk-close="drawer"]'))) closeDrawer();
});
function closeDrawer() {
  const d = $<HTMLDialogElement>('#yk-drawer');
  if (d?.open) d.close();
}

/* The search box is a Svelte island (Search.svelte, marked data-ready once it listens): a press on the search button
   before then is kept and opens it as soon as it says it is ready. It stays across navigations: once per visit. */
let searchWanted = false;
function openSearch() {
  if ($('.search-dlg[data-ready]')) document.dispatchEvent(new CustomEvent('yoakari:search'));
  else searchWanted = true;
}
document.addEventListener('yoakari:search-ready', () => {
  if (!searchWanted) return;
  searchWanted = false;
  openSearch();
});

/* The button copies the text of the element its data-yk-copy names (the friends page's entry of this site), shows
   a tick for a moment, then goes back. Where the browser refuses (in-app browsers often do), the text is selected
   for the visitor to copy. */
const COPIED_FOR = 1800;
function copyText(button: HTMLElement) {
  const source = document.getElementById(button.dataset.ykCopy!)!;
  const label = button.querySelector('span')!;
  const icon = button.querySelector('use')!;
  const idle = { label: label.textContent!, icon: icon.getAttribute('href')! };
  if (button.dataset.copied !== undefined) return;
  button.dataset.copied = '';
  const back = () => {
    label.textContent = idle.label;
    icon.setAttribute('href', idle.icon);
    delete button.dataset.copied;
  };
  navigator.clipboard.writeText(source.textContent!).then(
    () => {
      label.textContent = '已复制';
      icon.setAttribute('href', '#i-check');
      setTimeout(back, COPIED_FOR);
    },
    () => {
      getSelection()!.selectAllChildren(source);
      label.textContent = '已选中，请手动复制';
      setTimeout(back, COPIED_FOR * 2);
    },
  );
}

/* ---------- the navbar's menus: a link with children opens on hover, or with its chevron button ---------- */
function setMenu(menu: Element, open: boolean) {
  menu.classList.toggle('open', open);
  menu.querySelector('.nav-chev')!.setAttribute('aria-expanded', String(open));
}
const closeMenus = (except?: Element) => {
  for (const m of document.querySelectorAll('.nav-menu.open')) if (m !== except) setMenu(m, false);
};
document.addEventListener('click', (e) => {
  const chev = (e.target as Element).closest('.nav-chev');
  const menu = chev?.closest('.nav-menu');
  closeMenus(menu ?? (e.target as Element).closest('.nav-menu') ?? undefined);
  if (menu) setMenu(menu, !menu.classList.contains('open'));
});
document.addEventListener('keydown', (e) => {
  const open = document.querySelector('.nav-menu.open');
  if (e.key !== 'Escape' || !open) return;
  setMenu(open, false);
  open.querySelector<HTMLElement>('.nav-chev')!.focus();
});
// tabbing out of an open menu closes it
document.addEventListener('focusout', (e) => {
  const menu = (e.target as Element).closest?.('.nav-menu.open');
  if (menu && !menu.contains(e.relatedTarget as Node | null)) setMenu(menu, false);
});

/* ---------- scroll: navbar, reading progress, back to top ---------- */
// Near the top the navbar is the see-through bar over the hero. Scrolling down hides it as it is;
// scrolling up brings it back as the glass capsule (.scrolled is added in that same step), so the way
// down never shows a capsule first. A page opened part-way down starts with the capsule.
const NAV_TOP = 80;
const scrollTimeline = CSS.supports('animation-timeline: scroll()');
let ticking = false;
let lastY = scrollY;
function onScroll() {
  ticking = false;
  const nav = $('#yk-nav');
  if (!nav) return;
  const y = scrollY;
  const dy = y - lastY;
  // while the palette, the account menu or a dropdown is open the navbar stays as it is: they hang from it (and
  // a page that moves under them, e.g. a bigger text size picked in the palette, isn't the visitor scrolling away)
  if (nav.querySelector('[popover]:popover-open, .nav-menu.open')) {
    lastY = y;
  } else if (y < NAV_TOP) {
    nav.classList.remove('hide', 'scrolled');
    lastY = y;
  } else if (Math.abs(dy) > 8) {
    nav.classList.toggle('hide', dy > 0);
    if (dy < 0) nav.classList.add('scrolled');
    lastY = y;
  }
  const bar = $('#yk-progress')!;
  bar.classList.toggle('show', y > 40);
  $('#yk-top')?.classList.toggle('show', y > 600);
  // with scroll timelines the reading progress and the hero's fade follow the scroll in CSS (theme.css)
  if (!scrollTimeline) {
    const max = root.scrollHeight - innerHeight;
    bar.style.setProperty('--p', String(max > 0 ? Math.min(1, y / max) : 0));
    $('#yk-hero')?.style.setProperty('--out', Math.min(1, y / (innerHeight * 0.5)).toFixed(3));
  }
  placeSide(y - sideY);
  sideY = y;
}
addEventListener('scroll', () => {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(onScroll);
  }
}, { passive: true });
addEventListener('resize', () => placeSide(0), { passive: true });
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest('#yk-top')) scrollTo({ top: 0, behavior: motionReduced() ? 'auto' : 'smooth' });
});
// Tabbing into a hidden navbar shows it (CSS: .hide:not(:focus-within)); away from the hero it has to be the capsule.
document.addEventListener('focusin', (e) => {
  const nav = $('#yk-nav');
  if (nav?.contains(e.target as Node) && scrollY >= NAV_TOP) nav.classList.add('scrolled');
});

/* ---------- sidebar ---------- */
// Pinned under the navbar, a sidebar taller than the window would only show its end (the notice) at the
// bottom of the page. Its sticky `top` follows the scroll instead, between "top under the navbar" and "end
// above the window's bottom": it scrolls with the page until the end it is heading for is in view, then
// stays (as X's sidebar does). One that fits keeps the plain pin.
const SIDE_TOP = 84;
const SIDE_BOTTOM = 24;
let sideTop = SIDE_TOP;
let sideH = 0;
let sideY = scrollY;
function placeSide(dy: number) {
  const side = $('.side-inner');
  if (!side) return;
  const min = Math.min(SIDE_TOP, innerHeight - sideH - SIDE_BOTTOM);
  const top = Math.max(min, Math.min(SIDE_TOP, sideTop - dy));
  if (top === sideTop) return;
  sideTop = top;
  side.style.top = `${top}px`;
}
function sidebar() {
  const side = $('.side-inner');
  if (!side) return () => {};
  sideTop = SIDE_TOP;
  const ro = new ResizeObserver(() => {
    sideH = side.offsetHeight;
    placeSide(0);
  });
  ro.observe(side);
  return () => ro.disconnect();
}

/* ---------- per page ---------- */
let cleanups: Array<() => void> = [];
document.addEventListener('astro:before-swap', () => {
  for (const c of cleanups) c();
  cleanups = [];
});
document.addEventListener('astro:page-load', () => {
  lastY = sideY = scrollY;
  $('#yk-nav')?.classList.toggle('scrolled', scrollY >= NAV_TOP);
  cleanups.push(sidebar(), toc(), uptime(), outdated(), mermaid(), initProse(), palette(), rollNumbers(), heroMotion(), idleOffscreen(), calendar(), sideTabs(), lost(), waline());
  const wall = $('.pj-wall');
  if (wall) cleanups.push(wallPointer(wall));
  onScroll();
  closeDrawer();
});

/* table of contents: a flower slides along the rail to the section being read; h3 grows a little branch */
function toc() {
  const tocs = $$('[data-yk-toc]');
  const heads = $$('.prose h2[id], .prose h3[id]').filter((h) => tocs[0]?.querySelector(`[data-target="${CSS.escape(h.id)}"]`));
  if (!tocs.length || !heads.length) return () => {};
  let active = heads[0].id;
  const place = (t: HTMLElement) => {
    const links = [...t.querySelectorAll<HTMLAnchorElement>('a')];
    const a = links.find((x) => x.dataset.target === active);
    if (!a) return;
    const y = a.offsetTop + a.offsetHeight / 2 - 8;
    const lv3 = a.classList.contains('lv3');
    t.style.setProperty('--my', `${y}px`);
    t.style.setProperty('--mx', lv3 ? '15px' : '0px');
    t.style.setProperty('--bw', lv3 ? '14px' : '0px');
    t.style.setProperty('--mr', `${links.indexOf(a) * 72}deg`);
    t.style.setProperty('--fill', `${y + 8}px`);
    // a list taller than its card scrolls by itself: keep the section being read in its middle
    if (t.scrollHeight > t.clientHeight) {
      const top = Math.max(0, a.offsetTop - (t.clientHeight - a.offsetHeight) / 2);
      if (Math.abs(top - t.scrollTop) > 4) t.scrollTo({ top, behavior: motionReduced() ? 'auto' : 'smooth' });
    }
  };
  const setActive = (id: string) => {
    active = id;
    for (const a of $$<HTMLAnchorElement>('[data-yk-toc] a')) a.classList.toggle('active', a.dataset.target === id);
    tocs.forEach(place);
  };
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) setActive(en.target.id);
  }, { rootMargin: '-80px 0px -70% 0px' });
  heads.forEach((h) => io.observe(h));
  setActive(active);
  const details = $('.toc-mobile');
  const onToggle = () => tocs.forEach(place);
  details?.addEventListener('toggle', onToggle);
  const onClick = (e: Event) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('[data-yk-toc] a');
    if (!a) return;
    e.preventDefault();
    document.getElementById(a.dataset.target!)?.scrollIntoView({ behavior: motionReduced() ? 'auto' : 'smooth' });
    history.replaceState(history.state, '', `#${a.dataset.target}`);
    const d = a.closest('details');
    if (d) d.open = false;
  };
  document.addEventListener('click', onClick);
  return () => {
    io.disconnect();
    details?.removeEventListener('toggle', onToggle);
    document.removeEventListener('click', onClick);
  };
}

/* "running for N days" in the footer and the stats card (which then rolls up, see effects.ts): the build wrote the
   count of its own day, this brings it to the visitor's */
function uptime() {
  const days = (since: string) => String(daysSince(since));
  for (const el of $$('[data-yk-since]')) el.textContent = days(el.dataset.ykSince!);
  for (const el of $$('[data-yk-since-roll]')) el.textContent = el.dataset.roll = days(el.dataset.ykSinceRoll!);
  return () => {};
}

/* 404: where the visitor tried to go, and "随便看看" picks a random post */
function lost() {
  const here = $('[data-yk-here]');
  if (here) here.textContent = decodeURI(location.pathname);
  const random = $<HTMLAnchorElement>('[data-yk-random]');
  if (random) {
    const urls = JSON.parse(random.dataset.ykRandom!) as string[];
    random.href = urls[Math.floor(Math.random() * urls.length)];
  }
  return () => {};
}

/* "may be out of date": a timely post older than `outdatedAfter` days, counted on the visitor's date */
function outdated() {
  const note = $('[data-yk-outdated]');
  if (note) {
    const days = Math.floor((Date.now() - new Date(note.dataset.ykOutdated!).getTime()) / 864e5);
    note.querySelector('b')!.textContent = String(days);
    note.hidden = days < Number(note.dataset.days);
  }
  return () => {};
}

/* Mermaid diagrams: the library is only downloaded on pages that have one. Until a diagram is drawn its box says
   so (prose.css); one that fails shows its source and the error instead of staying blank. */
function mermaid() {
  const blocks = $$('pre.mermaid');
  if (!blocks.length) return () => {};
  const sources = blocks.map((b) => b.dataset.src ?? b.textContent ?? '');
  blocks.forEach((b, i) => (b.dataset.src = sources[i]));
  const render = async () => {
    const { default: m } = await import('mermaid');
    m.initialize({ startOnLoad: false, theme: root.dataset.dark === '1' ? 'dark' : 'neutral', fontFamily: 'inherit' });
    for (const [i, b] of blocks.entries()) {
      b.removeAttribute('data-processed');
      b.removeAttribute('data-error');
      b.textContent = sources[i];
    }
    try {
      await m.run({ nodes: blocks });
    } catch (err) {
      for (const [i, b] of blocks.entries()) {
        if (b.querySelector('svg')) continue;
        b.textContent = sources[i];
        b.dataset.error = err instanceof Error ? err.message : String(err);
      }
      throw err;
    } finally {
      for (const b of blocks) b.dataset.done = '';
    }
  };
  render();
  document.addEventListener('yoakari:theme', render);
  return () => document.removeEventListener('yoakari:theme', render);
}

startPetals();
nextStyles();
coverMorph();
music();
clickPetals();
awayTitle();
loadingBar();
