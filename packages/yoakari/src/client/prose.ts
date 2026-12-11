// Browser side of a post's body (.prose): footnote previews and sidenotes, the image lightbox, folded code
// blocks, tabs and click-to-load videos. The markup comes from the Markdown plugins (markdown/*.ts).
// `initProse(scope)` wires everything inside `scope` and returns the cleanup: the site calls it on every
// page load (the ClientRouter swaps pages without re-running scripts), the studio's preview after each render.

import { tabFromKey } from './tabs.ts';

const root = document.documentElement;
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
/** The visitor's choice from the palette (which starts from the system's setting); the studio has no palette and
 *  follows the system. */
const reducedMotion = () => (root.dataset.motion ? root.dataset.motion === 'reduced' : reduceMQ.matches);
const EASE = 'cubic-bezier(.16,1,.3,1)';
let uid = 0;

export function initProse(scope: ParentNode = document): () => void {
  const stops = [footnotes(scope), lightbox(scope), controls(scope)];
  return () => {
    for (const stop of stops) stop();
  };
}

/* ---------- tabs, folded code, videos ---------- */

function controls(scope: ParentNode) {
  const onClick = (e: Event) => {
    const t = e.target as Element;
    const tab = t.closest<HTMLElement>('.tabs [role="tab"]');
    if (tab) return selectTab(tab);
    const fold = t.closest<HTMLButtonElement>('.expressive-code .fold');
    if (fold) return toggleCode(fold);
    const poster = t.closest<HTMLAnchorElement>('.bili-poster');
    const m = e as MouseEvent;
    // a modified click still opens the video on bilibili.com in a new tab
    if (poster && !(m.metaKey || m.ctrlKey || m.shiftKey || m.altKey)) {
      e.preventDefault();
      playVideo(poster);
    }
  };
  // arrow keys, Home and End move along a tab list (the WAI-ARIA tabs pattern, selection follows focus)
  const onKey = (e: KeyboardEvent) => {
    const tab = (e.target as Element).closest<HTMLElement>('.tabs [role="tab"]');
    if (!tab) return;
    const next = tabFromKey(e, [...tab.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')], tab);
    if (!next) return;
    selectTab(next);
    next.focus();
  };
  scope.addEventListener('click', onClick);
  scope.addEventListener('keydown', onKey as EventListener);
  return () => {
    scope.removeEventListener('click', onClick);
    scope.removeEventListener('keydown', onKey as EventListener);
  };
}

function selectTab(tab: HTMLElement) {
  for (const t of tab.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    const id = t.getAttribute('aria-controls');
    const panel = id && document.getElementById(id);
    if (!panel) throw new Error(`yoakari: the panel of tab "${t.textContent}" (#${id}) is missing`);
    panel.classList.toggle('on', on);
  }
}

/** A long code block starts folded (markdown/expressive-code.ts); its button shows all of it and folds it back. */
function toggleCode(button: HTMLButtonElement) {
  const frame = button.closest<HTMLElement>('.frame')!;
  const folded = frame.classList.toggle('folded');
  button.setAttribute('aria-expanded', String(!folded));
  button.querySelector('span')!.textContent = folded ? `展开全部 ${button.dataset.lines} 行` : '收起';
  // folding from the end of a long block: bring its start back into view
  if (folded && frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth' });
}

const PLAYER = 'https://player.bilibili.com/player.html?';
function playVideo(poster: HTMLAnchorElement) {
  const box = poster.parentElement!;
  const src = box.dataset.player;
  // the studio's preview shows a post's raw HTML too: only ever load bilibili's player
  if (!src?.startsWith(PLAYER)) throw new Error(`yoakari: not a bilibili player URL: ${src}`);
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = `B 站视频 ${poster.querySelector('small')!.textContent}`;
  frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
  frame.allowFullscreen = true;
  poster.replaceWith(frame);
  frame.focus();
}

/* ---------- footnotes ---------- */

const POPOVER = typeof HTMLElement.prototype.showPopover === 'function';
const SIDENOTE_GAP = 28;
const SIDENOTE_MIN = 150;
const SIDENOTE_MAX = 240;

/**
 * Where the article card has room to the right of the prose column, the notes sit there as sidenotes beside
 * their reference (and the list at the end is hidden). Otherwise hovering, focusing or tapping a reference
 * shows its note in a popover; Esc, or a tap elsewhere, closes it.
 */
function footnotes(scope: ParentNode) {
  const refs = [...scope.querySelectorAll<HTMLAnchorElement>('.prose a[data-footnote-ref]')];
  if (!refs.length) return () => {};
  const stops: Array<() => void> = [];

  for (const prose of new Set(refs.map((r) => r.closest<HTMLElement>('.prose')!))) {
    const article = prose.closest<HTMLElement>('.article');
    if (article) stops.push(sidenotes(prose, article, refs.filter((r) => r.closest('.prose') === prose)));
  }
  const sidenoteOf = (ref: HTMLAnchorElement) =>
    ref.closest('.prose.has-sidenotes')?.querySelector<HTMLElement>(`.sidenote[data-note="${CSS.escape(ref.hash)}"]`);

  const pop = document.createElement('div');
  pop.className = 'prose fn-pop';
  pop.id = `yk-fn-pop-${++uid}`;
  pop.setAttribute('role', 'tooltip');
  if (POPOVER) pop.popover = 'manual';
  else pop.hidden = true;
  document.body.append(pop);

  let current: HTMLAnchorElement | null = null;
  let describedBy: string | null = null;
  let timer = 0;
  let lit: Element[] = [];
  const light = (els: Element[]) => {
    for (const el of lit) el.classList.remove('on');
    lit = els;
    for (const el of lit) el.classList.add('on');
  };

  const place = () => {
    if (!current) return;
    const r = current.getBoundingClientRect();
    const vw = root.clientWidth;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - pop.offsetWidth / 2), vw - pop.offsetWidth - 8);
    const above = r.top - pop.offsetHeight - 8;
    pop.style.left = `${left}px`;
    pop.style.top = `${above >= 8 ? above : r.bottom + 8}px`;
  };
  const close = () => {
    clearTimeout(timer);
    if (!current) return;
    if (describedBy === null) current.removeAttribute('aria-describedby');
    else current.setAttribute('aria-describedby', describedBy);
    light([]);
    if (POPOVER) pop.hidePopover();
    else pop.hidden = true;
    current = null;
  };
  const open = (ref: HTMLAnchorElement) => {
    clearTimeout(timer);
    const note = sidenoteOf(ref);
    if (note) return light([ref, note]);
    if (current === ref) return;
    close();
    current = ref;
    pop.replaceChildren(...noteContent(ref));
    describedBy = ref.getAttribute('aria-describedby');
    ref.setAttribute('aria-describedby', pop.id);
    light([ref]);
    if (POPOVER) pop.showPopover();
    else pop.hidden = false;
    place();
  };
  const closeSoon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      close();
      light([]);
    }, 200);
  };
  const refOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLAnchorElement>('a[data-footnote-ref]') : null);

  const onOver = (e: PointerEvent) => {
    const ref = refOf(e.target);
    if (ref && e.pointerType === 'mouse') {
      clearTimeout(timer);
      timer = window.setTimeout(() => open(ref), 90);
      return;
    }
    const note = e.target instanceof Element ? e.target.closest<HTMLElement>('.sidenote') : null;
    if (note) light([note, ...refs.filter((r) => r.hash === note.dataset.note)]);
  };
  const onOut = (e: PointerEvent) => {
    const from = refOf(e.target) ?? (e.target instanceof Element ? e.target.closest('.sidenote') : null);
    if (from && !from.contains(e.relatedTarget as Node | null)) closeSoon();
  };
  const onFocusIn = (e: FocusEvent) => {
    const ref = refOf(e.target);
    if (ref) open(ref);
  };
  const onFocusOut = (e: FocusEvent) => {
    if (refOf(e.target) && !pop.contains(e.relatedTarget as Node | null)) closeSoon();
  };
  const onClick = (e: MouseEvent) => {
    const ref = refOf(e.target);
    if (!ref) return;
    e.preventDefault();
    open(ref);
  };
  // a tap elsewhere closes the popover (and lets go of a highlighted sidenote)
  const onDown = (e: PointerEvent) => {
    if (refOf(e.target) || pop.contains(e.target as Node)) return;
    close();
    light([]);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !current) return;
    const ref = current;
    const inside = pop.contains(document.activeElement);
    close();
    if (inside) ref.focus();
  };
  const keepOpen = () => clearTimeout(timer);

  scope.addEventListener('pointerover', onOver as EventListener);
  scope.addEventListener('pointerout', onOut as EventListener);
  scope.addEventListener('focusin', onFocusIn as EventListener);
  scope.addEventListener('focusout', onFocusOut as EventListener);
  // capture: the ClientRouter's own click listener on document would take the same-page link first
  scope.addEventListener('click', onClick as EventListener, true);
  pop.addEventListener('pointerenter', keepOpen);
  pop.addEventListener('pointerleave', closeSoon);
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('keydown', onKey);
  addEventListener('scroll', place, { passive: true, capture: true });
  addEventListener('resize', place, { passive: true });
  stops.push(() => {
    close();
    pop.remove();
    scope.removeEventListener('pointerover', onOver as EventListener);
    scope.removeEventListener('pointerout', onOut as EventListener);
    scope.removeEventListener('focusin', onFocusIn as EventListener);
    scope.removeEventListener('focusout', onFocusOut as EventListener);
    scope.removeEventListener('click', onClick as EventListener, true);
    document.removeEventListener('pointerdown', onDown);
    document.removeEventListener('keydown', onKey);
    removeEventListener('scroll', place, { capture: true });
    removeEventListener('resize', place);
  });
  return () => {
    for (const stop of stops) stop();
  };
}

