// The cover a post was opened from grows into the post's banner (and shrinks back into the list when going
// back), as one view-transition group. Every cover carries `data-vt-cover="<post id>"`; only the one
// involved in a navigation gets a view-transition name, so the other cards on the page don't fly around.
// Astro's ClientRouter takes the old page's picture right after `astro:after-preparation` and swaps in the
// new page at `astro:before-swap`.
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const postPath = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/posts/(.+?)/?$`);

/** The post id of a post's URL, or null for any other page. */
const postId = (u: URL) => postPath.exec(decodeURI(u.pathname))?.[1] ?? null;

/** A view-transition name for a post id (ids may hold characters a CSS name cannot). */
const nameOf = (id: string) => `yk-cover-${[...id].map((c) => (/[A-Za-z0-9_-]/.test(c) ? c : `_${c.codePointAt(0)!.toString(16)}`)).join('')}`;

let target: string | null = null;
let source: Element | null = null;

function mark(doc: Document, preferred: Element | null) {
  const all = [...doc.querySelectorAll<HTMLElement>('[data-vt-cover]')];
  for (const el of all) {
    el.style.viewTransitionName = '';
    el.style.viewTransitionClass = '';
  }
  if (!target) return;
  const el = (preferred?.querySelector<HTMLElement>(`[data-vt-cover="${CSS.escape(target)}"]`)) ?? all.find((x) => x.dataset.vtCover === target);
  if (!el) return;
  el.style.viewTransitionName = nameOf(target);
  el.style.viewTransitionClass = 'yk-cover';
}

export function coverMorph() {
  document.addEventListener('astro:before-preparation', (e) => {
    // opening a post: its cover; leaving a post for another page: the post being left
    target = postId(e.to) ?? postId(e.from);
    // a click inside a card picks that card's cover even if the same post shows up twice on the page
    source = e.sourceElement?.closest('.post-card, .post-nav a, .related a') ?? null;
  });
  document.addEventListener('astro:after-preparation', () => mark(document, source));
  document.addEventListener('astro:before-swap', (e) => mark(e.newDocument, null));
}
