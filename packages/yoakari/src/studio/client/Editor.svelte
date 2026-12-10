<script lang="ts">
  // The writing pane: the formatting toolbar, then one scrolling sheet with the title (posts and pages) above
  // the body in CodeMirror, and a status line. The rest of the frontmatter is edited in 属性.
  import { onMount } from 'svelte';
  import { addImages, assetUrl, assetVersion, type Doc, setBody, setField } from './docs.svelte.ts';
  import { block, createEditor, type ImageView, link, linePrefix, wrap } from './editor.ts';
  import { site } from './env.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { isExternal } from './names.ts';
  import { fail, openEditor, ui } from './ui.svelte.ts';

  interface Props { doc: Doc; onScrollLine: (line: number) => void }
  let { doc, onScrollLine }: Props = $props();

  let host = $state<HTMLElement>();
  let page = $state<HTMLElement>();
  let titleBox = $state<HTMLTextAreaElement>();
  let ed: ReturnType<typeof createEditor> | undefined;
  let line = $state(1);
  let selected = $state('');
  let calloutMenu = $state(false);
  let picker = $state<HTMLInputElement>();

  const parts = $derived(split(doc.text));
  const body = $derived(parts.body);
  const fields = $derived(tryRead(parts.fm).fields);
  const title = $derived(typeof fields?.title === 'string' ? fields.title : '');
  /** CJK characters and words (code blocks left out); about 400 characters or 200 words are read in a minute. */
  const count = (text: string) => {
    const t = text.replace(/```[\s\S]*?```/g, ' ');
    const cjk = t.match(/[぀-ヿ㐀-鿿豈-﫿가-힯]/g)?.length ?? 0;
    const words = t.match(/[A-Za-z0-9]+/g)?.length ?? 0;
    return { n: cjk + words, minutes: Math.max(1, Math.round(cjk / 400 + words / 200)) };
  };
  const counts = $derived(count(body));
  const published = $derived.by(() => {
    const d = fields?.published ? new Date(String(fields.published)) : null;
    return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat('zh-CN', { timeZone: site.timezone, dateStyle: 'long', timeStyle: 'short' }).format(d) : '';
  });

  /** An image address in the text: a URL or site path as it is, a file next to the document from its folder. */
  function imageView(src: string): ImageView {
    if (isExternal(src)) return { url: src };
    // the studio writes names %-escaped (`./my%20shot.png`), by hand they may be typed as they are
    const raw = src.replace(/^\.\//, '');
    const asset = doc.assets.find((a) => a.state !== 'deleted' && (a.name === raw || encodeURI(a.name) === raw));
    if (!asset) return { note: `文件夹里没有 ${raw}` };
    const url = assetUrl(doc, asset.name, (err) => fail(err, `读取图片 ${asset.name} 失败`));
    return url ? { url } : { note: `${asset.name} 载入中…` };
  }

  onMount(() => {
    const editor = createEditor(host!, body, {
      onChange: (text) => setBody(doc, text),
      onSelection: (n, text) => {
        line = n;
        selected = text;
      },
      onFiles: (files) => addImages(doc, files),
      onImage: () => picker?.click(),
      imageView,
      onError: (err) => fail(err, '没能加入图片'),
    });
    ed = editor;
    openEditor.insertBlock = editor.insertBlock;
    // a new post or page starts at its title, anything else at its text
    if (doc.kind !== 'moments' && !title) titleBox?.focus();
    else editor.view.focus();
    return () => {
      if (openEditor.insertBlock === editor.insertBlock) openEditor.insertBlock = null;
      editor.destroy();
    };
  });
  // an image finished downloading, or the pictures of the document changed: the ones under the lines follow
  $effect(() => {
    assetVersion.n;
    for (const a of doc.assets) void a.state;
    ed?.reshowImages();
  });

  // the body changed elsewhere (YAML panel rewrote the file, a reload, a commit that published it): bring the editor along
  $effect(() => {
    ed?.sync(body);
  });
  $effect(() => {
    ed?.setFocus(ui.focus);
  });
  $effect(() => {
    if (ui.goto) ed?.goto(ui.goto.line);
  });
  // the title box grows with its text (and when a narrower sheet wraps it); browsers with
  // `field-sizing: content` (studio.css) do this themselves
  const fitTitle = () => {
    if (!titleBox || CSS.supports('field-sizing', 'content')) return;
    titleBox.style.height = 'auto';
    titleBox.style.height = `${titleBox.scrollHeight}px`;
  };
  $effect(() => {
    title;
    fitTitle();
  });
  $effect(() => {
    if (!titleBox) return;
    const watch = new ResizeObserver(fitTitle);
    watch.observe(titleBox);
    return () => watch.disconnect();
  });

  function setTitle(v: string) {
    try {
      setField(doc, 'title', v.replace(/\n/g, ' '));
    } catch (err) {
      fail(err, '改不了标题');
    }
  }
  function titleKey(e: KeyboardEvent) {
    // Enter (not while composing with an input method) goes on to the text
    if ((e.key === 'Enter' && !e.isComposing) || e.key === 'ArrowDown') {
      e.preventDefault();
      ed?.view.focus();
    }
  }

  const run = (fn: (v: NonNullable<typeof ed>['view']) => unknown) => () => {
    if (ed) fn(ed.view);
  };

  function pickImages(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length || !ed) return;
    try {
      const md = addImages(doc, files);
      if (md) ed.insertBlock(md);
    } catch (err) {
      fail(err, '没能加入图片');
    }
  }

  const callouts = [
    ['note', '说明'],
    ['tip', '小技巧'],
    ['warning', '注意'],
    ['danger', '危险'],
  ] as const;
