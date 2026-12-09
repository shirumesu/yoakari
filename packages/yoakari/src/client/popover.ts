// The navbar's popovers (the palette, the account menu) are drawn in the top layer, so the navbar's own stacking
// and movement can't clip, cover or shift them. There they are placed against the window: each opens just under
// its button, right edges lined up (CSS: `.nav-pop`; on narrow screens the palette is a bottom sheet instead). The
// navbar holds still while one is open (main.ts onScroll), so they stay where they were placed.
export function anchorUnder(panel: HTMLElement, button: HTMLElement) {
  const place = (e: Event) => {
    if ((e as ToggleEvent).newState !== 'open') return;
    const r = button.getBoundingClientRect();
    panel.style.setProperty('--pop-top', `${Math.round(r.bottom + 10)}px`);
    panel.style.setProperty('--pop-right', `${Math.round(document.documentElement.clientWidth - r.right - 4)}px`);
  };
  panel.addEventListener('beforetoggle', place);
  return () => panel.removeEventListener('beforetoggle', place);
}
