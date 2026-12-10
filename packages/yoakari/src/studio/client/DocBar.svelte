<script lang="ts">
  // The bar above the open document: the list toggle, where the document stands (only here / not committed /
  // in the repository), how the sheet is shown, focus mode, the side panel, and the rarer actions in ⋯.
  import { draftOf } from './commit.ts';
  import { downloadDoc } from './download.ts';
  import { type Doc, isDirty } from './docs.svelte.ts';
  import Ico from './Ico.svelte';
  import { docUrl, KINDS } from './kinds.ts';
  import { fail, ui } from './ui.svelte.ts';

  interface Props { doc: Doc }
  let { doc }: Props = $props();

  const dirty = $derived(isDirty(doc));
  const draft = $derived(draftOf(doc));
  // only a committed, published document is on the site (the build may not have caught up with the last commit yet)
  const live = $derived(doc.path && doc.baseText !== null && !draftOf({ ...doc, text: doc.baseText }) ? docUrl(doc) : null);
  const standing = $derived(
    !doc.path
      ? { cls: 'warn', text: '只在本地', hint: `${KINDS[doc.kind].one}还没提交过，现在只存在这个浏览器里` }
      : dirty
        ? { cls: 'warn', text: '未提交', hint: '修改都存在这个浏览器里，提交后才会到博客上' }
        : { cls: 'ok', text: '已提交', hint: '和博客的仓库里一样' },
  );

  let menu = $state(false);
  let box = $state<HTMLElement>();
  $effect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => box && !box.contains(e.target as Node) && (menu = false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  });

  const views = [
    ['edit', 'pen', '写作'],
    ['split', 'split', '对照'],
    ['preview', 'eye', '预览'],
  ] as const;
</script>

<div class="st-docbar">
  <button type="button" class="st-icon st-side-toggle" onclick={() => (matchMedia('(max-width: 760px)').matches ? (ui.drawer = true) : (ui.sidebar = !ui.sidebar))}
    title={ui.sidebar ? '收起列表（⌘\\）' : '展开列表（⌘\\）'} aria-label="文章列表"><Ico name="sidebar" small /></button>
  <div class="st-docstate">
    <span class={['st-badge', standing.cls]} title={standing.hint}>{standing.text}</span>
    {#if draft}<span class="st-badge" title="草稿不会出现在博客上；提交时可以直接发布">草稿</span>{/if}
  </div>
  <span class="grow"></span>
  <div class="st-seg" role="radiogroup" aria-label="显示方式">
    {#each views as [v, icon, label] (v)}
      <button type="button" role="radio" aria-checked={ui.view === v} class:on={ui.view === v} onclick={() => (ui.view = v)} title={label}><Ico name={icon} small /><span>{label}</span></button>
    {/each}
  </div>
  <button type="button" class="st-btn ghost" onclick={() => (ui.focus = true)} title="专注写作：只留正文，其他段落淡出（⌘.）"><Ico name="focus" small /><span>专注</span></button>
  <button type="button" class={['st-btn', 'ghost', ui.props && 'on']} onclick={() => (ui.props = !ui.props)} aria-pressed={ui.props} title="标题、日期、分类、标签、封面，以及大纲"><Ico name="panel" small /><span>属性</span></button>
  <div class="st-menu-wrap" bind:this={box}>
    <button type="button" class="st-icon" onclick={() => (menu = !menu)} aria-expanded={menu} aria-label="更多" title="更多"><Ico name="more" /></button>
    {#if menu}
      <div class="st-menu right" role="menu">
        {#if live}<a role="menuitem" href={live} target="_blank" rel="noopener" onclick={() => (menu = false)}><Ico name="external" small />在博客上查看</a>{/if}
        <button type="button" role="menuitem" onclick={() => { menu = false; downloadDoc(doc).catch((err) => fail(err, '下载失败')); }}><Ico name="download" small />下载 Markdown{doc.assets.length ? '（含图片）' : ''}</button>
        <button type="button" role="menuitem" onclick={() => { menu = false; ui.shortcuts = true; }}><Ico name="keyboard" small />快捷键<small>⌘/</small></button>
      </div>
    {/if}
  </div>
</div>
