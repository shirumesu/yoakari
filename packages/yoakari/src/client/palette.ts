// The visitor's settings (the palette in the navbar). Prefs.astro applies them before each paint; this
// module edits them, keeps the panel in step and tells the rest of the page (`yoakari:prefs` event).
import type { listStyles } from '../config.ts';
import { anchorUnder } from './popover.ts';

export type Prefs = {
  /** A hue, or follow the season; absent = the site's hue. */
  hue?: number | 'season';
  size?: 's' | 'l';
  list?: (typeof listStyles)[number];
  motion?: 'full' | 'reduced';
  /** Effects the visitor switched off (absent = on, as far as the site has them on). */
  petals?: false;
  clickPetals?: false;
  awayTitle?: false;
  music?: false;
};
type Toggle = 'petals' | 'clickPetals' | 'awayTitle' | 'music';

declare global {
  interface Window {
    yoakariPrefs: { apply: () => void; prefs: () => Prefs; season: () => 'spring' | 'summer' | 'autumn' | 'winter' };
  }
}

const THEME_KEY = 'yoakari-theme';
const PREFS_KEY = 'yoakari-prefs';
const root = document.documentElement;

/** The visitor's current settings (Prefs.astro applies them to the page). */
export const prefs = (): Prefs => window.yoakariPrefs.prefs();
export const motionReduced = () => root.dataset.motion === 'reduced';
/** An effect is on when the site has it and the visitor has not switched it off. */
export const effectOn = (key: Toggle) => prefs()[key] !== false;

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice lasts until the next page
  }
}

let fading: ViewTransition | undefined;
/** Makes `change` (a new colour, mode or list style) one cross-fade of the whole page. `data-vt="prefs"` takes
 *  away the names the navbar and banner carry for the morph between pages (theme.css): with them, the banner
 *  would be lifted out above the page, unclipped, over its own title and the palette. */
function crossfade(change: () => void) {
  if (!document.startViewTransition || motionReduced()) return change();
  root.dataset.vt = 'prefs';
  const vt = document.startViewTransition(change);
  fading = vt;
  // a quicker second change skips this one: the names stay off until the last one ends
  vt.finished.finally(() => {
    if (fading === vt) delete root.dataset.vt;
  });
}

function save(next: Prefs, { animate = false, theme = false } = {}) {
  const write = () => {
    store(PREFS_KEY, Object.keys(next).length ? JSON.stringify(next) : null);
    window.yoakariPrefs.apply();
    document.dispatchEvent(new CustomEvent('yoakari:prefs'));
    if (theme) document.dispatchEvent(new CustomEvent('yoakari:theme'));
  };
  if (animate) crossfade(write);
  else write();
}

function setMode(mode: string) {
  crossfade(() => {
    store(THEME_KEY, mode === 'auto' ? null : mode);
    window.yoakariPrefs.apply();
    document.dispatchEvent(new CustomEvent('yoakari:prefs'));
    document.dispatchEvent(new CustomEvent('yoakari:theme'));
  });
}

function set<K extends keyof Prefs>(key: K, value: Prefs[K] | undefined, opts?: { animate?: boolean; theme?: boolean }) {
  const next = { ...prefs() };
  if (value === undefined) delete next[key];
  else next[key] = value;
  save(next, opts);
}

/** Marks the current choices in the panel. */
function reflect(panel: HTMLElement) {
  const p = prefs();
  let mode = 'auto';
  try {
    mode = localStorage.getItem(THEME_KEY) ?? 'auto';
  } catch {
    // storage blocked: shown as following the system, which is what the page does
  }
  const current: Record<string, string> = {
    mode,
    hue: p.hue === undefined ? 'default' : String(p.hue),
    size: p.size ?? 'm',
    list: root.dataset.list!,
    motion: root.dataset.motion!,
  };
  for (const b of panel.querySelectorAll<HTMLButtonElement>('[data-pref]')) {
    b.setAttribute('aria-pressed', String(current[b.dataset.pref!] === b.dataset.value));
  }
  const season = panel.querySelector<HTMLElement>('[data-value="season"]');
  if (season) season.style.setProperty('--sw', getComputedStyle(panel.querySelector(`[data-season="${window.yoakariPrefs.season()}"]`)!).getPropertyValue('--sw'));
  const range = panel.querySelector<HTMLInputElement>('[data-pref-range="hue"]');
  if (range) range.value = getComputedStyle(root).getPropertyValue('--h').trim();
  for (const t of panel.querySelectorAll<HTMLInputElement>('[data-pref-toggle]')) t.checked = p[t.dataset.prefToggle as Toggle] !== false;
}

/** Wires the palette of the current page; returns its cleanup. Opening, closing (a click elsewhere, Esc) and the
 *  button's expanded state come with the panel being a popover (Palette.astro). */
export function palette() {
  const box = document.querySelector<HTMLElement>('[data-yk-palette]');
  if (!box) return () => {};
  const toggle = box.querySelector<HTMLButtonElement>('[data-yk-palette-toggle]')!;
  const panel = box.querySelector<HTMLElement>('.palette-panel')!;
  const isOpen = () => panel.matches(':popover-open');

  const onToggle = (e: Event) => {
    if ((e as ToggleEvent).newState === 'open') reflect(panel);
  };
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element;
    const b = t.closest<HTMLButtonElement>('[data-pref]');
    if (b) {
      const v = b.dataset.value!;
      switch (b.dataset.pref) {
        case 'mode': setMode(v); break;
        case 'hue': set('hue', v === 'default' ? undefined : v === 'season' ? 'season' : Number(v), { animate: true, theme: true }); break;
        case 'size': set('size', v === 'm' ? undefined : (v as 's' | 'l')); break;
        case 'list': set('list', v as Prefs['list'], { animate: true }); break;
        case 'motion': set('motion', v as Prefs['motion']); break;
      }
      return;
    }
    if (t.closest('[data-pref-reset]')) {
      store(THEME_KEY, null);
      save({}, { animate: true, theme: true });
    }
  };
  const onInput = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.prefRange === 'hue') set('hue', Number(t.value));
  };
  // every change (possibly applied later, inside a view transition) is shown once it has happened
  const onPrefs = () => {
    if (isOpen()) reflect(panel);
  };
  const onChange = (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.prefToggle) set(t.dataset.prefToggle as Toggle, t.checked ? undefined : false);
  };
  const unanchor = anchorUnder(panel, toggle);
  panel.addEventListener('toggle', onToggle);
  panel.addEventListener('click', onClick);
  panel.addEventListener('input', onInput);
  panel.addEventListener('change', onChange);
  document.addEventListener('yoakari:prefs', onPrefs);
  return () => {
    unanchor();
    document.removeEventListener('yoakari:prefs', onPrefs);
  };
}
