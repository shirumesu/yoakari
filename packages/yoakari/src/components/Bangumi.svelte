<script lang="ts">
  import { onMount } from 'svelte';
  import { tabFromKey } from '../client/tabs.ts';
  import { collectionsUrl, type Item, type Kind, type Page, trim } from '../utils/bangumi.ts';
  // The author's Bangumi collections. The latest few of each type come from the build (`snapshot`) and show
  // at once; the browser then reads the whole of the open tab from the public bgm.tv API (v0).
  interface Props { api: string; user: string; types: Kind[]; subjectUrl: string; profile: string; snapshot: Partial<Record<Kind, Page>> }
  let { api, user, types, subjectUrl, profile, snapshot }: Props = $props();

  const KIND: Record<Kind, { label: string; verb: string; unit: string }> = {
    anime: { label: '动画', verb: '看', unit: '话' },
    book: { label: '书籍', verb: '读', unit: '卷' },
    game: { label: '游戏', verb: '玩', unit: '' },
    music: { label: '音乐', verb: '听', unit: '首' },
    real: { label: '三次元', verb: '看', unit: '集' },
  };
  // bgm collection types: 1 wish, 2 done, 3 doing, 4 on hold, 5 dropped
  const ORDER = [3, 2, 1, 4, 5] as const;
  const statusLabel = (kind: Kind, s: number) =>
    ({ 1: `想${KIND[kind].verb}`, 2: `${KIND[kind].verb}过`, 3: `在${KIND[kind].verb}`, 4: '搁置', 5: '抛弃' })[s]!;

  const PAGE = 100;
  const STEP = 30;

  const fromSnapshot = <T,>(f: (p: Page) => T) =>
    Object.fromEntries(Object.entries(snapshot).map(([k, p]) => [k, f(p)])) as Partial<Record<Kind, T>>;
  let counts = $state(fromSnapshot((p) => p.total));
  let lists = $state(fromSnapshot((p) => p.data));
  /** Kinds whose list holds every item (the others only their latest few). */
  let full = $state<Partial<Record<Kind, boolean>>>(fromSnapshot((p) => p.data.length >= p.total));
  let errors = $state<Partial<Record<Kind, string>>>({});
  let active = $state<Kind>(types.find((k) => counts[k]) ?? types[0]);
  let status = $state<number>(0);
  /** The visitor picked a status on this tab: don't move it when more items arrive. */
  let chosen = false;
  let shown = $state(STEP);

  async function page(kind: Kind, limit: number, offset: number): Promise<Page> {
    const res = await fetch(collectionsUrl(api, user, kind, limit, offset));
    if (!res.ok) throw new Error(`Bangumi 返回 ${res.status}${res.status === 404 ? '（用户不存在？）' : ''}`);
    return trim(await res.json());
  }

  /** Open on what is being watched now, if anything (once, before the visitor picks a status, and only while the
   *  tab shows nothing yet: a list on screen doesn't change its filter under the visitor when more items arrive). */
  function openOn(kind: Kind) {
    if (chosen || kind !== active) return;
    status = lists[kind]?.some((i) => i.type === 3) ? 3 : 0;
  }

  const loading = new Set<Kind>();
  async function loadAll(kind: Kind) {
    if (full[kind] || loading.has(kind)) return;
    loading.add(kind);
    errors[kind] = undefined;
    try {
      // the first page shows as soon as it is here; the rest follows
      const first = await page(kind, PAGE, 0);
      counts[kind] = first.total;
      if ((lists[kind]?.length ?? 0) < first.data.length) {
        const blank = lists[kind] === undefined;
        lists[kind] = first.data;
        if (blank) openOn(kind);
      }
      const rest = await Promise.all(
        Array.from({ length: Math.ceil(first.total / PAGE) - 1 }, (_, i) => page(kind, PAGE, (i + 1) * PAGE)),
      );
      lists[kind] = [first, ...rest].flatMap((p) => p.data);
      full[kind] = true;
    } catch (err) {
      console.error('yoakari: Bangumi request failed', err);
      errors[kind] = err instanceof Error ? err.message : String(err);
    } finally {
      loading.delete(kind);
    }
  }

  function pick(kind: Kind) {
    active = kind;
    chosen = false;
    shown = STEP;
    openOn(kind);
    loadAll(kind);
  }

  onMount(() => {
    pick(active);
    // tab counts for what the build could not read
    for (const k of types) if (counts[k] === undefined && k !== active) loadAll(k);
  });

  const list = $derived(lists[active] ?? []);
  const error = $derived(errors[active]);
  const byStatus = $derived(Object.fromEntries(ORDER.map((s) => [s, list.filter((i) => i.type === s).length])) as Record<number, number>);
  const filtered = $derived(status ? list.filter((i) => i.type === status) : list);
  const visibleTypes = $derived(types.filter((k) => counts[k] !== 0 || k === active));
  /** Arrow keys, Home and End move along the tabs (focus moves with the selection). */
  function onTabKey(e: KeyboardEvent) {
    const tab = e.currentTarget as HTMLElement;
    const next = tabFromKey(e, [...tab.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')], tab);
    if (!next) return;
    next.click();
    next.focus();
  }
  const choose = (s: number) => {
    status = s;
    chosen = true;
    shown = STEP;
  };

  const yearOf = (d: string | null) => (d ? d.slice(0, 4) : '');
  const sizeOf = (kind: Kind, i: Item) => {
    const n = kind === 'book' ? i.subject.volumes : i.subject.eps;
    return n && KIND[kind].unit ? `${n} ${KIND[kind].unit}` : '';
  };
  const progressOf = (kind: Kind, i: Item) => {
    const total = kind === 'book' ? i.subject.volumes : i.subject.eps;
    const done = kind === 'book' ? i.vol_status : i.ep_status;
    return total ? Math.min(1, done / total) : 0;
  };
</script>

<div class="bgm">
  <div class="bgm-tabs" role="tablist" aria-label="条目类型">
    {#each visibleTypes as kind (kind)}
      <button type="button" role="tab" aria-selected={active === kind} tabindex={active === kind ? 0 : -1} class:on={active === kind} onclick={() => pick(kind)} onkeydown={onTabKey}>
        {KIND[kind].label}{#if counts[kind] !== undefined}<small>{counts[kind]}</small>{/if}
      </button>
    {/each}
    <a class="bgm-profile" href={profile} target="_blank" rel="noopener">Bangumi 主页 ↗</a>
  </div>

  {#if error}
    <div class="card bgm-note" role="alert">
      <p>没能从 Bangumi 读到{lists[active] ? '全部' : ''}收藏：{error}</p>
      <button type="button" class="bgm-retry" onclick={() => loadAll(active)}>重试</button>
    </div>
  {/if}
  {#if !lists[active]}
    {#if !error}
      <div class="bgm-grid" aria-busy="true" aria-label="正在读取">
        {#each Array(8) as _, i (i)}<div class="card bgm-card skeleton"><span class="bgm-cover"></span><span class="bgm-body"><span class="bar"></span><span class="bar short"></span></span></div>{/each}
      </div>
    {/if}
  {:else}
    <div class="bgm-filter" role="group" aria-label="收藏状态">
      <button type="button" class:on={status === 0} aria-pressed={status === 0} onclick={() => choose(0)}>全部<small>{counts[active] ?? list.length}</small></button>
      {#each ORDER.filter((s) => byStatus[s]) as s (s)}
        <button type="button" class:on={status === s} aria-pressed={status === s} onclick={() => choose(s)}>
          {statusLabel(active, s)}<small>{byStatus[s]}</small>
        </button>
      {/each}
      {#if !full[active] && !error}<span class="bgm-partial" aria-live="polite">先显示最近的 {list.length} 部，正在读取全部…</span>{/if}
    </div>

    {#if filtered.length === 0}
      <div class="card bgm-note"><p>这里还空着。</p></div>
    {:else}
      <ul class="bgm-grid">
        {#each filtered.slice(0, shown) as item, i (item.subject_id)}
          {@const title = item.subject.name_cn || item.subject.name}
          {@const sub = [yearOf(item.subject.date), sizeOf(active, item)].filter(Boolean).join(' · ')}
          <li style:--n={i % STEP}>
            <a class="card bgm-card" href={`${subjectUrl}${item.subject_id}`} target="_blank" rel="noopener" title={item.subject.name}>
              <span class="bgm-cover">
                {#if item.subject.images}
                  <img src={item.subject.images.common} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
                {/if}
                {#if !status}<span class="bgm-state">{statusLabel(active, item.type)}</span>{/if}
                {#if item.rate}<span class="bgm-rate" aria-label={`我的评分 ${item.rate}`}><svg class="i s" aria-hidden="true"><use href="#i-star" /></svg>{item.rate}</span>{/if}
              </span>
              <span class="bgm-body">
                <span class="bgm-name">{title}</span>
                {#if sub}<span class="bgm-sub">{sub}</span>{/if}
                {#if item.type === 3 && progressOf(active, item)}
                  <span class="bgm-progress" style={`--p:${progressOf(active, item)}`} aria-label="进度"></span>
                {/if}
                {#if item.comment}<span class="bgm-comment">{item.comment}</span>{/if}
              </span>
            </a>
          </li>
        {/each}
      </ul>
      {#if filtered.length > shown}
        <button type="button" class="bgm-more" onclick={() => (shown += STEP)}>再看 {Math.min(STEP, filtered.length - shown)} 部 · 还剩 {filtered.length - shown}</button>
      {/if}
    {/if}
  {/if}
</div>
