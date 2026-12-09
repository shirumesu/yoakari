<script lang="ts">
  // The parts of the 属性 panel only posts have: category, series, tags, cover, timeliness, comments,
  // language, and the pictures in the post's folder.
  import { addAsset, assetUrl, assetVersion, type Doc, removeAsset, restoreAsset } from './docs.svelte.ts';
  import { site } from './env.ts';
  import type { Fields } from './frontmatter.ts';
  import { split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { isExternal, isImageName } from './names.ts';
  import { fail, repo, toast } from './ui.svelte.ts';

  interface Props { doc: Doc; f: Fields; set: (key: string, value: unknown) => void }
  let { doc, f, set }: Props = $props();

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
    const t = tagInput.trim().replace(/,$/, '');
    tagInput = '';
    if (t && !tags.includes(t)) set('tags', [...tags, t]);
  }
  function tagKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      addTag();
    } else if (e.key === 'Backspace' && !tagInput && tags.length) set('tags', tags.slice(0, -1));
  }

  /* cover and images */
  const images = $derived(doc.assets.filter((a) => isImageName(a.name)));
  const coverValue = $derived(str(f.image));
  const coverLocal = $derived(coverValue && !isExternal(coverValue) ? coverValue.replace(/^\.\//, '') : '');
  const thumb = (name: string) => {
    assetVersion.n;
    return assetUrl(doc, name, (err) => fail(err, `读取图片 ${name} 失败`));
  };
  let coverPicker = $state<HTMLInputElement>();
  function uploadCover(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const ext = file.name.match(/\.\w+$/)?.[0] ?? '.png';
      const name = addAsset(doc, file, `cover${ext.toLowerCase()}`);
      set('image', `./${name}`);
    } catch (err) {
      fail(err, '没能加入封面');
    }
  }
  const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  async function copyMd(name: string) {
    await navigator.clipboard.writeText(`![](./${encodeURI(name)})`);
    toast('已复制图片的 Markdown，粘贴到正文里即可');
  }
</script>

<label class="fld">
  <span>分类</span>
  <input value={str(f.category)} oninput={(e) => set('category', e.currentTarget.value)} list="st-cats" placeholder="只填一个，比如 技术" />
  <datalist id="st-cats">{#each allCats as c (c)}<option value={c}></option>{/each}</datalist>
</label>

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

<div class="fld">
  <span>标签</span>
  <div class="st-tags">
    {#each tags as t (t)}<span class="tag">{t}<button type="button" onclick={() => set('tags', tags.filter((x) => x !== t))} aria-label={`去掉 ${t}`}><Ico name="close" small /></button></span>{/each}
    <input bind:value={tagInput} onkeydown={tagKey} onblur={addTag} list="st-tags" placeholder={tags.length ? '' : '回车添加'} />
    <datalist id="st-tags">{#each allTags.filter((t) => !tags.includes(t)) as t (t)}<option value={t}></option>{/each}</datalist>
  </div>
</div>

<div class="fld">
  <span>封面</span>
  <div class="st-cover-pick">
    {#if coverValue}
      {@const url = coverLocal ? thumb(coverLocal) : coverValue}
      <div class="thumb" style={url ? `background-image:url(${JSON.stringify(url)})` : ''}></div>
    {:else}
      <div class="thumb empty">没有封面，用渐变</div>
    {/if}
    <div class="col">
      <select value={coverLocal} onchange={(e) => set('image', e.currentTarget.value ? `./${e.currentTarget.value}` : '')}>
        <option value="">{coverValue && !coverLocal ? '（网址）' : '不用封面'}</option>
        {#each images.filter((a) => a.state !== 'deleted') as a (a.name)}<option value={a.name}>{a.name}</option>{/each}
      </select>
      <button type="button" class="st-btn" onclick={() => coverPicker?.click()} disabled={!doc.folder}><Ico name="image" small />上传封面</button>
      <input type="file" accept="image/*" hidden bind:this={coverPicker} onchange={uploadCover} />
    </div>
  </div>
  <input value={coverLocal ? '' : coverValue} oninput={(e) => set('image', e.currentTarget.value)} placeholder="或者填图片网址 / 站内路径" />
</div>

<div class="fld switches stack">
  <label class="st-switch hinted"><input type="checkbox" checked={f.timely === true} onchange={(e) => set('timely', e.currentTarget.checked || undefined)} /><span></span><b>有时效性</b><small>超过 {site.outdatedAfter} 天没更新时，文首提醒可能过时</small></label>
  <!-- off by default: the site's comments live on the moments page -->
  <label class="st-switch hinted"><input type="checkbox" checked={f.comments === true} onchange={(e) => set('comments', e.currentTarget.checked || undefined)} /><span></span><b>开启评论</b><small>默认关闭，评论集中在动态页{site.waline ? '' : '（站点还没配置 Waline）'}</small></label>
</div>

<label class="fld"><span>语言</span><input value={str(f.lang)} oninput={(e) => set('lang', e.currentTarget.value || undefined)} placeholder={`默认 ${site.lang}`} /></label>

<h3>图片 <small>{doc.folder ? '粘贴或拖进正文就会放进这篇文章的文件夹' : '单文件文章没有自己的文件夹'}</small></h3>
{#if doc.assets.length}
  <ul class="st-assets">
    {#each doc.assets as a (a.name)}
      {@const url = isImageName(a.name) && a.state !== 'deleted' ? thumb(a.name) : undefined}
      <li class:deleted={a.state === 'deleted'}>
        <span class="thumb" style={url ? `background-image:url(${JSON.stringify(url)})` : ''}></span>
        <span class="name">{a.name}<small>{kb(a.size)}{a.state === 'added' ? ' · 新加' : a.state === 'deleted' ? ' · 将删除' : ''}</small></span>
        {#if a.state === 'deleted'}
          <button type="button" class="st-icon tiny" onclick={() => restoreAsset(doc, a.name)} title="不删了"><Ico name="undo" small /></button>
        {:else}
          <button type="button" class="st-icon tiny" onclick={() => copyMd(a.name)} title="复制 Markdown"><Ico name="copy" small /></button>
          <button type="button" class="st-icon tiny" onclick={() => removeAsset(doc, a.name)} title="删除"><Ico name="trash" small /></button>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
  <p class="st-muted">还没有图片</p>
{/if}
