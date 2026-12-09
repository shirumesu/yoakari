import type { Options } from 'remark-rehype';

/**
 * Options of the Markdown → HTML step, for the site's build and the studio's preview alike.
 * GFM footnotes get Chinese labels, and their label is a paragraph rather than the default `<h2>`, which
 * Astro would list in the table of contents (the section stays labelled by it through aria-labelledby).
 */
export const remarkRehypeOptions = {
  footnoteLabel: '脚注',
  footnoteLabelTagName: 'p',
  footnoteLabelProperties: { className: ['footnotes-label'] },
  footnoteBackLabel: (referenceIndex: number, rereferenceIndex: number) =>
    `回到正文中脚注 ${referenceIndex + 1} 的位置${rereferenceIndex > 1 ? `（第 ${rereferenceIndex} 处）` : ''}`,
} satisfies Options;
