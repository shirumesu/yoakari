<script lang="ts">
  // 封面与图片 of a post: the cover (one of its pictures, an upload, or a URL) and the pictures in its folder.
  import { addAsset, assetUrl, assetVersion, type Doc, removeAsset, restoreAsset } from './docs.svelte.ts';
  import type { Fields } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { isExternal, isImageName } from './names.ts';
  import { fail, toast } from './ui.svelte.ts';

  interface Props { doc: Doc; f: Fields; set: (key: string, value: unknown) => void }
  let { doc, f, set }: Props = $props();

  const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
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

<div class="fld"><span>文件夹里的图片</span><small>{doc.folder ? '粘贴或拖进正文的图片都放在这篇文章的文件夹里' : '单文件文章没有自己的文件夹'}</small></div>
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
