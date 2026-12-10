// The Markdown editor (CodeMirror 6): formatting commands, the / menu of blocks, the pictures shown under the
// lines that use them, and focus mode.
import { autocompletion, type Completion, type CompletionContext, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorSelection, EditorState, type Extension, type Range, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, drawSelection, dropCursor, EditorView, highlightActiveLine, highlightSpecialChars, keymap, placeholder, rectangularSelection, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const style = HighlightStyle.define([
  { tag: t.heading1, fontWeight: '700', fontSize: '1.3em', color: 'var(--primary-text)' },
  { tag: t.heading2, fontWeight: '700', fontSize: '1.15em', color: 'var(--primary-text)' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: '700', color: 'var(--primary-text)' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'oklch(.55 .09 var(--h2))' },
  { tag: t.monospace, fontFamily: 'var(--font-mono)', color: 'oklch(.55 .1 var(--h3))' },
  // the marks (** ` # > -) in a monospace face: in the round body font backticks are hard to see
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: '.92em' },
  { tag: t.quote, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: t.list, color: 'var(--primary)' },
]);

/**
 * The editor's look. Written as a CodeMirror theme: its own base styles are not in a CSS layer and would beat
 * studio.css. The editor grows with its text; the page around it (with the title above) is what scrolls.
 */
