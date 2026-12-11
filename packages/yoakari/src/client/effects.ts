// Small effects of the theme: petals bursting from a click, the page title while the visitor is away,
// the loading bar of client-side navigation, and numbers that roll up when they come into view.
import config from 'virtual:yoakari/config';
import { effectOn, motionReduced } from './palette.ts';

/* ---------- a few petals burst from where the visitor clicks ---------- */
export function clickPetals() {
  if (!config.clickPetals) return;
  const layer = document.createElement('div');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  // the layer belongs to <body>, which the ClientRouter swaps: put it back after each navigation
  document.addEventListener('astro:after-swap', () => document.body.append(layer));
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || motionReduced() || !effectOn('clickPetals')) return;
    if ((e.target as Element).closest('input, textarea, select, [contenteditable], .palette-panel, video, iframe')) return;
    const n = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const angle = (-90 + (i - (n - 1) / 2) * (150 / n) + (Math.random() - 0.5) * 18) * (Math.PI / 180);
      const dist = 34 + Math.random() * 30;
      p.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;--dx:${Math.cos(angle) * dist}px;--dy:${Math.sin(angle) * dist}px;--r:${Math.round(Math.random() * 300 - 150)}deg;--s:${(0.7 + Math.random() * 0.5).toFixed(2)};--t:${Math.round(Math.random() * 40 - 20)}`;
      p.addEventListener('animationend', () => p.remove(), { once: true });
      layer.append(p);
    }
  }, { passive: true });
}

/* ---------- the page title while the visitor is on another tab ---------- */
export function awayTitle() {
  const away = config.awayTitle;
  if (away === false) return;
  let saved: string | null = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && effectOn('awayTitle')) {
      saved = document.title;
      document.title = away;
    } else if (!document.hidden && saved !== null) {
      document.title = saved;
      saved = null;
    }
  });
  // a navigation while away (rare, e.g. history) brings its own title: don't put the old one back
  document.addEventListener('astro:after-swap', () => (saved = null));
}

/* ---------- loading bar while the next page is fetched ---------- */
export function loadingBar() {
  let timer = 0;
  const bar = () => document.getElementById('yk-loading');
  document.addEventListener('astro:before-preparation', () => {
    clearTimeout(timer);
    // quick navigations (prefetched pages) finish before the bar would show
    timer = window.setTimeout(() => {
      const b = bar();
      if (!b) return;
      b.classList.remove('done');
      void b.offsetWidth;
      b.classList.add('run');
    }, 120);
  });
  document.addEventListener('astro:after-preparation', () => clearTimeout(timer));
  document.addEventListener('astro:page-load', () => {
    clearTimeout(timer);
    const b = bar();
    if (!b?.classList.contains('run')) return;
    b.classList.replace('run', 'done');
  });
}

/* ---------- numbers that roll up when they come into view ---------- */
// <span class="roll" data-roll="1234">1234</span>: each digit becomes a column of 0–9 that slides into place.
export function rollNumbers() {
  const els = [...document.querySelectorAll<HTMLElement>('[data-roll]')];
  if (!els.length || motionReduced()) return () => {};
  for (const el of els) {
    const text = el.dataset.roll!;
    el.replaceChildren(
      // what a screen reader reads: the number itself (the columns of digits are hidden from it)
      Object.assign(document.createElement('span'), { className: 'sr', textContent: text }),
      ...[...text].map((ch, i) => {
        if (!/\d/.test(ch)) return Object.assign(document.createElement('span'), { textContent: ch, ariaHidden: 'true' });
        const col = document.createElement('span');
        col.className = 'roll-col';
        col.ariaHidden = 'true';
        col.style.setProperty('--d', ch);
        col.style.setProperty('--k', String(text.length - i));
        col.append(Object.assign(document.createElement('span'), { textContent: '0123456789' }));
        return col;
      }),
    );
  }
  // rolls as soon as any of it shows: the sidebar's numbers can sit at the very bottom of a short window and stay
  // there (the sidebar is pinned), so a margin that left out the bottom edge kept them at 0 while on screen
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('rolled');
      io.unobserve(en.target);
    }
  });
  els.forEach((el) => io.observe(el));
  return () => io.disconnect();
}
