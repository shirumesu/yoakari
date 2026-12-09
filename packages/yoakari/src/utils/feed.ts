// A post's HTML as it goes into the RSS feed (content:encoded). Feed readers show it without the site's CSS and
// scripts, from another address: links and images have to point at the site, code blocks have to be plain
// <pre><code>, and whatever only works with the theme's styles or scripts is left out.
import type { Element, Root, RootContent } from 'hast';
import rehypeParse from 'rehype-parse';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { SKIP, visit } from 'unist-util-visit';

/** Elements that do nothing without the page around them (Expressive Code's stylesheet and copy button, etc.). */
const DROP = new Set(['script', 'style', 'link', 'template', 'button']);
/** Attributes holding one URL. */
const URL_PROPS = ['href', 'src', 'poster'] as const;

const hasClass = (node: Element, name: string) => Array.isArray(node.properties.className) && node.properties.className.includes(name);

function textOf(node: Root | RootContent): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element' || node.type === 'root') return node.children.map(textOf).join('');
  return '';
}

/** An Expressive Code block (a frame of styled line elements, a copy button) as a plain `<pre><code>`, its title as a caption. */
function plainCode(block: Element): Element {
  let title = '';
  let language: string | undefined;
  const lines: string[] = [];
  visit(block, 'element', (node) => {
    if (hasClass(node, 'title')) title = textOf(node);
    if (node.tagName === 'pre' && typeof node.properties.dataLanguage === 'string') language = node.properties.dataLanguage;
    // a line's text; the line number gutter beside it is left out
    if (hasClass(node, 'code')) {
      lines.push(textOf(node).replace(/\n$/, ''));
      return SKIP;
    }
  });
  const code: Element = {
    type: 'element',
    tagName: 'pre',
    properties: {},
    children: [{ type: 'element', tagName: 'code', properties: language ? { className: [`language-${language}`] } : {}, children: [{ type: 'text', value: lines.join('\n') }] }],
  };
  if (!title) return code;
  return { type: 'element', tagName: 'figure', properties: {}, children: [{ type: 'element', tagName: 'figcaption', properties: {}, children: [{ type: 'text', value: title }] }, code] };
}

/** `html` of the post at `page`, made fit for a feed. */
export function feedHtml(html: string, page: URL): string {
  const tree = unified().use(rehypeParse, { fragment: true }).parse(html);
  visit(tree, 'element', (node, index, parent) => {
    if (!parent || index === undefined) return;
    // decoration that assistive technology skips (icons, KaTeX's visual copy beside its MathML) goes too
    if (DROP.has(node.tagName) || node.properties.ariaHidden === 'true') {
      parent.children.splice(index, 1);
      return [SKIP, index];
    }
    if (hasClass(node, 'expressive-code')) {
      parent.children[index] = plainCode(node);
      return SKIP;
    }
    // inline styles are the theme's (placeholder colours of images and the like): readers have their own
    delete node.properties.style;
    for (const prop of URL_PROPS) {
      const value = node.properties[prop];
      if (typeof value === 'string') node.properties[prop] = new URL(value, page).href;
    }
    // "a.webp 480w, b.webp 720w"
    const srcset = node.properties.srcSet;
    if (typeof srcset === 'string') {
      node.properties.srcSet = srcset
        .split(',')
        .map((candidate) => {
          const [src, ...descriptor] = candidate.trim().split(/\s+/);
          return [new URL(src, page).href, ...descriptor].join(' ');
        })
        .join(', ');
    }
  });
  return unified().use(rehypeStringify).stringify(tree);
}