const look = EditorView.theme({
  '&': { backgroundColor: 'transparent', color: 'var(--fg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-system)', fontSize: '16.5px', lineHeight: '2', overflow: 'visible' },
  '.cm-content': { padding: '0', caretColor: 'var(--primary-text)' },
  '.cm-line': { padding: '0', transition: 'opacity .35s ease' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--primary-text)' },
  '.cm-activeLine': { backgroundColor: 'oklch(.80 .085 var(--h) / .05)', borderRadius: '4px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'oklch(.80 .085 var(--h) / .28)',
  },
  '.cm-selectionMatch': { backgroundColor: 'oklch(.80 .07 var(--h2) / .22)' },
  '.cm-placeholder': { color: 'var(--muted)' },
  '.cm-panels': { backgroundColor: 'var(--bg)', color: 'var(--fg)', position: 'sticky' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)', top: '0' },
  '.cm-panel.cm-search': { padding: '8px 12px', fontFamily: 'var(--font-system)' },
  '.cm-panel.cm-search input, .cm-panel.cm-search button': { fontSize: '13px', borderRadius: '8px' },
  '.cm-textfield': { border: '1px solid var(--line)', backgroundColor: 'var(--card)', padding: '3px 8px' },
  '.cm-button': { border: '1px solid var(--line)', backgroundImage: 'none', backgroundColor: 'var(--card)', padding: '3px 10px' },
  '.cm-searchMatch': { backgroundColor: 'oklch(.85 .1 85 / .45)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'oklch(.80 .12 75 / .7)' },
  // a picture under the line that uses it
  '.cm-image': { padding: '6px 0 12px', lineHeight: '1.5' },
  '.cm-image img': { display: 'block', maxWidth: '100%', maxHeight: '340px', borderRadius: '12px', boxShadow: 'var(--shadow)' },
  '.cm-image span': { display: 'inline-block', padding: '4px 12px', borderRadius: '999px', backgroundColor: 'var(--bg)', color: 'var(--muted)', fontSize: '12.5px' },
  // focus mode: everything but the paragraph being written fades back
  '.cm-line.cm-dim': { opacity: '.28' },
  // the / menu
  '.cm-tooltip.cm-tooltip-autocomplete': {
    border: '1px solid var(--line)', borderRadius: '14px', backgroundColor: 'var(--card)', boxShadow: 'var(--shadow-hover)', padding: '5px', overflow: 'hidden',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-system)', maxHeight: '19em', minWidth: '240px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { display: 'flex', alignItems: 'baseline', gap: '10px', padding: '5px 10px', borderRadius: '9px', lineHeight: '1.6' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--primary-soft)', color: 'var(--primary-text)' },
  '.cm-completionLabel': { fontSize: '14px' },
  '.cm-completionDetail': { marginLeft: 'auto', fontStyle: 'normal', fontFamily: 'var(--font-mono)', fontSize: '11.5px', color: 'var(--muted)' },
  '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },
});

/** The blocks the / menu inserts. `|` marks where the cursor goes; `image` opens the picture picker instead. */
const BLOCKS: Array<{ name: string; keys: string[]; detail: string; insert: string | 'image' }> = [
  { name: '二级标题', keys: ['h2', 'heading', 'biaoti'], detail: '##', insert: '## |' },
  { name: '三级标题', keys: ['h3', 'heading', 'biaoti'], detail: '###', insert: '### |' },
  { name: '图片', keys: ['image', 'img', 'tupian'], detail: '![]()', insert: 'image' },
  { name: '引用', keys: ['quote', 'yinyong'], detail: '>', insert: '> |' },
  { name: '列表', keys: ['list', 'ul', 'liebiao'], detail: '-', insert: '- |' },
  { name: '编号列表', keys: ['ol', 'number', 'bianhao'], detail: '1.', insert: '1. |' },
  { name: '待办', keys: ['todo', 'task', 'daiban'], detail: '- [ ]', insert: '- [ ] |' },
  { name: '代码块', keys: ['code', 'daima'], detail: '```', insert: '```\n|\n```' },
  { name: '说明', keys: ['note', 'callout', 'shuoming'], detail: ':::note', insert: ':::note\n|\n:::' },
  { name: '小技巧', keys: ['tip', 'callout', 'jiqiao'], detail: ':::tip', insert: ':::tip\n|\n:::' },
  { name: '注意', keys: ['warning', 'callout', 'zhuyi'], detail: ':::warning', insert: ':::warning\n|\n:::' },
  { name: '危险', keys: ['danger', 'callout', 'weixian'], detail: ':::danger', insert: ':::danger\n|\n:::' },
  { name: '折叠', keys: ['fold', 'details', 'zhedie'], detail: ':::fold', insert: ':::fold[|]\n\n:::' },
  { name: '标签页', keys: ['tabs', 'biaoqian'], detail: '::::tabs', insert: '::::tabs\n:::tab[第一页]\n|\n:::\n:::tab[第二页]\n\n:::\n::::' },
  { name: '时间线', keys: ['timeline', 'shijian'], detail: ':::timeline', insert: ':::timeline\n- **2026-01-01** |\n:::' },
  { name: '步骤', keys: ['steps', 'buzhou'], detail: ':::steps', insert: ':::steps\n1. |\n:::' },
  { name: '公式', keys: ['math', 'latex', 'gongshi'], detail: '$$', insert: '$$\n|\n$$' },
  { name: '表格', keys: ['table', 'biaoge'], detail: '| |', insert: '| 列 | 列 |\n| --- | --- |\n| | |' },
  { name: '分割线', keys: ['hr', 'divider', 'fenge'], detail: '---', insert: '---\n|' },
  { name: '链接卡片', keys: ['link', 'card', 'lianjie'], detail: '::link', insert: '::link{url="|"}' },
  { name: 'GitHub 仓库', keys: ['github', 'repo'], detail: '::github', insert: '::github{repo="|"}' },
  { name: 'B 站视频', keys: ['bilibili', 'video', 'shipin'], detail: '::bilibili', insert: '::bilibili{id="|"}' },
  { name: '按钮', keys: ['button', 'anniu'], detail: ':button', insert: ':button[|]{href=""}' },
  { name: '剧透', keys: ['spoiler', 'jutou'], detail: ':spoiler', insert: ':spoiler[|]' },
];

/** `/` at the start of a line (after spaces) opens the menu; what follows filters it, by name or by its keys. */
function slashMenu(onImage: () => void) {
  return (ctx: CompletionContext) => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const m = /^(\s*)\/([^\s/]*)$/.exec(line.text.slice(0, ctx.pos - line.from));
    if (!m) return null;
    const q = m[2].toLowerCase();
    const options = BLOCKS.filter((b) => !q || b.name.includes(q) || b.keys.some((k) => k.startsWith(q))).map(
      (b): Completion => ({
        label: b.name,
        detail: b.detail,
        apply: (view, _c, from, to) => {
          if (b.insert === 'image') {
            view.dispatch({ changes: { from, to } });
            onImage();
            return;
          }
          const caret = b.insert.indexOf('|');
          const insert = b.insert.replace('|', '');
          view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + caret } });
        },
      }),
    );
    return { from: line.from + m[1].length, options, filter: false };
  };
}

