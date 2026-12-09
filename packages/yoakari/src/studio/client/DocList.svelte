<script lang="ts">
  // Left column: one kind of document (posts, moments or pages) in the repository (signed in) and the ones
  // that only exist in this browser.
  import { signedIn } from './account.svelte.ts';
  import { createMoment, docs, isDirty, openRepo, select } from './docs.svelte.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { type Kind, KINDS, shownKinds, titleOf } from './kinds.ts';
  import { fail, loadRepo, repo, ui } from './ui.svelte.ts';

  let q = $state('');
  const kind = $derived(ui.kind);
  const label = $derived(KINDS[kind].label);

  type Row = { key: string; title: string; date: string; draft: boolean; pinned: boolean; dirty: boolean; open: () => void };

  const meta = (text: string) => {
    const f = tryRead(split(text).fm).fields ?? {};
    const d = f.published ? new Date(String(f.published)) : null;
    return { date: d && !Number.isNaN(d.getTime()) ? d : null, draft: f.draft === true, pinned: f.pinned === true };
  };
  const fmt = (d: Date | null) => (d ? d.toLocaleDateString('sv-SE') : '');
  const match = (r: { title: string }) => !q.trim() || r.title.toLowerCase().includes(q.trim().toLowerCase());

  const local = $derived(
    Object.values(docs.all)
      .filter((d) => d.kind === kind && !d.path)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((d): Row => ({ key: d.key, title: titleOf(d), date: '', draft: meta(d.text).draft, pinned: false, dirty: true, open: () => select(d.key) }))
      .filter(match),
  );

  // posts and moments newest first; pages (no date) by title
  const remote = $derived(
    repo.docs
      .filter((p) => p.kind === kind)
      .map((p) => {
        const key = `repo:${p.path}`;
        const mine = docs.all[key];
        const m = meta(mine?.text ?? p.text);
        const row: Row = { key, title: titleOf(mine ?? p), date: fmt(m.date), draft: m.draft, pinned: m.pinned, dirty: mine ? isDirty(mine) : false, open: () => openRepo(p) };
        return { row, at: m.date?.getTime() ?? 0 };
      })
      .sort((a, b) => (kind === 'pages' ? a.row.title.localeCompare(b.row.title, 'zh') : b.at - a.at))
      .map((x) => x.row)
      .filter(match),
  );

  // repository documents edited earlier but not in the list (signed out, or deleted in the repository meanwhile)
  const orphans = $derived(
    Object.values(docs.all)
      .filter((d) => d.kind === kind && d.path && !repo.docs.some((p) => p.path === d.path) && isDirty(d))
      .map((d): Row => ({ key: d.key, title: titleOf(d), date: '', draft: false, pinned: false, dirty: true, open: () => select(d.key) }))
      .filter(match),
  );

  function create() {
    if (kind === 'moments') createMoment();
    else ui.newDoc = true;
  }

  function importFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    // the new-document dialog picks the file up and asks for the name
    ui.importing = file;
    ui.newDoc = true;
  }

  function setKind(k: Kind) {
    ui.kind = k;
    q = '';
  }

  const empty: Record<Kind, string> = {
    posts: '这里还空着。新建一篇，或者登录后编辑博客里已有的文章。',
    moments: '还没有动态。点 + 写一条，几句话、几张图片都行。',
    pages: '还没有页面。像「关于」「现在」这样单独的一页，点 + 新建。',
  };
</script>

{#snippet list(rows: Row[])}
  <ul>
    {#each rows as r (r.key)}
      <li>
        <button type="button" class:on={docs.current === r.key} onclick={r.open}>
          <span class="t">{r.title}</span>
          <span class="m">
            {#if r.dirty}<span class="st-dot" title="有没提交的修改"></span>{/if}
            {#if r.draft}<span class="st-badge">草稿</span>{/if}
            {#if r.pinned}<span class="st-badge">置顶</span>{/if}
            {r.date}
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

<aside class="st-side" aria-label={label}>
  <div class="st-kinds" role="group" aria-label="内容类型">
    {#each shownKinds as k (k)}
      <button type="button" class:on={kind === k} aria-pressed={kind === k} onclick={() => setKind(k)}>{KINDS[k].label}</button>
    {/each}
  </div>
  <div class="st-side-head">
    <input type="search" bind:value={q} placeholder={`找${label}…`} aria-label={kind === 'moments' ? '按内容筛选' : '按标题筛选'} />
    <button type="button" class="st-icon" onclick={create} title={kind === 'moments' ? '写一条动态' : `新建${label}`}><Ico name="plus" /></button>
    {#if kind !== 'moments'}
      <label class="st-icon" title="导入 Markdown 文件"><Ico name="file" /><input type="file" accept=".md,.mdx,.markdown,text/markdown" hidden onchange={importFile} /></label>
    {/if}
  </div>

  <div class="st-side-scroll">
    {#if local.length}
      <h2>只在这个浏览器里</h2>
      {@render list(local)}
    {/if}
    {#if orphans.length}
      <h2>还没提交的修改</h2>
      {@render list(orphans)}
    {/if}
    {#if signedIn()}
      <h2>
        博客里的{label}
        <button type="button" class="st-icon tiny" onclick={() => loadRepo().catch((err) => fail(err, '读取博客内容失败'))} title="重新读取" disabled={repo.status === 'loading'}><Ico name="refresh" small /></button>
      </h2>
      {#if repo.status === 'loading' && !repo.docs.length}<p class="st-muted">读取中…</p>
      {:else if repo.status === 'error'}<p class="st-err">{repo.error}</p>
      {:else if !remote.length}<p class="st-muted">{q ? `没有匹配的${label}` : `还没有${label}`}</p>
      {:else}{@render list(remote)}{/if}
    {:else if !local.length && !orphans.length}
      <p class="st-muted">{empty[kind]}</p>
    {/if}
  </div>
</aside>
