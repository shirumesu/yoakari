<script lang="ts">
  // The preview pane: the document rendered with the site's Markdown plugins and its prose styles, headed
  // like its page (a post's title, date, category, tags; a page's chip and title; a moment's date, with its
  // pictures in a grid under the text), kept level with the editor.
  import { initProse } from '../../client/prose.ts';
  import { assetUrl, assetVersion, type Doc } from './docs.svelte.ts';
  import { site } from './env.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { isExternal } from './names.ts';
  // the Markdown pipeline (unified, KaTeX, Shiki…) is the heaviest part of the studio: loaded with the first preview
  let pipeline: Promise<typeof import('./preview.ts')> | undefined;
  import { fail } from './ui.svelte.ts';

  interface Props { doc: Doc; scrollLine: number }
  let { doc, scrollLine }: Props = $props();

  let html = $state('');
  let error = $state('');
  let scroller = $state<HTMLElement>();
  let paper = $state<HTMLElement>();

  const parts = $derived(split(doc.text));
  const fields = $derived(tryRead(parts.fm).fields ?? {});
  const title = $derived(typeof fields.title === 'string' ? fields.title : '');
  const day = (v: unknown, time = false) => {
    const d = v ? new Date(String(v)) : null;
    return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat('sv-SE', { timeZone: site.timezone, dateStyle: 'short', ...(time ? { timeStyle: 'short' } : {}) }).format(d) : '';
  };
  const date = $derived(day(fields.published, doc.kind === 'moments'));
  const updated = $derived(day(fields.updated));
  const tags = $derived(Array.isArray(fields.tags) ? fields.tags.map(String) : []);
  /** A picture of the document: a file next to it, or a URL / site path as written. */
  const imageUrl = (src: string) => {
    assetVersion.n;
    return isExternal(src) ? src : assetUrl(doc, src.replace(/^\.\//, ''), (err) => fail(err, `读取图片 ${src} 失败`)) ?? '';
  };
  const cover = $derived(doc.kind === 'posts' && typeof fields.image === 'string' && fields.image ? imageUrl(fields.image) : '');
  const grid = $derived(doc.kind === 'moments' && Array.isArray(fields.images) ? fields.images.map((v) => imageUrl(String(v))) : []);

  // re-render shortly after typing stops (and when a committed image has finished downloading)
  $effect(() => {
    const body = parts.body;
    assetVersion.n;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const { render } = await (pipeline ??= import('./preview.ts'));
        const out = await render(body, (name) => assetUrl(doc, name, (err) => fail(err, `读取图片 ${name} 失败`)));
        if (stale) return;
        html = out;
        error = '';
      } catch (err) {
        if (stale) return;
        error = (err as Error).message;
        console.error('yoakari studio: preview failed', err);
      }
    }, html ? 160 : 0);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  });

  // Mermaid diagrams after each render; the library is only downloaded when a post has one
  $effect(() => {
    html;
    const dark = document.documentElement.dataset.dark === '1';
    const blocks = [...(paper?.querySelectorAll<HTMLElement>('pre.mermaid') ?? [])];
    if (!blocks.length) return;
    import('mermaid').then(async ({ default: m }) => {
      m.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', fontFamily: 'inherit' });
      const live = blocks.filter((b) => b.isConnected);
      await m.run({ nodes: live });
      for (const b of live) b.dataset.done = '';
    }).catch((err) => {
      for (const b of blocks) b.dataset.error = (err as Error).message;
      console.error('yoakari studio: mermaid failed', err);
    });
  });

  // tabs, footnote popovers, the lightbox and click-to-load videos, as on the site; rewired after each render
  $effect(() => {
    html;
    if (paper) return initProse(paper);
  });

  // keep the block the editor shows at the top in view
  $effect(() => {
    const line = scrollLine;
    if (!scroller || !paper) return;
    html;
    let best: HTMLElement | undefined;
    for (const el of paper.querySelectorAll<HTMLElement>('[data-line]')) {
      if (Number(el.dataset.line) <= line) best = el;
      else break;
    }
    if (line <= 1 || !best) return void scroller.scrollTo({ top: 0 });
    scroller.scrollTo({ top: best.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 16 });
  });
</script>

<div class="st-preview" bind:this={scroller}>
  <article class={['st-paper', doc.kind === 'moments' && 'moment']}>
    {#if cover}<div class="st-cover" style={`background-image:url(${JSON.stringify(cover)})`}></div>{/if}
    <header class="st-post-head">
      {#if doc.kind === 'moments'}
        <div class="meta">
          {#if date}<span><Ico name="clock" small />{date}</span>{/if}
          {#if fields.pinned === true}<span class="st-badge">置顶</span>{/if}
          {#if fields.draft === true}<span class="st-badge">草稿</span>{/if}
        </div>
      {:else}
        {@const chip = doc.kind === 'pages' ? fields.chip : fields.category}
        {#if typeof chip === 'string' && chip}<span class="chip">{chip}</span>{/if}
        <h1>{title || '（还没有标题）'}</h1>
        <div class="meta">
          {#if doc.kind === 'posts' && date}<span><Ico name="calendar" small />{date}</span>{/if}
          {#if updated}<span><Ico name="history" small />更新于 {updated}</span>{/if}
          {#if fields.draft === true}<span class="st-badge">草稿</span>{/if}
          {#if typeof fields.series === 'string' && fields.series}<span><Ico name="layers" small />{fields.series}</span>{/if}
          {#each tags as t (t)}<span><Ico name="tag" small />{t}</span>{/each}
        </div>
      {/if}
    </header>
    {#if error}<p class="st-err">预览出错：{error}</p>{/if}
    <div class="prose" lang={typeof fields.lang === 'string' ? fields.lang : undefined} bind:this={paper}>{@html html}</div>
    {#if grid.length}
      <div class={['st-moment-grid', grid.length === 1 && 'one']}>
        {#each grid as u, i (i)}<span style={u ? `background-image:url(${JSON.stringify(u)})` : ''}></span>{/each}
      </div>
    {/if}
  </article>
</div>
