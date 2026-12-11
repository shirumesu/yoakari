// Kept apart from posts.ts (which reads the content collections) so that the studio can use it in the browser.

/** Hue offsets of the gradient covers, and the hues of the bookmark and project tiles; an id always gets the same one. */
const TONES = [0, 40, 210, 150, 320, 260, 20, 180, 290];
export function toneOf(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}