/** What an image's address shows: a URL, or why there is none to show (yet). */
export type ImageView = { url: string } | { note: string };

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly shown: ImageView,
  ) {
    super();
  }
  eq(other: ImageWidget) {
    return other.src === this.src && JSON.stringify(other.shown) === JSON.stringify(this.shown);
  }
  toDOM() {
    const box = document.createElement('div');
    box.className = 'cm-image';
    const note = (text: string) => {
      const span = document.createElement('span');
      span.textContent = text;
      box.replaceChildren(span);
    };
    if ('note' in this.shown) note(this.shown.note);
    else {
      const img = document.createElement('img');
      img.src = this.shown.url;
      img.alt = '';
      img.onerror = () => note(`图片打不开：${this.src}`);
      box.append(img);
    }
    return box;
  }
}

/** Shows the images again (one of them finished downloading, or the folder changed). */
const reshowImages = StateEffect.define<null>();

/** Every Markdown image `![](src)` is shown under its line, the way the page will show it. */
function imagePreviews(resolve: (src: string) => ImageView) {
  const build = (state: EditorState) => {
    const found: Range<Decoration>[] = [];
    syntaxTree(state).iterate({
      enter: (node) => {
        if (node.name !== 'Image') return;
        const url = node.node.getChild('URL');
        if (url) {
          const src = state.sliceDoc(url.from, url.to);
          found.push(Decoration.widget({ widget: new ImageWidget(src, resolve(src)), block: true, side: 1 }).range(state.doc.lineAt(node.to).to));
        }
        return false;
      },
    });
    return Decoration.set(found, true);
  };
  return StateField.define<DecorationSet>({
    create: build,
    update: (deco, tr) =>
      tr.docChanged || tr.effects.some((e) => e.is(reshowImages)) || syntaxTree(tr.state) !== syntaxTree(tr.startState) ? build(tr.state) : deco,
    provide: (f) => EditorView.decorations.from(f),
  });
}

/** Typed with text selected, these wrap the selection instead of replacing it (twice `*` makes it bold). */
const PAIRS: Record<string, string> = { '*': '*', _: '_', '`': '`', '~': '~', '[': ']', '(': ')', '"': '"', '「': '」', '『': '』', '（': '）', '“': '”', '《': '》', '【': '】' };
const wrapOnType = EditorView.inputHandler.of((view, _from, _to, text) => {
  const close = PAIRS[text];
  if (!close || view.state.selection.ranges.every((r) => r.empty)) return false;
  view.dispatch(
    view.state.changeByRange((r) =>
      r.empty
        ? { changes: { from: r.from, insert: text }, range: EditorSelection.cursor(r.from + text.length) }
        : { changes: [{ from: r.from, insert: text }, { from: r.to, insert: close }], range: EditorSelection.range(r.from + text.length, r.to + text.length) },
    ),
    { userEvent: 'input.type' },
  );
  return true;
});

const isUrl = (text: string) => /^https?:\/\/\S+$/.test(text);

/** The lines of the paragraph the cursor is in: from the blank line above to the blank line below. */
function paragraphAt(state: EditorState) {
  const doc = state.doc;
  const here = doc.lineAt(state.selection.main.head).number;
  let from = here;
  let to = here;
  while (from > 1 && doc.line(from - 1).text.trim()) from--;
  while (to < doc.lines && doc.line(to + 1).text.trim()) to++;
  return { from, to };
}

const dim = Decoration.line({ class: 'cm-dim' });
/** Focus mode: the other paragraphs fade, and the cursor's line stays in the middle of the screen. */
const focusMode: Extension = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.viewportChanged) this.decorations = this.build(u.view);
      }
      build(view: EditorView) {
        const { from, to } = paragraphAt(view.state);
        const b = new RangeSetBuilder<Decoration>();
        for (const r of view.visibleRanges) {
          for (let pos = r.from; pos <= r.to; ) {
            const line = view.state.doc.lineAt(pos);
            if (line.number < from || line.number > to) b.add(line.from, line.from, dim);
            pos = line.to + 1;
          }
        }
        return b.finish();
      }
    },
    { decorations: (v) => v.decorations },
  ),
  EditorState.transactionExtender.of((tr) =>
    tr.selection || tr.docChanged ? { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) } : null,
  ),
];

