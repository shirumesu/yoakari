// The tiles of the bookmarks and projects pages: shared by the site's pages and the studio's live preview of them.

/** The host of a link as shown on a tile, without `www.`. */
export const hostOf = (href: string) => new URL(href).host.replace(/^www\./, '');

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The icon of a tile, over the first letter of its title (`.bm-icon`): it fades in once loaded, and a picture that
 * fails removes itself so the letter shows. Written as HTML because the site renders the tiles without any script
 * (a Svelte component rendered on the server drops its event handlers), so the handlers have to be attributes.
 */
export const tileImg = (src: string, { noReferrer = false } = {}) =>
  `<img src="${attr(src)}" alt="" width="40" height="40" loading="lazy" decoding="async"${noReferrer ? ' referrerpolicy="no-referrer"' : ''} onload="this.dataset.ok = 1" onerror="this.remove()">`;
