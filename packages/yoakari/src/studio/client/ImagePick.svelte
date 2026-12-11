<script lang="ts">
  // An image option of the settings: a preview, 上传图片 (picker or drop; the file is kept with the draft and
  // goes to src/assets/ with the next commit), or a URL / public/ path typed in.
  import { signedIn } from './account.svelte.ts';
  import Ico from './Ico.svelte';
  import { addUpload, settings } from './settings.svelte.ts';
  import { previewOf } from './site-images.svelte.ts';

  interface Props {
    value: string | undefined;
    set: (v: string | undefined) => void;
    /** A tile in a row of images (hero.slides) instead of a full-width field. */
    compact?: boolean;
    /** Text of the empty tile. */
    empty?: string;
    /** The empty tile that adds to a list: a typed address is taken once finished (Enter, or leaving the field). */
    adding?: boolean;
  }
  let { value, set, compact = false, empty = '拖一张图片到这里', adding = false }: Props = $props();

  let picker = $state<HTMLInputElement>();
  let over = $state(false);
  /** a file that isn't a picture, named under the field */
  let refused = $state('');
  const preview = $derived(previewOf(value ?? ''));
  const pending = $derived(!!value?.startsWith('./') && value.slice(2) in settings.uploads);

  function take(file: File | undefined) {
    if (!file) return;
    refused = file.type.startsWith('image/') ? '' : `${file.name} 不是图片，换一张图片试试`;
    if (!refused) set(addUpload(file));
  }
  function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    take(file);
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    over = false;
    take(e.dataTransfer?.files[0]);
  }
</script>

<div class={['f-img', compact && 'compact']}>
  <button type="button" class={['thumb', over && 'over', preview && 'url' in preview && 'has']} onclick={() => picker?.click()}
    ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={drop}
    style={preview && 'url' in preview ? `background-image:url(${JSON.stringify(preview.url)})` : ''}
    aria-label={value ? `换一张图片（现在是 ${value}）` : '上传图片'}>
    {#if !preview}<span><Ico name="image" />{empty}</span>
    {:else if 'note' in preview}<span>{preview.note}</span>{/if}
  </button>
  <div class="col">
    {#if !compact}<button type="button" class="st-btn" onclick={() => picker?.click()}><Ico name="image" small />上传图片</button>{/if}
    {#if adding}
      <input onchange={(e) => set(e.currentTarget.value.trim() || undefined)} placeholder="或填网址" spellcheck="false" />
    {:else}
      <input value={value ?? ''} oninput={(e) => set(e.currentTarget.value || undefined)} placeholder={compact ? '网址或路径' : '或者填网址 / public/ 下的路径（/images/a.webp）'} spellcheck="false" />
    {/if}
    {#if refused}<small class="st-err" role="alert">{refused}</small>{/if}
    {#if pending}
      <small class="f-desc">{compact ? '新上传' : `新上传的图片，${signedIn() ? '提交设置时一起放进仓库的 src/assets/' : '登录后才能和设置一起提交（下载设置时会连图片一起打包）'}`}</small>
    {/if}
  </div>
  <input type="file" accept="image/*" hidden bind:this={picker} onchange={pick} />
</div>
