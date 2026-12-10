<script lang="ts">
  // Files dragged over the studio: a sign over the writing area saying what letting go does, and the drops.
  // Pictures go first to what is under the pointer (the editor's text puts them where they fell, an image field
  // of the settings takes one); the rest go into the open document at the editor's cursor. Other files are taken
  // before anything sees them: a .md file becomes a new post or page. Never the browser's own drop, which would
  // open the file in place of the studio.
  import { addImages, currentDoc, setBody } from './docs.svelte.ts';
  import { split } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { KINDS } from './kinds.ts';
  import { fail, openEditor, toast, ui } from './ui.svelte.ts';

  const MARKDOWN = /\.(md|mdx|markdown)$/i;
  let dragging = $state<'images' | 'files' | null>(null);
  /** what the field under the pointer does with a picture, from its data-drop (the cover: 设为封面) */
  let aim = $state<string | null>(null);
  const doc = $derived(currentDoc());
  const importAs = $derived(KINDS[ui.kind === 'pages' ? 'pages' : 'posts'].label);

  const sign = $derived.by((): { text: string; warn?: boolean } | null => {
    if (!dragging || ui.tab !== 'write') return null;
    if (dragging === 'files') return { text: `松开导入 .md 文件，成为一篇新${importAs}` };
    if (!doc) return { text: '先打开或新建一篇，再把图片拖进来', warn: true };
    if (aim) return { text: aim };
    if (doc.kind === 'moments') return { text: '松开，加到这条动态的图片里' };
    if (!doc.folder) return { text: `${doc.kind === 'pages' ? '页面' : '这篇文章'}是单个 .md 文件，没有文件夹放图片`, warn: true };
    return { text: '松开放进这篇；落在正文里，就插在落下的位置' };
  });

  const withFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

  function over(e: DragEvent) {
    if (!withFiles(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
    dragging = [...e.dataTransfer!.items].every((i) => i.type.startsWith('image/')) ? 'images' : 'files';
    aim = e.target instanceof Element ? e.target.closest('[data-drop]')?.getAttribute('data-drop') ?? null : null;
  }

  /** Files other than pictures, in the writing area: imported, or refused, before the editor would paste them as text. */
  function takeOthers(e: DragEvent) {
    if (!withFiles(e) || ui.tab !== 'write') return;
    const files = [...e.dataTransfer!.files];
    if (files.every((f) => f.type.startsWith('image/'))) return;
    e.preventDefault();
    e.stopPropagation();
    dragging = null;
    const [file, ...more] = files;
    if (more.length || !MARKDOWN.test(file.name)) {
      const strange = files.filter((f) => !MARKDOWN.test(f.name) && !f.type.startsWith('image/'));
      toast(strange.length ? `${strange.map((f) => f.name).join('、')} 不是图片，也不是 .md 文件` : '一次导入一个 .md 文件，图片另外拖', 'error');
      return;
    }
    if (ui.kind === 'moments') ui.kind = 'posts';
    ui.importing = file;
    ui.newDoc = true;
  }

  /** Pictures nothing under the pointer took. */
  function drop(e: DragEvent) {
    if (!withFiles(e)) return;
    dragging = null;
    if (e.defaultPrevented) return;
    e.preventDefault();
    const files = [...e.dataTransfer!.files];
    if (ui.tab !== 'write') {
      toast('图片要拖到具体的图片框里');
      return;
    }
    if (!doc) {
      toast('先打开或新建一篇，再把图片拖进来');
      return;
    }
    try {
      const md = addImages(doc, files);
      if (!md) return;
      if (openEditor.insertBlock) openEditor.insertBlock(md);
      else setBody(doc, `${split(doc.text).body.trimEnd()}\n\n${md}\n`);
    } catch (err) {
      fail(err, '没能加入图片');
    }
  }
</script>

<svelte:window ondragover={over} ondropcapture={takeOthers} ondrop={drop} ondragleave={(e) => !e.relatedTarget && (dragging = null)} ondragend={() => (dragging = null)} />

{#if sign}
  <div class={['st-drop', sign.warn && 'warn']} aria-hidden="true">
    <p><Ico name={dragging === 'files' ? 'file' : 'image'} small />{sign.text}</p>
  </div>
{/if}
