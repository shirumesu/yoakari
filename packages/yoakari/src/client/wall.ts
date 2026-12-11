// The project wall's pointer effects (镭射, 聚光, projects.css): where the mouse is on a tile, as --mx / --my
// (0–1 across and down), written once per frame while it moves. Touch screens keep the resting look.
// Used on the projects page (main.ts) and by the studio's live preview of it (PagePreview.svelte).

const FOLLOWS = '.pj-holo, .pj-spotlight';

/** Follows the mouse over the tiles inside `root`; returns the cleanup. */
export function wallPointer(root: HTMLElement): () => void {
  let frame = 0;
  let last: PointerEvent | null = null;
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    last = e;
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const tile = (last!.target as Element).closest<HTMLElement>(FOLLOWS);
      if (!tile) return;
      const r = tile.getBoundingClientRect();
      tile.style.setProperty('--mx', ((last!.clientX - r.left) / r.width).toFixed(3));
      tile.style.setProperty('--my', ((last!.clientY - r.top) / r.height).toFixed(3));
    });
  };
  // leaving a tile lets the light slide back to where it rests (the registered properties transition)
  const out = (e: PointerEvent) => {
    const tile = (e.target as Element).closest<HTMLElement>(FOLLOWS);
    if (!tile || tile.contains(e.relatedTarget as Node | null)) return;
    tile.style.removeProperty('--mx');
    tile.style.removeProperty('--my');
  };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerout', out);
  return () => {
    cancelAnimationFrame(frame);
    root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerout', out);
  };
}