/** A copy of the note a reference points to, without its back links and ids. */
function noteContent(ref: HTMLAnchorElement): Node[] {
  const id = decodeURIComponent(ref.hash.slice(1));
  const note = document.getElementById(id);
  if (!note) throw new Error(`yoakari: footnote #${id} is missing`);
  const box = document.createElement('div');
  box.append(...[...note.childNodes].map((n) => n.cloneNode(true)));
  for (const a of box.querySelectorAll('[data-footnote-backref]')) a.remove();
  for (const el of box.querySelectorAll('[id]')) el.removeAttribute('id');
  return [...box.childNodes];
}

function sidenotes(prose: HTMLElement, article: HTMLElement, refs: HTMLAnchorElement[]) {
  const box = document.createElement('div');
  box.className = 'sidenotes';
  const placed: Array<[HTMLAnchorElement, HTMLElement]> = [];
  for (const ref of refs) {
    // a note referenced twice sits beside its first reference
    if (placed.some(([r]) => r.hash === ref.hash)) continue;
    const note = document.createElement('div');
    note.className = 'sidenote';
    note.setAttribute('role', 'note');
    note.dataset.note = ref.hash;
    const num = document.createElement('span');
    num.className = 'sidenote-num';
    num.textContent = ref.textContent;
    note.append(num, ...noteContent(ref));
    box.append(note);
    placed.push([ref, note]);
  }
  prose.append(box);

  const layout = () => {
    const a = article.getBoundingClientRect();
    const p = prose.getBoundingClientRect();
    // the card's padding on the right is room too, all but a little edge
    const room = a.right - 16 - p.right - SIDENOTE_GAP;
    const on = room >= SIDENOTE_MIN;
    prose.classList.toggle('has-sidenotes', on);
    if (!on) return;
    prose.style.setProperty('--sidenote-gap', `${SIDENOTE_GAP}px`);
    prose.style.setProperty('--sidenote-w', `${Math.min(room, SIDENOTE_MAX)}px`);
    // level with the reference's line, below the previous note when they would overlap
    let bottom = 0;
    for (const [ref, note] of placed) {
      // a reference in a closed fold or another tab has no place to sit beside
      note.hidden = !ref.getClientRects().length;
      if (note.hidden) continue;
      const top = Math.max(ref.getBoundingClientRect().top - p.top - 3, bottom);
      note.style.top = `${top}px`;
      bottom = top + note.offsetHeight + 12;
    }
  };
  // the column's size and its references' places change with the window, fonts, images, tabs and folds
  const ro = new ResizeObserver(layout);
  ro.observe(prose);
  ro.observe(article);
  return () => {
    ro.disconnect();
    box.remove();
    prose.classList.remove('has-sidenotes');
  };
}

