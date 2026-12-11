<script lang="ts">
  // The writing studio: the document list | the sheet (editor and preview) | 属性 and 大纲, for posts, moments and
  // pages, and the site settings. Works without signing in (drafts stay in this browser and can be downloaded);
  // signed in with GitHub, it lists what is in the repository, and 提交 puts every change (all documents and the
  // settings) into one commit, which the site's build then deploys.
  import { onMount } from 'svelte';
  import Account from './Account.svelte';
  import { account, checkSignIn, probeGitHub, signedIn } from './account.svelte.ts';
  import { pendingChanges } from './commit.ts';
  import CommitDialog from './CommitDialog.svelte';
  import { resumeDeploy } from './deploy.svelte.ts';
  import DeployStatus from './DeployStatus.svelte';
  import DocBar from './DocBar.svelte';
  import DocList from './DocList.svelte';
  import Drop from './Drop.svelte';
  import { createMoment, currentDoc, flushDocs, loadDocs } from './docs.svelte.ts';
  import Editor from './Editor.svelte';
  import { configPath, site } from './env.ts';
  import Ico from './Ico.svelte';
  import Inspector from './Inspector.svelte';
  import { modal } from './modal.ts';
  import { leave, reflow, toastOut } from './motion.ts';
  import NewDoc from './NewDoc.svelte';
  import Preview from './Preview.svelte';
  import { loadSettings } from './settings.svelte.ts';
  import Shortcuts from './Shortcuts.svelte';
  import { claimTab, tab, takeOverTab } from './tab.svelte.ts';
  import { dismiss, fail, loadRepo, toast, ui } from './ui.svelte.ts';

  let ready = $state(false);
  let scrollLine = $state(1);
  const doc = $derived(currentDoc());
  const changes = $derived(pendingChanges());

  onMount(() => {
    const flush = () => flushDocs();
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    const onHash = () => (ui.tab = location.hash === '#settings' ? 'settings' : 'write');
    addEventListener('hashchange', onHash);
    // another tab with the studio open: wait until the user moves the editing here (takeOver)
    (async () => {
      if (await claimTab()) await start();
    })().catch((err) => fail(err, '写作室没有正常启动'));
    return () => {
      removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      removeEventListener('hashchange', onHash);
    };
  });

  async function start() {
    await loadDocs();
    ready = true;
    resumeDeploy();
    await Promise.all([probeGitHub().catch((err) => fail(err, '检查登录方式失败')), checkSignIn()]);
  }

  async function takeOver() {
    const lost = tab.state === 'lost';
    try {
      await takeOverTab();
      // what this tab has in memory is older than what the other tab saved since: start over from the browser's copy
      if (lost) location.reload();
      else await start();
    } catch (err) {
      fail(err, '没能在这里继续');
    }
  }

  // signed in (or out): read the documents and settings from the matching place
  $effect(() => {
    const on = signedIn();
    if (!ready) return;
    if (on) loadRepo().catch((err) => fail(err, '读取博客内容失败'));
    if (configPath) loadSettings(on).catch((err) => fail(err, '读取设置失败'));
  });

  function setTab(t: 'write' | 'settings') {
    history.replaceState(null, '', t === 'settings' ? '#settings' : location.pathname);
    ui.tab = t;
    ui.focus = false;
  }

  /** ⌘S and the 提交 button: every change goes into one commit. */
  function openCommit() {
    if (!changes.length) toast('没有要提交的修改：都已经在博客的仓库里了');
    else ui.commit = true;
  }

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.dark === '1' ? 'light' : 'dark';
    root.dataset.theme = next;
    root.dataset.dark = next === 'dark' ? '1' : '0';
    localStorage.setItem('yoakari-theme', next);
    document.dispatchEvent(new CustomEvent('yoakari:theme'));
  }

  function keys(e: KeyboardEvent) {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === 's') {
      e.preventDefault();
      openCommit();
    } else if (mod && e.key === '\\' && ui.tab === 'write') {
      e.preventDefault();
      ui.sidebar = !ui.sidebar;
    } else if (mod && e.key === '.' && doc && ui.tab === 'write') {
      e.preventDefault();
      ui.focus = !ui.focus;
    } else if (mod && e.key === '/') {
      e.preventDefault();
      ui.shortcuts = !ui.shortcuts;
    } else if (e.key === 'Escape' && ui.focus && !document.querySelector('.st-modal')) {
      ui.focus = false;
    }
  }
</script>

<svelte:window onkeydown={keys} />

