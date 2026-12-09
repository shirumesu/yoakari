// The next page's own stylesheets (the prose, code-block or maths ones) go in before Astro's ClientRouter switches
// pages. Astro only preloads them and adds them with the new page, where they apply a frame late: the page shows
// unstyled for that frame (on a phone an unstyled code block widens the viewport, and the browser drops the
// transition). Astro also appends them after the stylesheets it keeps, so the cascade differed from opening the
// page directly; here each goes where that page has it. Astro keeps a stylesheet already in the head (same href).

const sheets = (head: HTMLHeadElement) => [...head.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')];

export function nextStyles() {
  document.addEventListener('astro:before-preparation', (e) => {
    const load = e.loader;
    e.loader = async () => {
      await load();
      const next = sheets(e.newDocument.head);
      const here = (link: HTMLLinkElement) => sheets(document.head).find((l) => l.getAttribute('href') === link.getAttribute('href'));
      const loading: Promise<unknown>[] = [];
      next.forEach((link, i) => {
        if (here(link)) return;
        const copy = document.importNode(link, true);
        // a stylesheet that fails to load is reported by the browser; the page change goes on without it
        loading.push(new Promise((resolve) => {
          copy.addEventListener('load', resolve, { once: true });
          copy.addEventListener('error', resolve, { once: true });
        }));
        // before the first of the stylesheets after it on the next page that this one already has
        const after = next.slice(i + 1).map(here).find(Boolean);
        if (after) after.before(copy);
        else document.head.append(copy);
      });
      await Promise.all(loading);
    };
  });
}
