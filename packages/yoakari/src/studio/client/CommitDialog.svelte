<script lang="ts">
  // 提交: every change of the studio (documents and settings) in one list, each with its files and a diff; the
  // ticked ones go into one commit. A draft can be published right here, one by one or all at once.
  import { SvelteSet } from 'svelte/reactivity';
  import { account, signedIn, signInWithGitHub } from './account.svelte.ts';
  import { type Change, commitChanges, Conflict, defaultMessage, linksOf, pendingChanges, SETTINGS, undraft } from './commit.ts';
  import { watch } from './deploy.svelte.ts';
  import { hunks, lineDiff } from './diff.ts';
  import { docs, select } from './docs.svelte.ts';
  import Ico from './Ico.svelte';
  import { fail, toast, ui } from './ui.svelte.ts';

  const all = $derived(pendingChanges());
  // a change that cannot be built starts unticked (and cannot be ticked until it is fixed)
  const picked = new SvelteSet(pendingChanges().filter((c) => !c.issues.length).map((c) => c.id));
  const publish = new SvelteSet<string>();
  const chosen = $derived(all.filter((c) => picked.has(c.id) && !c.issues.length));
  const drafts = $derived(chosen.filter((c) => c.draft && !publish.has(c.id)));
  const groups = $derived(Object.entries(Object.groupBy(all, (c) => c.group)) as Array<[string, Change[]]>);

  let message = $state('');
  let touched = $state(false);
  $effect(() => {
    if (!touched) message = defaultMessage(chosen, publish);
  });

  let busy = $state(false);
  let conflict = $state<Conflict | null>(null);
  /** whether the last try published the drafts too (仍然覆盖 repeats it) */
  let lastPublishAll = false;
  let open = $state<string | null>(null);

  async function go(overwrite: boolean, publishAll: boolean) {
    lastPublishAll = publishAll;
    const pub = new Set([...publish, ...(publishAll ? drafts.map((d) => d.id) : [])]);
    const items = chosen;
    const text = touched ? message : defaultMessage(items, pub);
    busy = true;
    conflict = null;
    try {
      const links = linksOf(items, pub);
      const res = await commitChanges(new Set(items.map((c) => c.id)), pub, text, overwrite);
      ui.commit = false;
      watch(res.oid, res.url, links);
      const stillDrafts = items.filter((c) => c.draft && !pub.has(c.id)).length;
      toast(stillDrafts === items.length ? '已提交到仓库（草稿不会出现在博客上）' : '已提交，右上角会显示构建进度，上线了会告诉你');
    } catch (err) {
      if (err instanceof Conflict) conflict = err;
      else fail(err, '提交失败');
    } finally {
      busy = false;
    }
  }

  function toggle(c: Change, on: boolean) {
    if (on) picked.add(c.id);
    else picked.delete(c.id);
  }
  function setPublish(c: Change, on: boolean) {
    if (on) publish.add(c.id);
    else publish.delete(c.id);
  }
  function edit(c: Change) {
    ui.commit = false;
    if (c.id === SETTINGS) {
      history.replaceState(null, '', '#settings');
      ui.tab = 'settings';
    } else {
      ui.tab = 'write';
      ui.kind = docs.all[c.id].kind;
      select(c.id);
    }
  }
  const short = (p: string) => p.split('/').slice(-2).join('/');
  const close = () => !busy && (ui.commit = false);
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<div class="st-modal" role="presentation" onclick={(e) => e.target === e.currentTarget && close()}>
  <form class="st-dialog st-commit" onsubmit={(e) => { e.preventDefault(); go(false, false); }} aria-labelledby="st-commit-title">
    <header>
      <h2 id="st-commit-title">提交到博客</h2>
      <p class="st-muted">勾选的修改会合成<b>一次</b>提交；提交后博客自动重新构建，一般 1–3 分钟上线。</p>
    </header>

    <ul class="st-clist">
      {#each groups as [group, items] (group)}
        <li class="grp">{group}</li>
        {#each items as c (c.id)}
          {@const on = picked.has(c.id) && !c.issues.length}
          <li class={['item', !on && 'off']}>
            <input type="checkbox" checked={on} disabled={c.issues.length > 0} onchange={(e) => toggle(c, e.currentTarget.checked)} aria-label={`提交「${c.title}」`} />
            <div class="body">
              <div class="row">
                <button type="button" class="title" onclick={() => edit(c)} title="回去接着改">{c.title}</button>
                {#if c.draft}
                  <div class="st-seg mini" role="radiogroup" aria-label={`「${c.title}」提交成`}>
                    <button type="button" role="radio" aria-checked={!publish.has(c.id)} class:on={!publish.has(c.id)} onclick={() => setPublish(c, false)}>保持草稿</button>
                    <button type="button" role="radio" aria-checked={publish.has(c.id)} class:on={publish.has(c.id)} onclick={() => setPublish(c, true)}>发布</button>
                  </div>
                {/if}
              </div>
              <p class="files">
                {#each c.files as f (f.path)}<span class={['op', f.op === '删' ? 'del' : 'add']}>{f.op}</span><code>{short(f.path)}</code>{/each}
                <button type="button" class="st-link tiny" onclick={() => (open = open === c.id ? null : c.id)} aria-expanded={open === c.id}><Ico name={open === c.id ? 'up' : 'diff'} small />{open === c.id ? '收起改动' : '查看改动'}</button>
              </p>
              {#if c.issues.length}<p class="st-err"><Ico name="alert" small />{c.issues.join('；')}（点标题回去改）</p>{/if}
              {#if open === c.id}
                {@const lines = lineDiff(c.before, publish.has(c.id) ? undraft(c.after) : c.after)}
                {#if !lines}<p class="st-muted">改动太多，这里不逐行列出。</p>
                {:else}
                  <pre class="st-diff">{#each hunks(lines) as h, i (i)}{#if h.op === '…'}<span class="fold">⋯ {h.n} 行没变</span>{:else}<span class={h.op === '+' ? 'add' : h.op === '-' ? 'del' : ''}>{h.op} {h.text}</span>{/if}{/each}</pre>
                {/if}
              {/if}
            </div>
          </li>
        {/each}
      {/each}
    </ul>

    {#if signedIn()}
      <label class="fld">
        <span>提交说明</span>
        <textarea rows={Math.min(6, message.split('\n').length)} value={message} oninput={(e) => { message = e.currentTarget.value; touched = true; }}></textarea>
      </label>
      {#if conflict}
        <div class="st-conflict">
          <p><Ico name="alert" small />{conflict.message}</p>
          {#if conflict.overwritable}
            <p class="st-muted">「仍然覆盖」会用你现在的版本盖掉仓库里的那次修改。不确定的话先在文档的 ⋯ 里下载一份你的版本，再在「属性」里放弃修改、看看仓库里改了什么。</p>
            <button type="button" class="st-btn danger" onclick={() => go(true, lastPublishAll)} disabled={busy}>仍然覆盖</button>
          {/if}
        </div>
      {/if}
    {:else}
      <div class="st-conflict">
        <p><Ico name="info" small />登录 GitHub 后才能提交到博客。没登录时修改都安全地存在这个浏览器里，也可以在文档的 ⋯ 里下载。</p>
        {#if account.github?.available}<button type="button" class="st-btn primary" onclick={signInWithGitHub}><Ico name="github" small />用 GitHub 登录</button>{/if}
      </div>
    {/if}

    <footer class="st-dialog-actions">
      <button type="button" class="st-btn" onclick={close} disabled={busy}>取消</button>
      {#if signedIn()}
        {#if drafts.length}
          <button type="button" class="st-btn" onclick={() => go(false, true)} disabled={busy || !message.trim()}
            title={`把 ${drafts.map((d) => `「${d.title}」`).join('')}改成公开，和别的修改一起提交`}><Ico name="eye" small />发布草稿并提交</button>
        {/if}
        <button type="submit" class="st-btn primary" disabled={busy || !chosen.length || !message.trim()}><Ico name="send" small />{busy ? '提交中…' : `提交 ${chosen.length} 项`}</button>
      {/if}
    </footer>
  </form>
</div>
