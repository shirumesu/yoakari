<script lang="ts">
  // The pictures of a moment: its `images` list (a grid under the note on the site), files in the moment's
  // folder or URLs. Pasting or dropping pictures into the editor adds them here too.
  import { addAsset, assetUrl, assetVersion, type Doc, removeAsset } from './docs.svelte.ts';
  import Ico from './Ico.svelte';
  import { fileNameFor, isExternal } from './names.ts';
  import { fail } from './ui.svelte.ts';

  interface Props { doc: Doc; images: string[]; set: (key: string, value: unknown) => void }
  let { doc, images, set }: Props = $props();

  let picker = $state<HTMLInputElement>();
  let url = $state('');

  const put = (list: string[]) => set('images', list.length ? list : undefined);
  const src = (v: string) => {
    if (isExternal(v)) return v;
    assetVersion.n;
    return assetUrl(doc, v.replace(/^\.\//, ''), (err) => fail(err, `读取图片 ${v} 失败`));
  };

  function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    try {
      put([...images, ...files.map((f) => `./${addAsset(doc, f, fileNameFor(f))}`)]);
    } catch (err) {
      fail(err, '没能加入图片');
    }
  }
  function move(i: number, d: number) {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    put(next);
  }
  function remove(i: number) {
    const v = images[i];
    put(images.filter((_, j) => j !== i));
    // the file goes with it (a committed one is deleted with the next commit)
    if (!isExternal(v)) removeAsset(doc, v.replace(/^\.\//, ''));
  }
  function addUrl(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = url.trim();
    if (!v) return;
    put([...images, v]);
    url = '';
  }
</script>

<div class="fld">
  <span>图片</span>
  <ul class="st-moment-imgs">
    {#each images as v, i (`${i}:${v}`)}
      {@const u = src(v)}
      <li>
        <span class="thumb" style={u ? `background-image:url(${JSON.stringify(u)})` : ''} title={v}></span>
        <span class="tools">
          <button type="button" class="st-icon tiny" disabled={i === 0} onclick={() => move(i, -1)} aria-label={`第 ${i + 1} 张往前移`}><Ico name="left" small /></button>
          <button type="button" class="st-icon tiny" disabled={i === images.length - 1} onclick={() => move(i, 1)} aria-label={`第 ${i + 1} 张往后移`}><Ico name="right" small /></button>
          <button type="button" class="st-icon tiny" onclick={() => remove(i)} aria-label={`去掉第 ${i + 1} 张`}><Ico name="trash" small /></button>
        </span>
      </li>
    {/each}
    <li><button type="button" class="add" onclick={() => picker?.click()}><Ico name="plus" />加图片</button></li>
  </ul>
  <input type="file" accept="image/*" multiple hidden bind:this={picker} onchange={pick} />
  <input bind:value={url} onkeydown={addUrl} placeholder="或者填图片网址，回车加入" spellcheck="false" />
  <small>也可以直接粘贴或拖进左边的编辑区；图片按这个顺序显示在文字下面</small>
</div>