/* ---------- lightbox ---------- */

/** Images of the post that open in the lightbox: not the ones inside a link, a card or a note. */
const zoomable = (el: EventTarget | null): el is HTMLImageElement =>
  el instanceof HTMLImageElement && Boolean(el.getAttribute('src')) && Boolean(el.closest('.prose')) && !el.closest('a, button, .fn-pop, .sidenote');

function lightbox(scope: ParentNode) {
  const images = () => [...scope.querySelectorAll('.prose img')].filter(zoomable);
  // each one is a button too: Tab reaches it, Enter or Space opens it, and closing the lightbox comes back to it
  for (const img of images()) {
    img.classList.add('zoomable');
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', img.alt ? `查看大图：${img.alt}` : '查看大图');
  }
  let box: ReturnType<typeof createLightbox> | undefined;
  const open = (img: HTMLImageElement) => {
    box ??= createLightbox();
    box.open(img, images());
  };
  const onClick = (e: Event) => {
    if (zoomable(e.target)) open(e.target);
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !zoomable(e.target)) return;
    e.preventDefault();
    open(e.target);
  };
  scope.addEventListener('click', onClick);
  scope.addEventListener('keydown', onKey as EventListener);
  return () => {
    scope.removeEventListener('click', onClick);
    scope.removeEventListener('keydown', onKey as EventListener);
    box?.destroy();
  };
}

