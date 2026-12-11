// How the settings share the space with the page preview beside them (PagePreview.svelte): the preview's share,
// 0 (closed) to 1 (the whole space), dragged on the bar between them (SplitBar.svelte) and kept per browser.
// Narrow windows stack the two, the preview on top, and the share is of the height.

const KEY = 'yoakari-studio-preview';
/** Let go this close to either end and the preview closes, or takes the whole space. */
export const SNAP = 0.12;
const OPEN = 0.5;

const stacked = matchMedia('(max-width: 1100px)');

export const split = $state({
  // only setShare writes it
  share: Number(localStorage.getItem(KEY) ?? OPEN),
  /** The share to go back to when the preview is opened again or leaves the whole space. */
  last: OPEN,
  dragging: false,
  /** While dragging: the end the preview would snap to if let go now. */
  snap: null as 'closed' | 'whole' | null,
  stacked: stacked.matches,
});
if (split.share > 0 && split.share < 1) split.last = split.share;
stacked.addEventListener('change', (e) => (split.stacked = e.matches));

export function setShare(share: number) {
  split.share = share;
  if (share > 0 && share < 1) split.last = share;
  localStorage.setItem(KEY, String(share));
}

/** Where a drag let go: near an end it snaps there. */
export const settle = (share: number) => (share < SNAP ? 0 : share > 1 - SNAP ? 1 : share);

export const togglePreview = () => setShare(split.share > 0 ? 0 : split.last);
export const toggleWhole = () => setShare(split.share === 1 ? split.last : 1);
