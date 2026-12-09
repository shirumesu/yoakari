import type { Element, ElementContent, Properties } from 'hast';
import type { Paragraph, PhrasingContent } from 'mdast';
// brings in the `data.hName / hProperties / hChildren` fields that remark-rehype understands
import type {} from 'mdast-util-to-hast';

/** A hast element (strings become text nodes), for the parts of the theme's output written as HTML. */
export const h = (tagName: string, properties: Properties = {}, children: Array<ElementContent | string> = []): Element => ({
  type: 'element',
  tagName,
  properties,
  children: children.map((c) => (typeof c === 'string' ? { type: 'text', value: c } : c)),
});

/** An icon of the theme's sprite (`<svg><use href="#i-name">`, see components/Sprite.astro). */
export const icon = (name: string, className = 'i'): Element =>
  h('svg', { className: [className], ariaHidden: 'true' }, [h('use', { href: `#i-${name}` })]);

/** An mdast block that remark-rehype turns into `el`. */
export const asBlock = (el: Element): Paragraph => ({
  type: 'paragraph',
  children: [],
  data: { hName: el.tagName, hProperties: el.properties, hChildren: el.children },
});

/** An mdast inline node that remark-rehype turns into `el`. */
export const asInline = (el: Element): PhrasingContent => ({
  type: 'emphasis',
  children: [],
  data: { hName: el.tagName, hProperties: el.properties, hChildren: el.children },
});

/** Plain text of inline Markdown. */
export const textOf = (nodes: PhrasingContent[]): string =>
  nodes.map((n) => ('value' in n ? n.value : 'children' in n ? textOf(n.children as PhrasingContent[]) : '')).join('');