/** Width descriptor and URL of the largest file in the image's srcset (its src when it has none). */
function largest(img: HTMLImageElement): { src: string; width: number } {
  let best = { src: img.currentSrc || img.src, width: img.naturalWidth || Number(img.getAttribute('width')) };
  for (const part of img.srcset.split(',')) {
    const [src, descriptor] = part.trim().split(/\s+/);
    const width = descriptor?.endsWith('w') ? Number.parseFloat(descriptor) : 0;
    if (src && width > best.width) best = { src, width };
  }
  return best;
}

const SVG = (inner: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

function createLightbox() {
  const dialog = document.createElement('dialog');
  dialog.className = 'lightbox';
  dialog.setAttribute('aria-label', '查看图片');
  dialog.innerHTML = `<button type="button" class="lb-close" aria-label="关闭">${SVG('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
<img class="lb-img" alt="" draggable="false">
<div class="lb-bar">
  <button type="button" class="lb-prev" aria-label="上一张">${SVG('<use href="#i-chevron"/>')}</button>
  <span class="lb-cap" aria-hidden="true"></span>
  <span class="lb-count"></span>
  <button type="button" class="lb-next" aria-label="下一张">${SVG('<use href="#i-chevron"/>')}</button>
</div>`;
  const $ = <T extends Element>(s: string) => dialog.querySelector<T>(s)!;
  const big = $<HTMLImageElement>('.lb-img');
  const cap = $<HTMLElement>('.lb-cap');
  const count = $<HTMLElement>('.lb-count');
  const prev = $<HTMLButtonElement>('.lb-prev');
  const next = $<HTMLButtonElement>('.lb-next');
  const chrome = [$<HTMLElement>('.lb-bar'), $<HTMLElement>('.lb-close')];

  let list: HTMLImageElement[] = [];
  let index = 0;
  let thumb: HTMLImageElement | undefined;
  let closing = false;

  /** The image's size on screen: fits the window, no larger than its largest file. */
  const fit = (img: HTMLImageElement) => {
    const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : Number(img.getAttribute('width')) / Number(img.getAttribute('height'));
    if (!Number.isFinite(ratio) || !ratio) return null;
    const vw = root.clientWidth;
    const w = Math.min(largest(img).width, vw - (vw < 600 ? 24 : 96), (innerHeight - 150) * ratio);
    return { w, h: w / ratio };
  };

  /** The thumbnail lifting off the page into the lightbox (or back): moved, scaled and cropped like it. */
  const zoom = (from: HTMLImageElement, back: boolean) => {
    const f = from.getBoundingClientRect();
    const t = big.getBoundingClientRect();
    const s = Math.max(f.width / t.width, f.height / t.height);
    const radius = Number.parseFloat(getComputedStyle(from).borderTopLeftRadius);
    const small = {
      transform: `translate(${f.left + f.width / 2 - (t.left + t.width / 2)}px, ${f.top + f.height / 2 - (t.top + t.height / 2)}px) scale(${s})`,
      clipPath: `inset(${(t.height - f.height / s) / 2}px ${(t.width - f.width / s) / 2}px round ${radius / s}px)`,
    };
    const large = { transform: 'none', clipPath: 'inset(0 round 12px)' };
    return big.animate(back ? [large, small] : [small, large], { duration: back ? 320 : 440, easing: EASE, fill: back ? 'forwards' : 'none' });
  };

  const show = (i: number, how: 'zoom' | 'prev' | 'next') => {
    if (thumb) thumb.style.visibility = '';
    index = i;
    const img = list[i];
    thumb = img;
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    cap.textContent = img.alt;
    count.textContent = `${i + 1} / ${list.length}`;
    prev.disabled = i === 0;
    next.disabled = i === list.length - 1;
    const size = fit(img);
    big.style.width = size ? `${size.w}px` : '';
    big.style.height = size ? `${size.h}px` : '';
    // the sharpest file, once it has loaded and decoded (until then the one the page shows)
    const full = new URL(largest(img).src, document.baseURI).href;
    if (full !== big.src) {
      const loader = new Image();
      loader.src = full;
      loader.decode().then(() => {
        if (thumb === img) big.src = full;
      });
    }
    // the page's copy hides while the lightbox shows it, so it looks lifted off the page
    img.style.visibility = 'hidden';
    if (reducedMotion()) return;
    if (how === 'zoom') {
      zoom(img, false);
      for (const el of chrome) el.animate({ opacity: [0, 1] }, { duration: 300, delay: 120, easing: 'ease-out', fill: 'backwards' });
    } else {
      big.animate({ opacity: [0, 1], transform: [`translateX(${how === 'next' ? 36 : -36}px)`, 'none'] }, { duration: 280, easing: EASE });
    }
  };

  const go = (step: number) => {
    const i = index + step;
    if (i >= 0 && i < list.length) show(i, step > 0 ? 'next' : 'prev');
  };

  const close = async () => {
    if (closing || !dialog.open) return;
    closing = true;
    if (!reducedMotion() && thumb) {
      const r = thumb.getBoundingClientRect();
      const onScreen = r.width > 0 && r.bottom > 0 && r.top < innerHeight;
      await Promise.all([
        onScreen ? zoom(thumb, true).finished : big.animate({ opacity: [1, 0], transform: ['none', 'scale(.96)'] }, { duration: 200, fill: 'forwards' }).finished,
        dialog.animate({ opacity: [1, 0] }, { duration: 300, easing: 'ease-in', pseudoElement: '::backdrop', fill: 'forwards' }).finished,
        ...chrome.map((el) => el.animate({ opacity: [1, 0] }, { duration: 160, fill: 'forwards' }).finished),
      ]);
    }
    dialog.close();
  };

  // however it closes (our animation, or the browser closing it outright), put the page back as it was
  dialog.addEventListener('close', () => {
    if (thumb) {
      thumb.style.visibility = '';
      // the browser would hand focus back to the picture it was opened from, but that one was hidden just then and
      // couldn't take it, so focus is left on the closed lightbox: give it to the picture shown last
      const lost = document.activeElement === document.body || dialog.contains(document.activeElement);
      if (lost && thumb.isConnected) thumb.focus({ preventScroll: true });
    }
    for (const a of dialog.getAnimations({ subtree: true })) a.cancel();
    closing = false;
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  });
  // a click anywhere but the buttons closes; a sideways swipe goes to the next or previous image
  let start: { x: number; y: number } | null = null;
  let swiped = false;
  dialog.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    start = { x: e.clientX, y: e.clientY };
    swiped = false;
  });
  dialog.addEventListener('pointerup', (e) => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      go(dx < 0 ? 1 : -1);
    }
  });
  dialog.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button');
    if (button === prev) go(-1);
    else if (button === next) go(1);
    else if (button || !swiped) close();
  });
  // the page behind does not scroll while the lightbox is open
  dialog.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

  return {
    open(img: HTMLImageElement, images: HTMLImageElement[]) {
      list = images;
      dialog.classList.toggle('single', list.length < 2);
      if (!dialog.isConnected) document.body.append(dialog);
      dialog.showModal();
      show(list.indexOf(img), 'zoom');
    },
    destroy() {
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
