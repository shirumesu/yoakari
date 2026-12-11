<script lang="ts">
  // The bar between the settings and the page preview (split.svelte.ts): drag it to share the space, and let go
  // near an end to close the preview or give it all of the space. Arrow keys move it, Enter opens or closes the
  // preview, a double click goes back to half and half.
  import { settle, setShare, SNAP, split, togglePreview } from './split.svelte.ts';

  let bar = $state<HTMLElement>();

  /** The preview's share at the pointer: it is on the right, or on top when the two are stacked. */
  function shareAt(e: PointerEvent) {
    const r = bar!.parentElement!.getBoundingClientRect();
    const s = split.stacked ? (e.clientY - r.top) / r.height : (r.right - e.clientX) / r.width;
    return Math.min(1, Math.max(0, s));
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    bar!.setPointerCapture(e.pointerId);
    split.dragging = true;
  }
  function move(e: PointerEvent) {
    if (!split.dragging) return;
    // follows the pointer as it goes; only where it is let go is kept
    split.share = shareAt(e);
    split.snap = split.share < SNAP ? 'closed' : split.share > 1 - SNAP ? 'whole' : null;
  }
  function up() {
    if (!split.dragging) return;
    split.dragging = false;
    split.snap = null;
    setShare(settle(split.share));
  }
  function key(e: KeyboardEvent) {
    const grow = split.stacked ? 'ArrowDown' : 'ArrowLeft';
    const shrink = split.stacked ? 'ArrowUp' : 'ArrowRight';
    if (e.key === grow) setShare(Math.min(1, Math.round(split.share * 20 + 1) / 20));
    else if (e.key === shrink) setShare(Math.max(0, Math.round(split.share * 20 - 1) / 20));
    else if (e.key === 'Enter') togglePreview();
    else return;
    e.preventDefault();
  }
  const text = $derived(split.share === 0 ? '预览已收起' : split.share === 1 ? '预览占满' : `预览占 ${Math.round(split.share * 100)}%`);
</script>

<!-- a focusable separator is a control (ARIA's window splitter): dragged, or moved with the keys above -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="st-split-bar" bind:this={bar} role="separator" tabindex="0" aria-orientation={split.stacked ? 'horizontal' : 'vertical'}
  aria-label="预览的大小" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split.share * 100)} aria-valuetext={text}
  title="拖动调整预览大小，拖到头松手就收起或占满；双击回到一半"
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key} ondblclick={() => setShare(0.5)}>
  <span class="grip"></span>
  {#if split.snap}<span class="hint">{split.snap === 'closed' ? '松手收起预览' : '松手让预览占满'}</span>{/if}
</div>
