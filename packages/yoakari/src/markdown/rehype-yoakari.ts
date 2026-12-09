import type { Element, ElementContent, Root, Text } from 'hast';
import { EXIT, visit } from 'unist-util-visit';

const CITE_PREFIX = /^\s*(——|--|—)\s*/;

/**
 * - shifts every heading down a level when the body has an `<h1>` (the page's title is the h1)
 * - wraps tables in `.table-wrap` so wide tables scroll instead of overflowing
 * - a paragraph of nothing but two or more images becomes a `.gallery` grid
 * - a blockquote whose last paragraph starts with "—— " gets that paragraph as `<cite>` (the source line)
 */
export function rehypeYoakari() {
  return (tree: Root) => {
    shiftHeadings(tree);
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName === 'table' && parent && index !== undefined) {
        const wrap: Element = { type: 'element', tagName: 'div', properties: { className: ['table-wrap'] }, children: [node] };
        parent.children[index] = wrap;
        return 'skip';
      }

      if (node.tagName === 'p') {
        gallery(node);
        return;
      }

      if (node.tagName === 'blockquote') {
        const paragraphs = node.children.filter((c): c is Element => c.type === 'element' && c.tagName === 'p');
        const last = paragraphs.at(-1);
        if (!last || paragraphs.length < 2) return;
        const lead = last.children[0];
        if (lead?.type !== 'text' || !CITE_PREFIX.test(lead.value)) return;
        (lead as Text).value = lead.value.replace(CITE_PREFIX, '');
        last.tagName = 'cite';
        node.children = node.children.filter((c) => c !== last) as ElementContent[];
        node.children.push(last);
      }
    });
  };
}

/**
 * Many posts use `#` for their sections, but the page already has the title as its h1. Astro collects the
 * headings for the table of contents after this runs, so the contents follow the shifted levels.
 */
function shiftHeadings(tree: Root) {
  let h1 = false;
  visit(tree, 'element', (node) => {
    if (node.tagName !== 'h1') return;
    h1 = true;
    return EXIT;
  });
  if (!h1) return;
  visit(tree, 'element', (node) => {
    const level = /^h([1-5])$/.exec(node.tagName)?.[1];
    if (level) node.tagName = `h${Number(level) + 1}`;
  });
}

/** `sizes` of a gallery's images by column count: half or a third of the post column. */
const GALLERY_SIZES: Record<number, string> = { 2: '(max-width: 960px) 50vw, 440px', 3: '(max-width: 960px) 33vw, 300px' };

/**
 * Two images in a row keep their shapes at a common height; three or more form a grid of equal tiles
 * (two columns for four, three otherwise). Images wrapped in a link count as images.
 */
function gallery(p: Element) {
  const items = p.children.filter((c) => !(c.type === 'text' && !c.value.trim()) && !(c.type === 'element' && c.tagName === 'br'));
  const imageOf = (c: ElementContent): Element | undefined => {
    if (c.type !== 'element') return undefined;
    if (c.tagName === 'img') return c;
    if (c.tagName !== 'a') return undefined;
    const inner = c.children.filter((x) => !(x.type === 'text' && !x.value.trim()));
    return inner.length === 1 ? imageOf(inner[0]) : undefined;
  };
  const images = items.map(imageOf);
  if (images.length < 2 || !images.every(Boolean)) return;
  const cols = images.length === 2 || images.length === 4 ? 2 : 3;
  // the post images' srcset (rehype-post-images.ts) is sized for the gallery's columns instead of the full column
  for (const img of images as Element[]) img.properties.sizes = GALLERY_SIZES[cols];
  p.tagName = 'div';
  p.properties = { ...p.properties, className: ['gallery'], dataCols: images.length === 2 ? 'row' : String(cols) };
  p.children = items;
}
