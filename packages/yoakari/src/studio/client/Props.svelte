<script lang="ts">
  // 属性: the frontmatter as a form, in sections (the YAML stays as written for everything the form does not
  // touch), the fields of the document's kind, and resetting / removing the document. The title is edited
  // above the text in the sheet.
  import { signedIn } from './account.svelte.ts';
  import { deleteDoc, problems } from './commit.ts';
  import DateField from './DateField.svelte';
  import { watch } from './deploy.svelte.ts';
  import { assetUrl, assetVersion, discard, type Doc, isDirty, reload, setField, setText, touch } from './docs.svelte.ts';
  import { site } from './env.ts';
  import { join, split, tryRead } from './frontmatter.ts';
  import Ico from './Ico.svelte';
  import { docUrl, KINDS, knownFields, targetPath, titleOf } from './kinds.ts';
  import MomentImages from './MomentImages.svelte';
  import { isExternal } from './names.ts';
  import PostImages from './PostImages.svelte';
  import PostTaxonomy from './PostTaxonomy.svelte';
  import { fail, failHere, loadRepo, repoDoc, toast } from './ui.svelte.ts';

  interface Props { doc: Doc }
  let { doc }: Props = $props();

  const kind = $derived(doc.kind);
  const one = $derived(KINDS[doc.kind].one);
  const parts = $derived(split(doc.text));
  const parsed = $derived(tryRead(parts.fm));
  const f = $derived(parsed.fields ?? {});
  const issues = $derived(problems(doc));
  const others = $derived(Object.keys(f).filter((k) => !knownFields(kind).includes(k)));
  const url = $derived(docUrl(doc));

  function set(key: string, value: unknown) {
    try {
      setField(doc, key, value);
    } catch (err) {
      fail(err, `改不了 ${key}`);
    }
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /* how the post shows in lists, search results and shared links */
  const excerpt = $derived(parts.body.replace(/```[\s\S]*?```|!\[[^\]]*\]\([^)]*\)|[#>*_`~[\]]|\(https?:[^)]*\)|:::?\w*/g, '').replace(/\s+/g, ' ').trim().slice(0, 90));
  const cover = $derived.by(() => {
    const v = str(f.image);
    if (kind !== 'posts' || !v) return '';
    assetVersion.n;
    return isExternal(v) ? v : (assetUrl(doc, v.replace(/^\.\//, ''), (err) => fail(err, `读取图片 ${v} 失败`)) ?? '');
  });
  const host = location.host;

  /* raw YAML */
  let yamlOpen = $state(false);
  let yamlDraft = $state('');
  let yamlError = $state('');
  function openYaml() {
    yamlDraft = parts.fm ?? '';
    yamlError = '';
    yamlOpen = !yamlOpen;
  }
  function editYaml(v: string) {
    yamlDraft = v;
    const r = tryRead(v);
    yamlError = r.error ?? '';
    if (r.error === null) setText(doc, join(v, parts.body));
  }
  // broken YAML in the file: open the editor on it; form edits while it is open: show them in it
  $effect(() => {
    const fm = parts.fm ?? '';
    if (parsed.error !== null && !yamlOpen) {
      yamlDraft = fm;
      yamlOpen = true;
    } else if (yamlOpen && !yamlError && fm !== yamlDraft.replace(/\n+$/, '')) yamlDraft = fm;
  });

  /* name of a post or page that is not in the repository yet (a moment is named after its minute) */
  function setSlug(v: string) {
    doc.slug = v.trim();
    touch(doc);
  }

  /* reset / remove */
  const post = $derived(repoDoc(doc.path));
  let busy = $state(false);
  /** why 放弃修改 or 从博客删除 just failed, under the buttons */
  let dangerError = $state('');
  async function resetDoc() {
    if (!confirm(`放弃${one}在写作室里的所有修改，回到仓库里现在的版本？`)) return;
    busy = true;
    dangerError = '';
    try {
      // read the list again: the version to go back to is the repository's current one, not the one opened
      await loadRepo();
      const fresh = repoDoc(doc.path);
      if (!fresh) throw new Error(`仓库里已经没有${one}了`);
      reload(doc, fresh);
    } catch (err) {
      dangerError = failHere(err, '没能回到仓库里的版本');
    } finally {
      busy = false;
    }
  }
  function dropLocal() {
    if (!confirm(`删除「${titleOf(doc)}」？它只存在这个浏览器里，删了就找不回来了。`)) return;
    discard(doc);
  }
  async function removeFromBlog() {
    if (!post) return;
    const files = post.assets.length ? `（连同 ${post.assets.length} 个图片）` : '';
    if (!confirm(`从博客删除「${titleOf(doc)}」？这会马上提交一个删除它${files}的 commit。`)) return;
    busy = true;
    dangerError = '';
    try {
      const res = await deleteDoc(post, doc.baseOid, `写作室：删除${kind === 'posts' ? '' : KINDS[kind].label}《${titleOf(doc)}》`);
      discard(doc);
      watch(res.oid, res.url, [{ label: '首页', url: '/' }]);
      toast('已删除，等构建完成后就从博客上消失了');
    } catch (err) {
      dangerError = failHere(err, '删除失败');
    } finally {
      busy = false;
    }
  }
</script>

{#if issues.length}
  <ul class="st-issues">{#each issues as i (i)}<li><Ico name="alert" small />{i}</li>{/each}</ul>
{/if}

{#if parsed.error === null}
  <details class="st-sec" open>
    <summary>发布</summary>
    {#if kind !== 'pages'}
      <div class="fld">
        <span>状态</span>
        <div class="st-seg wide" role="radiogroup" aria-label="状态">
          <button type="button" role="radio" aria-checked={f.draft === true} class:on={f.draft === true} onclick={() => set('draft', true)}>草稿</button>
          <button type="button" role="radio" aria-checked={f.draft !== true} class:on={f.draft !== true} onclick={() => set('draft', false)}>公开</button>
        </div>
        <small>{f.draft === true ? '草稿也能提交到仓库，只是不会出现在博客上' : `提交后会出现在${kind === 'moments' ? '动态页' : '博客'}上`}</small>
      </div>
      <label class="st-switch"><input type="checkbox" checked={f.pinned === true} onchange={(e) => set('pinned', e.currentTarget.checked)} /><span></span>置顶<small>{kind === 'moments' ? '排在动态页最上面' : '排在首页最前面'}</small></label>
    {/if}
    {#if kind !== 'pages'}<DateField label="发布时间" value={f.published} set={(v) => set('published', v)} />{/if}
    {#if kind !== 'moments'}<DateField label="更新时间" value={f.updated} set={(v) => set('updated', v)} addText="加上「更新于 今天」" />{/if}
    {#if !doc.path && kind !== 'moments'}
      <label class="fld">
        <span>{kind === 'pages' ? '页面名' : '文件夹名'}</span>
        <input value={doc.slug} oninput={(e) => setSlug(e.currentTarget.value)} placeholder={kind === 'pages' ? 'about' : 'my-post'} spellcheck="false" />
        <small>{kind === 'pages' ? `单个文件，不能放图片；网址是 ${url}` : `链接是 ${url}`}，发布后尽量别改</small>
      </label>
    {:else}
      <div class="fld"><span>位置</span><code class="path">{targetPath(doc)}</code>{#if url}<small>{kind === 'moments' ? `显示在 ${url}` : `链接 ${url}`}</small>{/if}</div>
    {/if}
  </details>

  {#if kind !== 'moments'}
    <details class="st-sec" open>
      <summary>摘要与分享</summary>
      {#if kind === 'pages'}
        <label class="fld"><span>小标签</span><input value={str(f.chip)} oninput={(e) => set('chip', e.currentTarget.value || undefined)} placeholder="标题上方的一小行，比如 About" /></label>
      {/if}
      <label class="fld"><span>摘要</span><textarea rows="3" value={str(f.description)} oninput={(e) => set('description', e.currentTarget.value)} placeholder={kind === 'pages' ? '搜索引擎和分享卡片用' : '列表和搜索引擎用；留空就截取正文开头'}></textarea></label>
      <div class="st-share" aria-label="分享出去的样子">
        <span class="img" style={cover ? `background-image:url(${JSON.stringify(cover)})` : ''}></span>
        <span class="txt">
          <b>{str(f.title) || '（还没有标题）'}</b>
          <span>{str(f.description) || excerpt || '摘要会显示在这里'}</span>
          <small>{host}{url ?? ''}</small>
        </span>
      </div>
      <small class="st-muted">链接分享出去、在搜索结果里大致是这个样子</small>
    </details>
  {/if}

  {#if kind === 'posts'}
    <details class="st-sec" open>
      <summary>分类与标签</summary>
      <PostTaxonomy {f} {set} />
    </details>
    <details class="st-sec" open>
      <summary>封面与图片</summary>
      <PostImages {doc} {f} {set} />
    </details>
  {:else if kind === 'moments'}
    <details class="st-sec" open>
      <summary>图片</summary>
      <MomentImages {doc} images={Array.isArray(f.images) ? f.images.map(String) : []} {set} />
    </details>
  {/if}

  <details class="st-sec">
    <summary>更多</summary>
    {#if kind === 'posts'}
      <div class="fld switches stack">
        <label class="st-switch hinted"><input type="checkbox" checked={f.timely === true} onchange={(e) => set('timely', e.currentTarget.checked || undefined)} /><span></span><b>有时效性</b><small>超过 {site.outdatedAfter} 天没更新时，文首提醒可能过时</small></label>
        <!-- off by default: the site's comments live on the moments page -->
        <label class="st-switch hinted"><input type="checkbox" checked={f.comments === true} onchange={(e) => set('comments', e.currentTarget.checked || undefined)} /><span></span><b>开启评论</b><small>默认关闭，评论集中在动态页{site.waline ? '' : '（站点还没配置 Waline）'}</small></label>
      </div>
      <label class="fld"><span>语言</span><input value={str(f.lang)} oninput={(e) => set('lang', e.currentTarget.value || undefined)} placeholder={`默认 ${site.lang}`} /></label>
    {/if}
    {#if others.length}
      <div class="fld"><span>其他字段</span><small>{others.join('、')}：表单不管它们，原样保留；要改就打开下面的 YAML。</small></div>
    {/if}
    <div class="fld">
      <button type="button" class="st-link" onclick={openYaml}><Ico name={yamlOpen ? 'up' : 'down'} small />YAML 原文</button>
      {#if yamlOpen}
        <textarea class="mono" rows="10" spellcheck="false" value={yamlDraft} oninput={(e) => editYaml(e.currentTarget.value)}></textarea>
        {#if yamlError}<small class="st-err">{yamlError}</small>{/if}
      {/if}
    </div>
  </details>
{:else}
  <p class="st-err">frontmatter 的 YAML 有错，先在下面改好：{parsed.error}</p>
  <textarea class="mono" rows="12" spellcheck="false" value={yamlDraft} oninput={(e) => editYaml(e.currentTarget.value)}></textarea>
  {#if yamlError}<small class="st-err">{yamlError}</small>{/if}
{/if}

<div class="st-danger">
  {#if doc.path && post && isDirty(doc)}
    <button type="button" class="st-btn" onclick={resetDoc} disabled={busy}><Ico name="undo" small />放弃修改</button>
  {/if}
  {#if !doc.path}
    <button type="button" class="st-btn danger" onclick={dropLocal}><Ico name="trash" small />删除这份草稿</button>
  {:else if post && signedIn()}
    <button type="button" class="st-btn danger" onclick={removeFromBlog} disabled={busy}><Ico name="trash" small />从博客删除</button>
  {/if}
</div>
{#if dangerError}<p class="st-alert" role="alert"><Ico name="alert" small />{dangerError}</p>{/if}
