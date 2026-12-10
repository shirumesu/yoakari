import { pluginCollapsibleSections, pluginCollapsibleSectionsTexts } from '@expressive-code/plugin-collapsible-sections';
import { pluginLineNumbers } from '@expressive-code/plugin-line-numbers';
import { type AstroExpressiveCodeOptions, definePlugin, LanguageGroups, pluginFramesTexts } from 'astro-expressive-code';
import { addClassName, h, setInlineStyle } from 'astro-expressive-code/hast';
import type { YoakariConfig } from '../config.ts';

// the theme's interface is in Chinese; Expressive Code picks these for `lang: zh-*`
pluginFramesTexts.addLocale('zh', { terminalWindowFallbackTitle: '终端', copyButtonTooltip: '复制代码', copyButtonCopied: '已复制' });
pluginCollapsibleSectionsTexts.addLocale('zh', { collapsedLines: '折叠了 {lineCount} 行' });

/** Languages whose blocks are commands or plain text: line numbers would only get in the way. */
const PLAIN = [...LanguageGroups.terminal, 'txt', 'text', 'plaintext', 'plain', 'log', 'output'].join(',');

/** Options of Expressive Code, which renders the posts' code blocks at build time. */
export function codeBlocks(config: YoakariConfig): AstroExpressiveCodeOptions {
  return {
    themes: ['rose-pine-dawn', 'rose-pine-moon'],
    useDarkModeMediaQuery: false,
    themeCssSelector: (theme) => (theme.type === 'dark' ? '[data-dark="1"]' : '[data-dark="0"]'),
    defaultLocale: config.lang,
    // ours first: its preprocessMetadata hook has to run before the line numbers' one
    plugins: [pluginYoakari(config.code.maxLines), pluginLineNumbers(), pluginCollapsibleSections()],
    defaultProps: {
      showLineNumbers: config.code.lineNumbers,
      collapseStyle: 'collapsible-auto',
      overridesByLang: { [PLAIN]: { showLineNumbers: false } },
    },
    styleOverrides: {
      borderRadius: '12px',
      borderColor: 'var(--line)',
      codeFontFamily: 'var(--font-mono)',
      codeFontSize: '13.5px',
      codeLineHeight: '1.75',
      uiFontFamily: 'var(--font-body)',
      codeBackground: 'var(--code-bg)',
      gutterBorderWidth: '0',
      // the Rosé Pine line numbers are too faint on the light code background (4.1:1, under WCAG's 4.5:1)
      lineNumbers: { foreground: 'var(--muted)' },
      frames: {
        editorTabBarBackground: 'var(--card)',
        editorActiveTabBackground: 'var(--code-bg)',
        editorActiveTabIndicatorTopColor: 'var(--primary)',
        terminalTitlebarBackground: 'var(--card)',
        terminalBackground: 'var(--code-bg)',
        frameBoxShadowCssValue: 'none',
      },
      collapsibleSections: {
        closedBackgroundColor: 'var(--primary-soft)',
        closedBorderColor: 'transparent',
        closedTextColor: 'var(--primary-text)',
        openBackgroundColorCollapsible: 'transparent',
      },
    },
  };
}

/**
 * - one-line blocks and blocks without a language get no line numbers (a `showLineNumbers` meta still wins)
 * - blocks longer than `maxLines` (0: none) start folded to that height under a fade, with a button that
 *   shows all of it (client/prose.ts). Its styles live here: Expressive Code's own stylesheet is unlayered and
 *   resets everything inside the block, so the theme's layered CSS cannot reach in. Without JavaScript nothing is folded.
 */
function pluginYoakari(maxLines: number) {
  return definePlugin({
    name: 'yoakari',
    baseStyles: ({ cssVar }) => `
      .frame { scroll-margin-top: 84px; }
      @media (scripting: enabled) {
        .frame.folded pre {
          max-height: calc(var(--fold-lines) * ${cssVar('codeFontSize')} * ${cssVar('codeLineHeight')} + ${cssVar('codePaddingBlock')});
          overflow-y: hidden;
          -webkit-mask-image: linear-gradient(#000 calc(100% - 5.5em), transparent);
          mask-image: linear-gradient(#000 calc(100% - 5.5em), transparent);
        }
      }
      @media (scripting: none) {
        .frame .fold { display: none; }
      }
      .frame .fold {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 10px auto 0;
        padding: 5px 16px;
        border: 1px solid var(--line);
        border-radius: 999px;
        background: var(--card);
        color: var(--primary-text);
        font: 700 13px/1.6 var(--font-body);
        box-shadow: var(--shadow);
        opacity: 1;
        cursor: pointer;
      }
      .frame .fold:hover { border-color: var(--ring); }
      .frame .fold:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
      .frame .fold svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .frame.folded .fold { position: absolute; bottom: 14px; left: 50%; translate: -50% 0; margin: 0; }
      .frame:not(.folded) .fold svg { rotate: 180deg; }
    `,
    hooks: {
      preprocessMetadata: ({ codeBlock }) => {
        if (codeBlock.getLines().length === 1 || !codeBlock.language) codeBlock.props.showLineNumbers = false;
      },
      postprocessRenderedBlock: ({ codeBlock, renderData }) => {
        const lines = codeBlock.getLines().length;
        if (!maxLines || lines <= maxLines) return;
        const frame = renderData.blockAst;
        addClassName(frame, 'folded');
        setInlineStyle(frame, '--fold-lines', String(maxLines));
        frame.children.push(
          h('button.fold', { type: 'button', 'aria-expanded': 'false', 'data-lines': String(lines) }, [
            h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [h('path', { d: 'M6 9l6 6 6-6' })]),
            h('span', `展开全部 ${lines} 行`),
          ]),
        );
      },
    },
  });
}
