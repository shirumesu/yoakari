// The studio's ways out: a dialog closing, a toast leaving and the ones below it closing the gap. Svelte plays them as
// Web Animations, which the stylesheet's rule for reduced motion doesn't reach, so each checks the setting itself.
import { type AnimationConfig, type FlipParams, flip } from 'svelte/animate';
import { cubicIn, cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

const reduced = () => document.documentElement.dataset.motion === 'reduced';

/** A dialog going (`out:leave|global` on the <dialog>): the box sinks back and fades, quicker than it came; the
 *  dimmed page behind it fades with it (studio.css `.st-modal.leaving`). */
export function leave(node: HTMLElement): TransitionConfig {
  if (reduced()) return { duration: 0 };
  node.classList.add('leaving');
  return { duration: 160, easing: cubicIn, css: (t) => `opacity:${t};scale:${0.97 + 0.03 * t}` };
}

/** A toast leaving: slides off to the right as it fades. */
export function toastOut(_node: Element): TransitionConfig {
  if (reduced()) return { duration: 0 };
  return { duration: 180, easing: cubicIn, css: (t, u) => `opacity:${t};translate:${u * 28}px 0` };
}

/** The toasts that stay move into the gap instead of jumping. */
export function reflow(node: HTMLElement, rects: { from: DOMRect; to: DOMRect }, params: FlipParams = {}): AnimationConfig {
  if (reduced()) return { duration: 0 };
  return flip(node, rects, { duration: 260, easing: cubicOut, ...params });
}