<div class="st" data-view={ui.view} class:focus={ui.focus} class:no-side={!ui.sidebar} class:drawer={ui.drawer}>
  <header class="st-top">
    <a class="st-back" href="/" title="回到博客首页（写到一半的内容都存在这个浏览器里）"><Ico name="back" small /><span>回到博客</span></a>
    <span class="st-brand"><svg class="i flower" aria-hidden="true"><use href="#i-flower" /></svg>写作室</span>
    <nav class="st-tabs" aria-label="写作室">
      <button type="button" class:on={ui.tab === 'write'} aria-current={ui.tab === 'write' ? 'page' : undefined} onclick={() => setTab('write')}><Ico name="pen" small />写作</button>
      <button type="button" class:on={ui.tab === 'settings'} aria-current={ui.tab === 'settings' ? 'page' : undefined} onclick={() => setTab('settings')}><Ico name="gear" small />站点设置</button>
    </nav>
    <span class="grow"></span>
    <DeployStatus />
    <button type="button" class={['st-btn', changes.length && 'primary']} onclick={openCommit} disabled={!changes.length}
      title={changes.length ? `把 ${changes.length} 项修改一起提交到博客（⌘S）` : '没有要提交的修改'}>
      <Ico name="send" small /><span>{changes.length ? '提交' : '都已提交'}</span>{#if changes.length}<span class="st-num">{changes.length}</span>{/if}
    </button>
    <button type="button" class="st-icon" onclick={toggleTheme} title="切换明暗" aria-label="切换明暗"><Ico name="sun" class="sun" /><Ico name="moon" class="moon" /></button>
    <Account />
  </header>

  {#if ui.tab === 'write'}
    <div class="st-main" class:props={ui.props && doc}>
      <DocList />
      <button type="button" class="st-scrim" aria-label="关闭列表" onclick={() => (ui.drawer = false)}></button>
      {#if doc}
        {#key doc.key}
          <section class="st-work">
            <DocBar {doc} />
            <div class="st-panes">
              {#if ui.view !== 'preview' || ui.focus}<Editor {doc} onScrollLine={(n) => (scrollLine = n)} />{/if}
              {#if ui.view !== 'edit' && !ui.focus}<Preview {doc} {scrollLine} />{/if}
            </div>
          </section>
          {#if ui.props && !ui.focus}<Inspector {doc} />{/if}
        {/key}
      {:else}
        <section class="st-empty">
          <button type="button" class="st-btn st-list-open" onclick={() => (ui.drawer = true)}><Ico name="sidebar" small />文章列表</button>
          <svg class="i flower" aria-hidden="true"><use href="#i-flower" /></svg>
          {#if ui.kind === 'moments'}
            <h1>此刻在想什么？</h1>
            <p>动态是几句话加几张图片，不用起标题。</p>
            <button type="button" class="st-btn primary" onclick={createMoment}><Ico name="plus" small />写一条动态</button>
          {:else if ui.kind === 'pages'}
            <h1>单独的一页</h1>
            <p>「关于」「现在」「在用什么」这样的页面，网址就是它的名字（about → /about/）。</p>
            <button type="button" class="st-btn primary" onclick={() => (ui.newDoc = true)}><Ico name="plus" small />新建页面</button>
          {:else}
            <h1>今天写点什么？</h1>
            <p>从左边选一篇接着写，或者新建一篇。</p>
            <button type="button" class="st-btn primary" onclick={() => (ui.newDoc = true)}><Ico name="plus" small />新建文章</button>
          {/if}
          <ol class="st-steps">
            <li><b>1</b><span>写<small>边写边自动存在这个浏览器里，关掉页面也不会丢</small></span></li>
            <li><b>2</b><span>提交<small>{signedIn() ? '右上角「提交」把所有修改一次发到博客的仓库' : '登录 GitHub 后，右上角「提交」把所有修改一次发到博客'}</small></span></li>
            <li><b>3</b><span>上线<small>博客自动重新构建，一般 1–3 分钟，右上角会告诉你什么时候好了</small></span></li>
          </ol>
          {#if !signedIn() && account.github?.available === false}
            <p class="note">这个部署没有 GitHub 登录接口（/studio/auth/），可以用右上角的「令牌登录」。</p>
          {/if}
        </section>
      {/if}
    </div>
  {:else}
    {#await import('./Settings.svelte') then { default: Settings }}<Settings oncommit={openCommit} />{/await}
  {/if}

  {#if ui.focus}
    <button type="button" class="st-focus-exit" onclick={() => (ui.focus = false)}><Ico name="close" small />退出专注<kbd>Esc</kbd></button>
  {/if}

  {#if tab.state === 'elsewhere' || tab.state === 'lost'}
    <dialog class="st-modal" role="alertdialog" aria-labelledby="st-tab-title" aria-describedby="st-tab-text" {@attach modal()} out:leave|global>
      <div class="st-dialog">
        <h2 id="st-tab-title">写作室在另一个标签页里开着</h2>
        <p id="st-tab-text">
          {tab.state === 'lost'
            ? '你在另一个标签页里继续了，这里已经停止保存。'
            : '两个标签页同时写，后保存的会盖掉先保存的，所以一次只在一个标签页里编辑。'}
        </p>
        <div class="st-dialog-actions"><button type="button" class="st-btn primary" onclick={takeOver}>在这里继续</button></div>
      </div>
    </dialog>
  {/if}
  <Drop />
  {#if ui.newDoc}<NewDoc />{/if}
  {#if ui.commit}<CommitDialog />{/if}
  {#if ui.shortcuts}<Shortcuts />{/if}

  <div class="st-toasts" aria-live="polite">
    {#each ui.toasts as t (t.id)}
      <div class={['st-toast', t.kind]} out:toastOut animate:reflow>
        <span>{t.text}</span>
        <button type="button" onclick={() => dismiss(t.id)} aria-label="关闭"><Ico name="close" small /></button>
      </div>
    {/each}
  </div>
</div>

<svelte:head><title>写作室 - {site.title}</title></svelte:head>
