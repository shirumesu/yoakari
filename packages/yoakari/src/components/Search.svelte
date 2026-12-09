<script lang="ts">
  // Search dialog backed by the Pagefind index written at build time (dist/pagefind/). A modal <dialog>: the page
  // behind can't be focused or scrolled, Esc closes it and focus goes back to where it was.
  import { navigate } from 'astro:transitions/client';

  interface Props { base: string }
  let { base }: Props = $props();

  type Hit = { url: string; title: string; excerpt: string };
  type Pagefind = { search: (q: string) => Promise<{ results: Array<{ data: () => Promise<{ url: string; meta: { title?: string }; excerpt: string }> }> }> };

  let dialog = $state<HTMLDialogElement>();
  let input = $state<HTMLInputElement>();
  let list = $state<HTMLUListElement>();
  /** The words searched for: what is in the box once typing has settled. */
  let query = $state('');
  let hits = $state<Hit[]>([]);
  /** The result Enter opens (↑ / ↓ move it). */
  let active = $state(0);
  let status = $state<'idle' | 'loading' | 'ready' | 'missing'>('idle');
  let pagefind: Pagefind | undefined;
  let seq = 0;
  let timer = 0;

  async function load() {
    if (status !== 'idle') return;
    status = 'loading';
    try {
      pagefind = (await import(/* @vite-ignore */ `${base}pagefind/pagefind.js`)) as Pagefind;
      status = 'ready';
      if (query.trim()) run(query);
    } catch (err) {
      // The index only exists after `astro build`; the dialog says so instead of showing an empty list.
      console.error('yoakari: could not load the search index', err);
      status = 'missing';
    }
  }

  /** Searches `q` and shows its results, unless a later search (or closing the box) has overtaken it. */
  async function run(q: string) {
    const mine = ++seq;
    if (!pagefind || !q.trim()) {
      hits = [];
      return;
    }
    const res = await pagefind.search(q);
    const data = await Promise.all(res.results.slice(0, 8).map((r) => r.data()));
    if (mine !== seq) return;
    hits = data.map((d) => ({ url: d.url, title: d.meta.title ?? d.url, excerpt: d.excerpt }));
    active = 0;
  }
  /** Runs the search for what is in the box now, if typing hasn't settled into `query` yet. */
  async function settle() {
    const q = input!.value;
    if (q === query) return;
    clearTimeout(timer);
    query = q;
    await run(q);
  }

  /** Searches once the visitor pauses; an input method's unfinished pinyin / kana is not searched. */
  function typed(e: Event) {
    if ((e as InputEvent).isComposing) return;
    const q = (e.currentTarget as HTMLInputElement).value;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      query = q;
      run(q);
    }, 120);
  }

  export function show() {
    if (!dialog || dialog.open) return;
    clearTimeout(timer);
    seq++; // a search still running from the last time the box was open doesn't fill this one
    query = '';
    hits = [];
    input!.value = '';
    dialog.showModal();
    load();
  }
  function close() {
    dialog?.close();
  }
  function go(url: string) {
    close();
    navigate(url);
  }

  async function onKey(e: KeyboardEvent) {
    // keyCode 229: the key an input method is still using (Safari sends the Enter that picks a word this way)
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      list?.querySelector(`#yk-hit-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Enter right after typing opens a result of what was typed, not of the words before the last keystrokes
      await settle();
      if (hits[active]) go(hits[active].url);
    }
  }

  $effect(() => {
    const onOpen = () => show();
    const onKeydown = (e: KeyboardEvent) => {
      const t = document.activeElement?.tagName ?? '';
      if (e.key === '/' && !dialog?.open && !/INPUT|TEXTAREA|SELECT/.test(t) && !(document.activeElement as HTMLElement | null)?.isContentEditable) {
        e.preventDefault();
        show();
      }
    };
    // the index starts loading as soon as the visitor heads for the search button
    const warm = (e: Event) => {
      if ((e.target as Element).closest?.('[data-yk-open="search"]')) load();
    };
    document.addEventListener('yoakari:search', onOpen);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);
    document.addEventListener('astro:before-swap', close);
    return () => {
      document.removeEventListener('yoakari:search', onOpen);
      document.removeEventListener('keydown', onKeydown);
      document.removeEventListener('pointerover', warm);
      document.removeEventListener('focusin', warm);
      document.removeEventListener('astro:before-swap', close);
    };
  });
</script>

<!-- the dialog covers the window; a click on it outside the box (on the dimmed page) closes it -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog class="search-dlg" aria-label="搜索文章" bind:this={dialog} onclick={(e) => { if (e.target === e.currentTarget) close(); }}>
  <div class="search-box">
    <div class="search-input">
      <svg class="i" aria-hidden="true"><use href="#i-search" /></svg>
      <label class="sr" for="yk-q">搜索</label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="yk-q" type="search" placeholder="搜索文章…" autocomplete="off" autofocus bind:this={input}
        role="combobox" aria-expanded={hits.length > 0} aria-controls="yk-results" aria-autocomplete="list"
        aria-activedescendant={hits.length ? `yk-hit-${active}` : undefined}
        oninput={typed} oncompositionend={typed} onkeydown={onKey} />
      <button class="search-close" type="button" aria-label="关闭搜索" onclick={close}><kbd>Esc</kbd><span>取消</span></button>
    </div>
    <ul class="results" id="yk-results" role="listbox" aria-label="搜索结果" bind:this={list}>
      {#if status === 'missing'}
        <li class="empty">{import.meta.env.DEV ? '开发模式下没有搜索索引，运行 astro build 后才能搜索' : '搜索索引加载失败，请稍后刷新再试'}</li>
      {:else if !query.trim()}
        <li class="empty">{status === 'loading' ? '正在载入索引…' : '输入关键词，搜文章的标题、标签和正文'}<span class="keys">↑ ↓ 选择 · 回车打开</span></li>
      {:else if status === 'loading'}
        <li class="empty">正在载入索引…</li>
      {:else if hits.length === 0}
        <li class="empty">没有找到「{query}」，换个词试试</li>
      {:else}
        {#each hits as hit, i (hit.url)}
          <li id={`yk-hit-${i}`} role="option" aria-selected={i === active}>
            <a href={hit.url} class:on={i === active} onclick={close} onpointermove={() => (active = i)}><b>{hit.title}</b><small>{@html hit.excerpt}</small></a>
          </li>
        {/each}
      {/if}
    </ul>
  </div>
</dialog>
