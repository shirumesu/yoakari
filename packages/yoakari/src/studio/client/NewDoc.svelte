<script lang="ts">
  // New post or page (or an imported .md file): the title and the name, which becomes the URL.
  // Moments start without this dialog (createMoment).
  import { onMount } from 'svelte';
  import { create, newFrontmatter } from './docs.svelte.ts';
  import { join, split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { KINDS, reservedPages, validPageName, validSlug } from './kinds.ts';
  import { fail, repo, ui } from './ui.svelte.ts';

  if (ui.kind === 'moments') throw new Error('动态不用这个对话框新建');
  const kind = ui.kind;
  const page = kind === 'pages';
  const label = KINDS[kind].label;

  let title = $state('');
  let slug = $state('');
  let slugTouched = $state(false);
  let imported = $state<{ name: string; text: string } | null>(null);
  let input = $state<HTMLInputElement>();

  /** ASCII words of the title become the suggested name; Chinese titles need one typed in. */
  const suggest = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  $effect(() => {
    if (!slugTouched) slug = suggest(title);
  });
  const problem = $derived.by(() => {
    if (!slug) return '';
    if (page ? !validPageName(slug) : !validSlug(slug)) return page ? '只能用小写字母、数字和 -（它就是网址）' : '只能用字母、数字、中文、- 和 _';
    if (repo.docs.some((p) => p.kind === kind && p.slug === slug)) return `博客里已经有叫 ${slug} 的${label}了`;
    if (page && reservedPages.has(slug)) return `/${slug}/ 是站点自带的页面，换一个名字`;
    return '';
  });
  const ok = $derived(slug && !problem && (imported || title.trim()));

  onMount(() => {
    input?.focus();
    const file = ui.importing;
    ui.importing = null;
    if (!file) return;
    file.text().then((text) => {
      const base = file.name.replace(/\.(md|mdx|markdown)$/i, '');
      imported = { name: file.name, text };
      const t = tryRead(split(text).fm).fields?.title;
      title = typeof t === 'string' ? t : base;
      slug = base === 'index' || (page && !validPageName(base)) ? suggest(title) : base;
      slugTouched = true;
    }, (err) => fail(err, `读不了 ${file.name}`));
  });

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!ok) return;
    try {
      let text: string;
      if (imported) {
        const { fm, body } = split(imported.text);
        // a file without frontmatter gets the new document's fields
        text = fm === null ? join(newFrontmatter(kind, title.trim()), `\n${body}`) : imported.text;
      } else text = join(newFrontmatter(kind, title.trim()), '\n');
      create(kind, slug, text);
      ui.newDoc = false;
      ui.props = true;
    } catch (err) {
      fail(err, '没能新建');
    }
  }
</script>

<div class="st-modal" role="presentation" onclick={(e) => e.target === e.currentTarget && (ui.newDoc = false)}>
  <form class="st-dialog" onsubmit={submit} aria-label={`新建${label}`}>
    <h2>{imported ? `导入 ${imported.name}` : `新建${label}`}</h2>
    <label class="fld"><span>标题</span><input bind:this={input} bind:value={title} placeholder={page ? '比如：关于我' : '起个标题'} /></label>
    <label class="fld">
      <span>{page ? '页面名' : '文件夹名'}</span>
      <input value={slug} oninput={(e) => { slug = e.currentTarget.value.trim(); slugTouched = true; }} placeholder={page ? 'about' : 'my-new-post'} spellcheck="false" class:bad={problem !== ''} />
      <small>
        {#if problem}{problem}
        {:else if page}页面是单个文件 pages/{slug || '…'}.md（没有自己的文件夹，不能放图片），网址是 /{slug || '…'}/
        {:else}文章会放在 posts/{slug || '…'}/index.md，链接是 /posts/{slug || '…'}/{/if}
      </small>
    </label>
    <p class="st-muted">
      {page
        ? '新页面先存在这个浏览器里，提交后就会出现在站点上；想放进导航，去「设置 › 导航」加一个链接。'
        : '新文章先存在这个浏览器里，默认是草稿；写好以后在「属性」里关掉草稿，再提交。'}
    </p>
    <div class="st-dialog-actions">
      <button type="button" class="st-btn" onclick={() => (ui.newDoc = false)}>取消</button>
      <button type="submit" class="st-btn primary" disabled={!ok}><Ico name="plus" small />开始写</button>
    </div>
  </form>
</div>
