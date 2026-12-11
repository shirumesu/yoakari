<script lang="ts">
  // 封面与图片 of a post: the cover (one of its pictures, an upload, or a URL) and the pictures in its folder.
  import { addAsset, assetUrl, assetVersion, type Doc, removeAsset, restoreAsset } from './docs.svelte.ts';
  import type { Fields } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { isExternal, isImageName } from './names.ts';
  import { fail, failHere } from './ui.svelte.ts';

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
  const coverUrl = $derived(coverValue ? (coverLocal ? thumb(coverLocal) : coverValue) : undefined);
  let coverPicker = $state<HTMLInputElement>();
  let over = $state(false);
  /** what happened to the last picture given as the cover, under the cover box (a failure, or pictures left over) */
  let coverNote = $state<{ text: string; bad: boolean } | null>(null);
  function setCover(file: File) {
    coverNote = null;
    try {
      const ext = file.name.match(/\.\w+$/)?.[0] ?? '.png';
      const name = addAsset(doc, file, `cover${ext.toLowerCase()}`);
      set('image', `./${name}`);
    } catch (err) {
      coverNote = { text: failHere(err, '没能加入封面'), bad: true };
    }
  }
  function uploadCover(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) setCover(file);
  }
  // only pictures arrive here: other files are taken first by Drop.svelte
  function dropCover(e: DragEvent) {
    e.preventDefault();
    over = false;
    const [file, ...more] = e.dataTransfer?.files ?? [];
    if (!file) return;
    setCover(file);
    if (more.length && !coverNote) coverNote = { text: `封面只用第一张，${more.length} 张没用上`, bad: false };
  }
  const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  /** the picture whose Markdown was just copied: its button shows a tick for a moment */
  let copied = $state<string | null>(null);
  let copiedTimer = 0;
  function copyMd(name: string) {
    navigator.clipboard.writeText(`![](./${encodeURI(name)})`).then(() => {
      copied = name;
      clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => (copied = null), 1600);
    }, (err) => fail(err, '没能复制图片的 Markdown'));
  }
</script>

<div class="fld">
  <span>封面</span>
  <div class="st-cover-pick">
    <button type="button" class={['thumb', !coverValue && 'empty', over && 'over']} style={coverUrl ? `background-image:url(${JSON.stringify(coverUrl)})` : ''}
      disabled={!doc.folder} onclick={() => coverPicker?.click()} data-drop="松开，设为封面"
      ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={dropCover}
      title={doc.folder ? '点一下选图片，或把图片拖到这里' : '单文件文章没有文件夹放封面，只能填网址'}>
      {#if !coverValue}没有封面，用渐变<small>{doc.folder ? '拖图片到这里' : ''}</small>{/if}
    </button>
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
  {#if coverNote}<small class={coverNote.bad ? 'st-err' : ''} role={coverNote.bad ? 'alert' : 'status'}>{coverNote.text}</small>{/if}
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
          <button type="button" class={['st-icon', 'tiny', copied === a.name && 'done']} onclick={() => copyMd(a.name)} title={copied === a.name ? '已复制，粘贴到正文里即可' : '复制 Markdown'} aria-label={copied === a.name ? '已复制' : '复制 Markdown'}><Ico name={copied === a.name ? 'check' : 'copy'} small /></button>
          <button type="button" class="st-icon tiny" onclick={() => removeAsset(doc, a.name)} title="删除"><Ico name="trash" small /></button>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
  <p class="st-muted">还没有图片</p>
{/if}
