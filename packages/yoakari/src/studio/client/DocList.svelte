<script lang="ts">
  // The left column: one kind of document (posts, moments or pages): the ones only in this browser, edits not
  // committed yet, and (signed in) everything in the repository. On narrow screens it is a drawer.
  import { signedIn } from './account.svelte.ts';
  import { createMoment, docs, isDirty, openRepo, select } from './docs.svelte.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { type Kind, KINDS, shownKinds, titleOf } from './kinds.ts';
  import { fail, loadRepo, repo, ui } from './ui.svelte.ts';

  let q = $state('');
  let filter = $state<'all' | 'dirty' | 'draft'>('all');
  const kind = $derived(ui.kind);
  const label = $derived(KINDS[kind].label);

  type Row = { key: string; title: string; date: string; draft: boolean; pinned: boolean; dirty: boolean; local: boolean; open: () => void };

  const meta = (text: string) => {
    const f = tryRead(split(text).fm).fields ?? {};
    const d = f.published ? new Date(String(f.published)) : null;
    return { date: d && !Number.isNaN(d.getTime()) ? d : null, draft: f.draft === true, pinned: f.pinned === true };
  };
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString('sv-SE') : '');
  const keep = (r: Row) =>
    (!q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase())) && (filter === 'all' || (filter === 'dirty' ? r.dirty : r.draft));

  const local = $derived(
    Object.values(docs.all)
      .filter((d) => d.kind === kind && !d.path)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d): Row => ({ key: d.key, title: titleOf(d), date: '', draft: meta(d.text).draft, pinned: false, dirty: true, local: true, open: () => select(d.key) })),
  );

  // posts and moments newest first; pages (no date) by title
  const remote = $derived(
    repo.docs
      .filter((p) => p.kind === kind)
      .map((p) => {
        const key = `repo:${p.path}`;
        const mine = docs.all[key];
        const m = meta(mine?.text ?? p.text);
        const row: Row = { key, title: titleOf(mine ?? p), date: fmt(m.date), draft: m.draft, pinned: m.pinned, dirty: mine ? isDirty(mine) : false, local: false, open: () => openRepo(p) };
        return { row, at: m.date?.getTime() ?? 0 };
      })
      .sort((a, b) => (kind === 'pages' ? a.row.title.localeCompare(b.row.title, 'zh') : b.at - a.at))
      .map((x) => x.row),
  );

  // repository documents edited earlier but not in the list (signed out, or deleted in the repository meanwhile)
  const orphans = $derived(
    Object.values(docs.all)
      .filter((d) => d.kind === kind && d.path && !repo.docs.some((p) => p.path === d.path) && isDirty(d))
      .map((d): Row => ({ key: d.key, title: titleOf(d), date: '', draft: meta(d.text).draft, pinned: false, dirty: true, local: false, open: () => select(d.key) })),
  );
  const shown = $derived({ local: local.filter(keep), orphans: orphans.filter(keep), remote: remote.filter(keep) });
  const counts = $derived({ dirty: [...local, ...orphans, ...remote].filter((r) => r.dirty).length, draft: [...local, ...orphans, ...remote].filter((r) => r.draft).length });

  function create() {
    ui.drawer = false;
    if (kind === 'moments') createMoment();
    else ui.newDoc = true;
  }

  let mdPicker = $state<HTMLInputElement>();
  function importFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    // the new-document dialog picks the file up and asks for the name
    ui.importing = file;
    ui.newDoc = true;
    ui.drawer = false;
  }

  function setKind(k: Kind) {
    ui.kind = k;
    q = '';
  }

  const empty: Record<Kind, string> = {
    posts: '这里还空着。新建一篇，或者登录后编辑博客里已有的文章。',
    moments: '还没有动态。几句话、几张图片都行。',
    pages: '还没有页面。像「关于」「现在」这样单独的一页。',
  };
</script>