</script>

<div class="st-editor">
  <div class="st-toolbar" role="toolbar" aria-label="格式">
    <button type="button" onclick={run((v) => linePrefix(v, '## '))} title="二级标题（⌘⌥2）">H2</button>
    <button type="button" onclick={run((v) => linePrefix(v, '### '))} title="三级标题（⌘⌥3）">H3</button>
    <span class="sep"></span>
    <button type="button" onclick={run((v) => wrap(v, '**'))} title="粗体（⌘B）"><Ico name="bold" /></button>
    <button type="button" onclick={run((v) => wrap(v, '*'))} title="斜体（⌘I）"><Ico name="italic" /></button>
    <button type="button" onclick={run((v) => wrap(v, '~~'))} title="删除线（⌘⇧X）"><Ico name="strike" /></button>
    <button type="button" onclick={run((v) => wrap(v, '`'))} title="行内代码（⌘E）"><Ico name="code" /></button>
    <button type="button" onclick={run(link)} title="链接（⌘K）"><Ico name="link" /></button>
    <span class="sep"></span>
    <button type="button" onclick={() => picker?.click()} title={doc.kind === 'moments' ? '图片（显示在文字下面；也可以直接粘贴或拖进来）' : '图片（也可以直接粘贴或拖进来）'} disabled={!doc.folder}><Ico name="image" /></button>
    <input type="file" accept="image/*" multiple hidden bind:this={picker} onchange={pickImages} />
    <button type="button" onclick={run((v) => linePrefix(v, '> '))} title="引用"><Ico name="quote" /></button>
    <button type="button" onclick={run((v) => linePrefix(v, '- '))} title="列表"><Ico name="ul" /></button>
    <button type="button" onclick={run((v) => linePrefix(v, '1. '))} title="编号列表"><Ico name="ol" /></button>
    <button type="button" onclick={run((v) => linePrefix(v, '- [ ] '))} title="待办"><Ico name="task" /></button>
    <span class="sep"></span>
    <button type="button" onclick={run((v) => block(v, '```\n|\n```'))} title="代码块"><Ico name="codeblock" /></button>
    <div class="st-menu-wrap">
      <button type="button" onclick={() => (calloutMenu = !calloutMenu)} title="提示块" aria-expanded={calloutMenu}><Ico name="bulb" /></button>
      {#if calloutMenu}
        <div class="st-menu">
          {#each callouts as [name, label] (name)}
            <button type="button" onclick={() => { calloutMenu = false; run((v) => block(v, `:::${name}\n|\n:::`))(); }}>{label}<small>:::{name}</small></button>
          {/each}
        </div>
      {/if}
    </div>
    <button type="button" onclick={run((v) => block(v, '$$\n|\n$$'))} title="公式"><Ico name="math" /></button>
    <button type="button" onclick={run((v) => block(v, '| 列 | 列 |\n| --- | --- |\n| | |'))} title="表格"><Ico name="table" /></button>
    <button type="button" onclick={run((v) => block(v, '---'))} title="分割线"><Ico name="hr" /></button>
    <span class="st-toolbar-hint">行首输入 <kbd>/</kbd> 插入更多</span>
  </div>

  <div class="st-page" bind:this={page} onscroll={() => ed && page && onScrollLine(ed.lineAtTop(page))}>
    <div class="st-sheet">
      {#if doc.kind === 'moments'}
        <p class="st-sheet-meta"><Ico name="feather" small />动态{#if published} · {published}{/if}</p>
      {:else if fields}
        <textarea class="st-title" rows="1" bind:this={titleBox} value={title} oninput={(e) => setTitle(e.currentTarget.value)} onkeydown={titleKey}
          placeholder={doc.kind === 'pages' ? '页面标题' : '标题'} aria-label="标题" spellcheck="false"></textarea>
      {/if}
      <div class="st-cm" bind:this={host}></div>
    </div>
  </div>

  <div class="st-status">
    <span>{counts.n} 字 · 约 {counts.minutes} 分钟读完</span>
    {#if selected}<span class="sel">已选 {count(selected).n} 字</span>{:else}<span>第 {line} 行</span>{/if}
    {#if !doc.folder}<span class="warn">{doc.kind === 'pages' ? '单文件页面，不能放图片' : '单文件文章，不能放图片'}</span>{/if}
    <span class="grow"></span>
    <button type="button" class="st-link tiny" onclick={() => (ui.shortcuts = true)}><Ico name="keyboard" small />快捷键</button>
  </div>
</div>