export interface EditorHooks {
  onChange: (text: string) => void;
  /** The cursor moved or the selection changed: its line and the selected text. */
  onSelection: (line: number, selected: string) => void;
  /** Images pasted or dropped; returns the Markdown to insert (throws when they cannot be added). */
  onFiles: (files: File[]) => string;
  /** 图片 in the / menu: open the picture picker. */
  onImage: () => void;
  /** What an image's address in the text shows. */
  imageView: (src: string) => ImageView;
  onError: (err: unknown) => void;
}

const focus = new Compartment();

export function createEditor(parent: HTMLElement, text: string, hooks: EditorHooks) {
  const insertFiles = (view: EditorView, files: File[], pos: number) => {
    let md: string;
    try {
      md = hooks.onFiles(files);
    } catch (err) {
      hooks.onError(err);
      return;
    }
    if (md) insertBlock(view, md, pos);
  };
  const images = (list: FileList | undefined | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));

  const extensions: Extension[] = [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    rectangularSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    EditorView.lineWrapping,
    placeholder('从这里开始写…  输入 / 插入图片、提示块、代码…'),
    markdown({ base: markdownLanguage }),
    syntaxHighlighting(style),
    look,
    autocompletion({ override: [slashMenu(hooks.onImage)], icons: false }),
    imagePreviews(hooks.imageView),
    wrapOnType,
    focus.of([]),
    keymap.of([
      ...completionKeymap,
      { key: 'Mod-b', run: (v) => wrap(v, '**') },
      { key: 'Mod-i', run: (v) => wrap(v, '*') },
      { key: 'Mod-k', run: (v) => link(v) },
      { key: 'Mod-e', run: (v) => wrap(v, '`') },
      { key: 'Mod-Shift-x', run: (v) => wrap(v, '~~') },
      { key: 'Mod-Alt-2', run: (v) => linePrefix(v, '## ') },
      { key: 'Mod-Alt-3', run: (v) => linePrefix(v, '### ') },
      ...searchKeymap,
      ...historyKeymap,
      ...defaultKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) hooks.onChange(u.state.doc.toString());
      if (u.docChanged || u.selectionSet) {
        const r = u.state.selection.main;
        hooks.onSelection(u.state.doc.lineAt(r.head).number, u.state.sliceDoc(r.from, r.to));
      }
    }),
    EditorView.domEventHandlers({
      paste: (e, view) => {
        const files = images(e.clipboardData?.files);
        if (files.length) {
          e.preventDefault();
          insertFiles(view, files, view.state.selection.main.from);
          return true;
        }
        // a URL pasted over selected words links them (unless what is selected is a URL being replaced)
        const url = e.clipboardData?.getData('text/plain').trim() ?? '';
        const { state } = view;
        const words = state.selection.ranges.map((r) => state.sliceDoc(r.from, r.to));
        if (!isUrl(url) || words.some((w) => !w.trim() || w.includes('\n') || isUrl(w.trim()))) return false;
        e.preventDefault();
        view.dispatch(
          state.changeByRange((r) => {
            const insert = `[${state.sliceDoc(r.from, r.to)}](${url})`;
            return { changes: { from: r.from, to: r.to, insert }, range: EditorSelection.cursor(r.from + insert.length) };
          }),
          { userEvent: 'input.paste' },
        );
        return true;
      },
      drop: (e, view) => {
        // other files never get here (Drop.svelte takes them first); no files: text dragged within the editor
        const files = images(e.dataTransfer?.files);
        if (!files.length) return false;
        e.preventDefault();
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.from;
        insertFiles(view, files, pos);
        return true;
      },
    }),
  ];

  const view = new EditorView({ parent, state: EditorState.create({ doc: text, extensions }) });
  return {
    view,
    /** Replaces the text when it changed outside the editor, keeping the cursor where it can. */
    sync(next: string) {
      if (next === view.state.doc.toString()) return;
      const head = Math.min(view.state.selection.main.head, next.length);
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, selection: { anchor: head } });
    },
    /** Puts a block (images) at the cursor, as a paragraph of its own. */
    insertBlock: (md: string) => insertBlock(view, md, view.state.selection.main.head),
    /** Shows the images again: one finished downloading, or the document's pictures changed. */
    reshowImages: () => view.dispatch({ effects: reshowImages.of(null) }),
    /** Turns focus mode on or off. */
    setFocus(on: boolean) {
      view.dispatch({ effects: focus.reconfigure(on ? focusMode : []) });
      if (on) view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' }) });
    },
    /** Puts the cursor at the start of a line (1-based) and brings it into view. */
    goto(line: number) {
      const at = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines)).from;
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 80 }) });
      view.focus();
    },
    /** The topmost source line (1-based) shown under a scroller's top edge, for keeping the preview level. */
    lineAtTop(scroller: HTMLElement) {
      const y = scroller.getBoundingClientRect().top - view.documentTop;
      if (y <= 0) return 1;
      return view.state.doc.lineAt(view.lineBlockAtHeight(y).from).number;
    },
    destroy: () => view.destroy(),
  };
}

