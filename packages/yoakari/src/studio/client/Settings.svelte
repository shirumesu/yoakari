<script lang="ts">
  // 站点设置: the theme's options (yoakari.config.json) as a form, one section at a time (or the fields a search
  // finds across all of them). Changes go into the studio's commit with everything else; committing rebuilds
  // the site with them. A signed-in user's first visit (per browser and repository) offers the quick-start wizard.
  import { z } from 'astro/zod';
  import { configSchema } from '../../config.ts';
  import { signedIn } from './account.svelte.ts';
  import { downloadSettings } from './download.ts';
  import { buildInfo, configPath, site, studio } from './env.ts';
  import Field, { type Schema } from './Field.svelte';
  import Ico from './Ico.svelte';
  import PagePreview, { isPreviewPage } from './PagePreview.svelte';
  import SplitBar from './SplitBar.svelte';
  import { split, togglePreview } from './split.svelte.ts';
  import { resetSettings, setSettings, settings, settingsDirty, settingsProblems, settingsText, usedUploads } from './settings.svelte.ts';
  import { failHere } from './ui.svelte.ts';
  import Wizard from './Wizard.svelte';

  interface Props { oncommit: () => void }
  let { oncommit }: Props = $props();

  const root = z.toJSONSchema(configSchema, { io: 'input' }) as Schema;
  // `$schema` only points editors at the schema; not a setting
  const options = Object.fromEntries(Object.entries(root.properties ?? {}).filter(([k]) => k !== '$schema'));

  type Group = { title: string; hint: string; keys: string[] };
  /** The sections, in three parts of the menu; options no section names land in 其他, so new ones still show up. */
  const PARTS: Array<[string, Group[]]> = [
    ['基本', [
      { title: '站点', hint: '名称、简介、图标、语言和时区', keys: ['title', 'subtitle', 'description', 'favicon', 'lang', 'timezone', 'since', 'license'] },
      { title: '外观', hint: '主色、首页文章列表、侧栏和字体', keys: ['hue', 'seasons', 'listStyle', 'sidebar', 'sidebarTabs', 'webFonts', 'customCss'] },
      { title: '横幅与氛围', hint: '首页横幅、公告、樱花和离开页面时的标题', keys: ['hero', 'notice', 'petals', 'clickPetals', 'awayTitle'] },
      { title: '作者', hint: '资料卡和社交链接', keys: ['author', 'socials'] },
      { title: '导航', hint: '顶栏里的链接和下拉菜单', keys: ['nav'] },
      { title: '文章', hint: '分页、换行、过时提醒和代码块', keys: ['postsPerPage', 'breaks', 'outdatedAfter', 'code'] },
    ]],
    ['页面', [
      { title: '书签页', hint: '分组收藏的网站', keys: ['bookmarks'] },
      { title: '番组页', hint: 'Bangumi 上看过、在看、想看的', keys: ['bangumi'] },
      { title: '动态页', hint: '几句话、几张图片的短动态', keys: ['moments'] },
      { title: '项目页', hint: '做过的项目', keys: ['projects'] },
      { title: '友链页', hint: '朋友们的网站和最新文章', keys: ['friends'] },
    ]],
    ['功能', [
      { title: '评论与统计', hint: 'Waline 评论、访问统计和关注', keys: ['waline', 'analytics', 'follow'] },
      { title: '音乐', hint: '页面角落的播放器', keys: ['music'] },
      { title: '写作室', hint: '这个写作室读写的仓库和目录', keys: ['studio'] },
    ]],
  ];
  const named = new Set(PARTS.flatMap(([, gs]) => gs.flatMap((g) => g.keys)));
  const rest = Object.keys(options).filter((k) => !named.has(k));
  const parts: Array<[string, Group[]]> = PARTS.map(([t, gs]): [string, Group[]] => [t, gs.map((g) => ({ ...g, keys: g.keys.filter((k) => k in options) })).filter((g) => g.keys.length)]);
  if (rest.length) parts[parts.length - 1][1].push({ title: '其他', hint: '主题新加的设置', keys: rest });
  const groups = parts.flatMap(([, gs]) => gs);

  const problems = $derived.by(() => {
    settings.data;
    return settingsProblems();
  });
  const dirty = $derived(settingsDirty());
  const uploads = $derived(usedUploads());
  const base = $derived(settings.baseText ? (JSON.parse(settings.baseText) as Record<string, unknown>) : {});
  const changed = (k: string) => JSON.stringify(settings.data?.[k]) !== JSON.stringify(base[k]);
  const problemsIn = (keys: string[]) => [...problems.keys()].filter((p) => keys.includes(p.split('.')[0])).length;

  // the studio itself shows the hue being picked (and goes back when the edit is undone)
  $effect(() => {
    const hue = settings.data?.hue;
    document.documentElement.style.setProperty('--h', String(typeof hue === 'number' ? hue : site.hue));
  });

  let active = $state(groups[0].title);
  const group = $derived(groups.find((g) => g.title === active) ?? groups[0]);
  /** A page of the site (书签页, 项目页…) is shown beside its settings. */
  const preview = $derived.by(() => {
    const k = group.keys[0];
    return !found && group.keys.length === 1 && isPreviewPage(k) ? k : null;
  });
  let main = $state<HTMLElement>();
  function show(title: string) {
    active = title;
    q = '';
    main?.scrollTo({ top: 0 });
  }

  /* search: the options whose name, description or key (or those of anything inside them) has the words */
  let q = $state('');
  const text = (s: Schema | undefined): string =>
    s ? [s.title, s.description, ...Object.entries(s.properties ?? {}).flatMap(([k, v]) => [k, text(v)]), text(s.items), ...(s.anyOf ?? []).map(text)].filter(Boolean).join(' ') : '';
  const found = $derived.by(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    return groups
      .map((g) => ({ ...g, keys: g.keys.filter((k) => words.every((w) => `${k} ${text(options[k])}`.toLowerCase().includes(w))) }))
      .filter((g) => g.keys.length);
  });

  /* the quick-start wizard: offered once per browser and repository, after signing in */
  const WIZARD_SEEN = `yoakari-studio-wizard:${studio.repo}`;
  let wizard = $state<'intro' | 'steps' | null>(null);
  $effect(() => {
    if (signedIn() && settings.data && !settings.loading && wizard === null && !localStorage.getItem(WIZARD_SEEN)) wizard = 'intro';
  });

  const setKey = (k: string, v: unknown) => {
    const next = { ...settings.data };
    if (v === undefined) delete next[k];
    else next[k] = v;
    setSettings(next);
  };

  /** why 还原 or 下载 just failed, under the buttons */
  let actionError = $state('');
  function download() {
    actionError = '';
    downloadSettings(buildInfo.configFile!, settingsText(), uploads).catch((err) => (actionError = failHere(err, '下载失败')));
  }
  function reset() {
    if (!confirm('放弃对设置的所有修改？')) return;
    actionError = '';
    resetSettings(signedIn()).catch((err) => (actionError = failHere(err, '还原设置失败')));
  }