{#snippet list(rows: Row[])}
  <ul>
    {#each rows as r (r.key)}
      <li>
        <button type="button" class:on={docs.current === r.key} aria-current={docs.current === r.key ? 'true' : undefined} onclick={() => { r.open(); ui.drawer = false; }}>
          <span class="t">{r.title}</span>
          <span class="m">
            {#if r.dirty}<span class="st-dot" title={r.local ? '只在这个浏览器里' : '有没提交的修改'}></span>{/if}
            {#if r.draft}<span class="st-badge">草稿</span>{/if}
            {#if r.pinned}<span class="st-badge">置顶</span>{/if}
            {r.date}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

<aside class="st-side" aria-label={`${label}列表`}>
  <div class="st-kinds" role="tablist" aria-label="内容类型">
    {#each shownKinds as k (k)}
      <button type="button" role="tab" aria-selected={kind === k} class:on={kind === k} onclick={() => setKind(k)}>{KINDS[k].label}</button>
    {/each}
  </div>
  <div class="st-side-head">
    <button type="button" class="st-btn primary wide" onclick={create}><Ico name="plus" small />{kind === 'moments' ? '写一条动态' : `新建${label}`}</button>
    {#if kind !== 'moments'}
      <button type="button" class="st-icon" title="导入 Markdown 文件（.md）" aria-label="导入 Markdown 文件" onclick={() => mdPicker?.click()}><Ico name="file" /></button>
      <input type="file" accept=".md,.mdx,.markdown,text/markdown" hidden bind:this={mdPicker} onchange={importFile} />
    {/if}
  </div>
  <div class="st-side-search">
    <Ico name="search" small />
    <input type="search" bind:value={q} placeholder={kind === 'moments' ? '按内容找…' : '按标题找…'} aria-label={kind === 'moments' ? '按内容筛选' : '按标题筛选'} />
  </div>
  <div class="st-chips" role="radiogroup" aria-label="筛选">
    <button type="button" role="radio" aria-checked={filter === 'all'} class:on={filter === 'all'} onclick={() => (filter = 'all')}>全部</button>
    <button type="button" role="radio" aria-checked={filter === 'dirty'} class:on={filter === 'dirty'} onclick={() => (filter = 'dirty')}>未提交{#if counts.dirty}<small>{counts.dirty}</small>{/if}</button>
    {#if kind !== 'pages'}<button type="button" role="radio" aria-checked={filter === 'draft'} class:on={filter === 'draft'} onclick={() => (filter = 'draft')}>草稿{#if counts.draft}<small>{counts.draft}</small>{/if}</button>{/if}
  </div>

  <div class="st-side-scroll">
    {#if shown.local.length}
      <h2>只在这个浏览器里</h2>
      {@render list(shown.local)}
    {/if}
    {#if shown.orphans.length}
      <h2>还没提交的修改</h2>
      {@render list(shown.orphans)}
    {/if}
    {#if signedIn()}
      <h2>
        博客里的{label}
        <button type="button" class="st-icon tiny" onclick={() => loadRepo().catch((err) => fail(err, '读取博客内容失败'))} title="重新从仓库读取" aria-label="重新读取" disabled={repo.status === 'loading'}><Ico name="refresh" small /></button>
      </h2>
      {#if repo.status === 'loading' && !repo.docs.length}<p class="st-muted">读取中…</p>
      {:else if repo.status === 'error'}<p class="st-err">{repo.error}</p>
      {:else if !shown.remote.length}<p class="st-muted">{q || filter !== 'all' ? `没有符合条件的${label}` : `还没有${label}`}</p>
      {:else}{@render list(shown.remote)}{/if}
    {:else if !local.length && !orphans.length}
      <p class="st-muted">{empty[kind]}</p>
    {:else if !shown.local.length && !shown.orphans.length}
      <p class="st-muted">没有符合条件的{label}</p>
    {/if}
  </div>
</aside>