/* ---------- formatting commands (toolbar and shortcuts) ---------- */

/** Wraps each selection in `mark` (or removes it when already wrapped). */
export function wrap(view: EditorView, mark: string, after = mark) {
  const { state } = view;
  view.dispatch(
    state.changeByRange((r) => {
      const before = state.sliceDoc(r.from - mark.length, r.from);
      const behind = state.sliceDoc(r.to, r.to + after.length);
      if (before === mark && behind === after) {
        return {
          changes: [{ from: r.from - mark.length, to: r.from }, { from: r.to, to: r.to + after.length }],
          range: EditorSelection.range(r.from - mark.length, r.to - mark.length),
        };
      }
      return {
        changes: [{ from: r.from, insert: mark }, { from: r.to, insert: after }],
        range: EditorSelection.range(r.from + mark.length, r.to + mark.length),
      };
    }),
  );
  view.focus();
  return true;
}

export function link(view: EditorView) {
  const { state } = view;
  view.dispatch(
    state.changeByRange((r) => {
      const text = state.sliceDoc(r.from, r.to);
      const isUrl = /^https?:\/\//.test(text);
      const insert = isUrl ? `[](${text})` : `[${text}](https://)`;
      const cursor = isUrl ? r.from + 1 : r.from + text.length + 3;
      return { changes: { from: r.from, to: r.to, insert }, range: isUrl ? EditorSelection.cursor(cursor) : EditorSelection.range(cursor, cursor + 8) };
    }),
  );
  view.focus();
  return true;
}

/** Toggles a prefix (`## `, `> `, `- `) on every selected line. */
export function linePrefix(view: EditorView, prefix: string) {
  const { state } = view;
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n);
  }
  const all = [...lines].map((n) => state.doc.line(n));
  const remove = all.every((l) => l.text.startsWith(prefix));
  const heading = /^#{1,6} /;
  view.dispatch({
    changes: all.map((l) => {
      if (remove) return { from: l.from, to: l.from + prefix.length };
      const old = prefix.startsWith('#') ? heading.exec(l.text)?.[0].length ?? 0 : 0;
      return { from: l.from, to: l.from + old, insert: prefix };
    }),
  });
  view.focus();
  return true;
}

/** Inserts a block (code fence, callout…) on its own lines; `|` marks where the cursor goes. */
export function block(view: EditorView, template: string) {
  const { state } = view;
  const r = state.selection.main;
  const line = state.doc.lineAt(r.from);
  const selected = state.sliceDoc(r.from, r.to);
  const filled = template.replace('|', selected || '|');
  const lead = line.text.trim() ? '\n\n' : '';
  const text = `${lead}${filled}\n`;
  const at = selected ? r.from : line.text.trim() ? line.to : line.from;
  const caret = text.indexOf('|');
  const insert = text.replace('|', '');
  view.dispatch({
    changes: { from: at, to: selected ? r.to : at, insert },
    selection: { anchor: at + (caret >= 0 ? caret : insert.length) },
  });
  view.focus();
  return true;
}

/** Puts `md` at `pos` as a paragraph of its own: blank lines part it from text before or after it on that line. */
export function insertBlock(view: EditorView, md: string, pos: number) {
  const line = view.state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from).trim() ? '\n\n' : '';
  const after = line.text.slice(pos - line.from).trim() ? '\n\n' : '';
  const insert = `${before}${md}${after}`;
  view.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + before.length + md.length }, scrollIntoView: true });
  view.focus();
}
