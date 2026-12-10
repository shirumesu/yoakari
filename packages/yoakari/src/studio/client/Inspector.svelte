<script lang="ts">
  // The panel on the right of the sheet: 属性 (the frontmatter as a form) and 大纲 (the headings, to jump to).
  import type { Doc } from './docs.svelte.ts';
  import { split } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { gotoLine, ui } from './ui.svelte.ts';
  import PropsForm from './Props.svelte';

  interface Props { doc: Doc }
  let { doc }: Props = $props();

  /** Headings of the body with their line in the editor (code blocks skipped). */
  const headings = $derived.by(() => {
    const out: Array<{ level: number; text: string; line: number }> = [];
    let fence = false;
    split(doc.text).body.split('\n').forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) fence = !fence;
      else if (!fence) {
        const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
        if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`~]/g, ''), line: i + 1 });
      }
    });
    return out;
  });
  const top = $derived(Math.min(...headings.map((h) => h.level)));
</script>

<aside class="st-props" aria-label="属性与大纲">
  <div class="st-props-tabs" role="tablist">
    <button type="button" role="tab" aria-selected={ui.panel === 'props'} class:on={ui.panel === 'props'} onclick={() => (ui.panel = 'props')}>属性</button>
    <button type="button" role="tab" aria-selected={ui.panel === 'outline'} class:on={ui.panel === 'outline'} onclick={() => (ui.panel = 'outline')}>大纲{#if headings.length}<small>{headings.length}</small>{/if}</button>
    <span class="grow"></span>
    <button type="button" class="st-icon tiny" onclick={() => (ui.props = false)} aria-label="收起" title="收起"><Ico name="close" small /></button>
  </div>
  <div class="st-props-scroll">
    {#if ui.panel === 'props'}
      <PropsForm {doc} />
    {:else if headings.length}
      <ol class="st-outline">
        {#each headings as h (h.line)}
          <li style={`--lv:${h.level - top}`}><button type="button" onclick={() => gotoLine(h.line)}>{h.text || '（空标题）'}</button></li>
        {/each}
      </ol>
    {:else}
      <p class="st-muted">还没有小标题。用 <code>## 小标题</code>（或工具栏的 H2）分段，这里就会列出来，点一下跳过去。</p>
    {/if}
  </div>
</aside>
