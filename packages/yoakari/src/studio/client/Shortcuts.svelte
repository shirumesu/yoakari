<script lang="ts">
  // The keyboard shortcuts of the studio (⌘/ or 快捷键 under the text).
  import { ui } from './ui.svelte.ts';

  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const groups: Array<[string, Array<[string, string]>]> = [
    ['写作', [
      ['/', '行首输入，插入图片、提示块、代码块、表格…'],
      [`${mod} B`, '粗体'],
      [`${mod} I`, '斜体'],
      [`${mod} E`, '行内代码'],
      [`${mod} ⇧ X`, '删除线'],
      [`${mod} K`, '链接'],
      [`${mod} ⌥ 2 / 3`, '二级 / 三级标题'],
      [`${mod} F`, '查找和替换'],
      [`${mod} Z`, '撤销'],
    ]],
    ['选中文字后', [
      ['粘贴网址', '变成链接'],
      ['* _ ` ~ ( [ 「 “ 《', '用它把文字包起来（* 按两次是粗体）'],
    ]],
    ['拖进来', [
      ['图片', '放进文章的文件夹，落在正文哪里就插在哪里（也可以粘贴）'],
      ['.md 文件', '导入成一篇新文章'],
    ]],
    ['写作室', [
      [`${mod} S`, '提交所有修改'],
      [`${mod} .`, '专注模式（Esc 退出）'],
      [`${mod} \\`, '收起 / 展开文章列表'],
      [`${mod} /`, '这张快捷键表'],
    ]],
  ];
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (ui.shortcuts = false)} />

<div class="st-modal" role="presentation" onclick={(e) => e.target === e.currentTarget && (ui.shortcuts = false)}>
  <div class="st-dialog st-keys" role="dialog" aria-modal="true" aria-labelledby="st-keys-title">
    <h2 id="st-keys-title">快捷键</h2>
    {#each groups as [title, rows] (title)}
      <h3>{title}</h3>
      <dl>
        {#each rows as [k, what] (k)}<dt><kbd>{k}</kbd></dt><dd>{what}</dd>{/each}
      </dl>
    {/each}
    <div class="st-dialog-actions"><button type="button" class="st-btn" onclick={() => (ui.shortcuts = false)}>好</button></div>
  </div>
</div>