</script>

{#snippet fields(keys: string[], solo: boolean)}
  {#each keys as k (k)}
    <Field schema={options[k]} value={settings.data![k]} set={(v) => setKey(k, v)} path={k} name={k} required={root.required?.includes(k) ?? false} {problems} {solo} />
  {/each}
{/snippet}

<div class="st-settings">
  {#if !configPath}
    <section class="st-empty">
      <h1>这个站点的设置写在 astro.config 里</h1>
      <p>网页上只能改 <code>yoakari.config.json</code>：把 <code>yoakari({'{…}'})</code> 里的对象搬进项目根目录的 <code>yoakari.config.json</code>，再把 astro.config 里改成 <code>yoakari()</code>。</p>
    </section>
  {:else if !settings.data}
    <section class="st-empty"><p class="st-muted">{settings.loading ? '读取设置中…' : '还没有读到设置'}</p></section>
  {:else}
    <nav class="st-set-nav" aria-label="设置分组">
      <div class="st-side-search">
        <Ico name="search" small />
        <input type="search" bind:value={q} placeholder="搜索设置…" aria-label="搜索设置" />
      </div>
      {#each parts as [part, gs] (part)}
        <h2>{part}</h2>
        {#each gs as g (g.title)}
          {@const n = problemsIn(g.keys)}
          <button type="button" class:on={!found && active === g.title} aria-current={!found && active === g.title ? 'page' : undefined} onclick={() => show(g.title)}>
            {g.title}
            {#if n}<span class="st-count" title={`${n} 处要改`}>{n}</span>{:else if g.keys.some(changed)}<span class="st-dot" title="有修改"></span>{/if}
          </button>
        {/each}
      {/each}
      <button type="button" class="st-link st-wiz-open" onclick={() => (wizard = 'steps')}><svg class="i s flower" aria-hidden="true"><use href="#i-flower" /></svg>快速设置向导</button>
    </nav>

    <!-- the settings, and beside them (or above, in a narrow window) the preview of a page; the bar between them
         shares the space (split.svelte.ts) -->
    <div class={['st-set-split', preview && 'has-pv', split.stacked && 'stacked', split.dragging && 'dragging', split.snap && `snap-${split.snap}`, preview && split.share === 1 && 'whole']}
      style:--pv={preview ? split.share : 0}>
    <div class="st-set-main" bind:this={main}>
      <header class="st-set-head">
        <div>
          <!-- narrow screens have no menu on the left: the sections, the search and the wizard are up here -->
          <div class="st-set-pick">
            <select aria-label="设置分组" value={found ? '' : active} onchange={(e) => show(e.currentTarget.value)}>
              {#if found}<option value="" disabled>搜索结果</option>{/if}
              {#each parts as [part, gs] (part)}
                <optgroup label={part}>
                  {#each gs as g (g.title)}
                    {@const n = problemsIn(g.keys)}
                    <option value={g.title}>{g.title}{n ? `（${n} 处要改）` : g.keys.some(changed) ? ' ·' : ''}</option>
                  {/each}
                </optgroup>
              {/each}
            </select>
            <input type="search" bind:value={q} placeholder="搜索设置…" aria-label="搜索设置" />
            <button type="button" class="st-icon" onclick={() => (wizard = 'steps')} title="快速设置向导" aria-label="快速设置向导"><svg class="i s flower" aria-hidden="true"><use href="#i-flower" /></svg></button>
          </div>
          <h1>{found ? `搜索「${q.trim()}」` : group.title}</h1>
          <p class="st-muted">
            {#if found}找到 {found.reduce((n, g) => n + g.keys.length, 0)} 项{:else}{group.hint}{/if}
            · <code>{configPath}</code>{settings.loading ? ' · 读取中…' : signedIn() ? '' : ' · 构建时的版本（登录后读仓库里最新的）'}
          </p>
        </div>
        <div class="st-actions">
          {#if dirty}<span class="st-badge warn">有修改</span>{/if}
          {#if preview}
            <button type="button" class="st-btn ghost" aria-pressed={split.share > 0} onclick={togglePreview} title={split.share > 0 ? '收起右边的页面预览' : '在旁边看这一页的样子'}><Ico name="eye" small />预览</button>
          {/if}
          <button type="button" class="st-btn ghost" onclick={reset} disabled={!dirty} title="放弃所有没提交的设置修改"><Ico name="undo" small />还原</button>
          <button type="button" class="st-btn ghost" onclick={download} title={uploads.length ? '设置文件和上传的图片打包成 zip，解压到站点目录' : '下载 yoakari.config.json，替换项目里的文件'}><Ico name="download" small />下载</button>
          <button type="button" class={['st-btn', dirty && 'primary']} onclick={oncommit} disabled={!dirty || problems.size > 0}
            title={problems.size ? '先改好标红的设置' : dirty ? '和文章的修改一起提交' : '没有修改'}><Ico name="send" small />提交</button>
        </div>
      </header>
      {#if actionError}<p class="st-alert" role="alert"><Ico name="alert" small />{actionError}</p>{/if}

      {#if uploads.length && !signedIn()}
        <p class="st-conflict"><Ico name="info" small />有 {uploads.length} 张上传的图片存在这个浏览器里，登录后才能和设置一起提交。现在下载的话，图片会和设置文件一起打包。</p>
      {/if}
      {#if settings.stale}
        <p class="st-conflict"><Ico name="alert" small />这些修改是在旧版本的设置上做的，仓库里的设置后来又被改过。提交时会提醒你是否覆盖。</p>
      {/if}
      {#if problems.size}
        <ul class="st-issues">
          {#each [...problems] as [p, msgs] (p)}<li><Ico name="alert" small /><code>{p || '（整体）'}</code> {msgs.join('；')}</li>{/each}
        </ul>
      {/if}

      {#if found}
        {#each found as g (g.title)}
          <section class="st-set-group">
            <h2><button type="button" class="st-link" onclick={() => show(g.title)}>{g.title}<Ico name="right" small /></button></h2>
            {@render fields(g.keys, false)}
          </section>
        {:else}
          <p class="st-muted">没有找到。换个说法试试，比如「颜色」「评论」「导航」。</p>
        {/each}
      {:else}
        {#key group.title}<section class="st-set-group">{@render fields(group.keys, group.keys.length === 1)}</section>{/key}
      {/if}
    </div>
    {#if preview}
      <SplitBar />
      {#if split.share > 0}<PagePreview page={preview} />{/if}
    {/if}
    </div>
  {/if}
</div>

{#if wizard && settings.data}
  <Wizard {root} intro={wizard === 'intro'} onseen={() => localStorage.setItem(WIZARD_SEEN, '1')} onclose={() => (wizard = null)}
    oncommit={() => { wizard = null; oncommit(); }} ondownload={download} />
{/if}
