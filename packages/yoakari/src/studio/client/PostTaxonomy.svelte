<script lang="ts">
  // 分类与标签 of a post: category, series (and its order) and tags, offering the ones the site already uses.
  import type { Fields } from './frontmatter.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { repo } from './ui.svelte.ts';

  interface Props { f: Fields; set: (key: string, value: unknown) => void }
  let { f, set }: Props = $props();

  const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /* tags, categories and series already used on the site */
  const posts = $derived(repo.docs.filter((p) => p.kind === 'posts').map((p) => tryRead(split(p.text).fm).fields ?? {}));
  const used = (key: string) => [...new Set(posts.map((p) => str(p[key])).filter(Boolean))].sort();
  const allTags = $derived([...new Set(posts.flatMap((p) => (Array.isArray(p.tags) ? p.tags.map(String) : [])))].sort());
  const allCats = $derived(used('category'));
  const allSeries = $derived(used('series'));
  const tags = $derived(Array.isArray(f.tags) ? f.tags.map(String) : []);
  let tagInput = $state('');
  function addTag() {
    const t = tagInput.trim().replace(/[,，]$/, '');
    tagInput = '';
    if (t && !tags.includes(t)) set('tags', [...tags, t]);
  }
  function tagKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      addTag();
    } else if (e.key === 'Backspace' && !tagInput && tags.length) set('tags', tags.slice(0, -1));
  }
</script>

<label class="fld">
  <span>分类</span>
  <input value={str(f.category)} oninput={(e) => set('category', e.currentTarget.value)} list="st-cats" placeholder="只填一个，比如 技术" />
  <datalist id="st-cats">{#each allCats as c (c)}<option value={c}></option>{/each}</datalist>
</label>

<div class="fld">
  <span>标签</span>
  <div class="st-tags">
    {#each tags as t (t)}<span class="tag">{t}<button type="button" onclick={() => set('tags', tags.filter((x) => x !== t))} aria-label={`去掉 ${t}`}><Ico name="close" small /></button></span>{/each}
    <input bind:value={tagInput} onkeydown={tagKey} onblur={addTag} list="st-tags" placeholder={tags.length ? '' : '输入后回车添加'} />
    <datalist id="st-tags">{#each allTags.filter((t) => !tags.includes(t)) as t (t)}<option value={t}></option>{/each}</datalist>
  </div>
</div>

<label class="fld">
  <span>系列</span>
  <input value={str(f.series)} oninput={(e) => set('series', e.currentTarget.value || undefined)} list="st-series" placeholder="同一系列的文章互相链接" />
  <datalist id="st-series">{#each allSeries as s (s)}<option value={s}></option>{/each}</datalist>
</label>
{#if f.series}
  <label class="fld">
    <span>系列内顺序</span>
    <input type="number" step="1" value={typeof f.seriesOrder === 'number' ? f.seriesOrder : ''} placeholder="不填就按发布时间排在有序号的后面"
      oninput={(e) => set('seriesOrder', e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
  </label>
{/if}
