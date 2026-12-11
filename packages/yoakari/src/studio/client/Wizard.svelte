<script lang="ts">
  // 快速设置向导: a few steps over the options a new site changes first. It edits the same draft as the form
  // (setSettings), so the 有修改 badge, 还原 and 提交 work as usual; whatever it does not ask about keeps its default.
  import { onMount } from 'svelte';
  import { signedIn } from './account.svelte.ts';
  import type { Schema } from './Field.svelte';
  import Ico from './Ico.svelte';
  import ImagePick from './ImagePick.svelte';
  import { docUrl, titleOf } from './kinds.ts';
  import { modal } from './modal.ts';
  import { leave } from './motion.ts';
  import { setSettings, settings, settingsProblems, usedUploads } from './settings.svelte.ts';
  import { previewOf } from './site-images.svelte.ts';
  import { repo } from './ui.svelte.ts';
  import { changedSettings, getPath, type Link, navChoices, RSS, setPath, SOCIALS, withLink } from './wizard.ts';

  interface Props {
    root: Schema;
    /** Opened by itself on a first visit: ask before starting. */
    intro: boolean;
    /** The first-visit question was answered (either way). */
    onseen: () => void;
    onclose: () => void;
    /** 提交 on the last step: the settings page's commit dialog. */
    oncommit: () => void;
    ondownload: () => void;
  }
  let { root, intro, onseen, onclose, oncommit, ondownload }: Props = $props();

  const STEPS = ['站点', '你', '首页横幅', '颜色', '可选功能', '完成'];
  let step = $state(0);

  if (!settings.data || settings.baseText === null) throw new Error('设置还没读到，不能打开向导');
  const data = $derived(settings.data!);
  const base = $derived(JSON.parse(settings.baseText!) as Record<string, unknown>);
  const options = $derived(root.properties!);
  const get = (...path: string[]) => getPath(data, path);
  const text = (...path: string[]) => {
    const v = get(...path);
    return typeof v === 'string' ? v : '';
  };
  const put = (path: string[], v: unknown) => setSettings(setPath(settings.data!, path, v));
  /** A text option is left out when emptied; a required one stays as '' (and shows its problem). */
  const putText = (path: string[], v: string, required = false) => put(path, v === '' && !required ? undefined : v);
  /** An option with a default: going back to the default leaves it out again, unless the file spelled it out. */
  const putChoice = (path: string[], v: unknown, fallback: unknown) => put(path, v === fallback && getPath(base, path) === undefined ? undefined : v);

  const problems = $derived.by(() => {
    settings.data;
    return settingsProblems();
  });

  /* 站点 */
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = Intl.supportedValuesOf('timeZone');
  /** Intl throws a RangeError for a time zone it does not know, which is the check the build will hit too. */
  function zoneKnown(zone: string) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch (err) {
      if (err instanceof RangeError) return false;
      throw err;
    }
  }
  const zone = $derived(text('timezone') || String(options.timezone.default));
  const days = $derived.by(() => {
    const t = Date.parse(text('since'));
    return Number.isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
  });

  /* 你 */
  const name = $derived(text('author', 'name'));
  const avatar = $derived(previewOf(text('author', 'avatar')));
  // the textarea keeps its own text (an empty line being typed is not in the option yet)
  let bioText = $state(((getPath(settings.data, ['author', 'bio']) as string[] | undefined) ?? []).join('\n'));
  function setBio(v: string) {
    bioText = v;
    const lines = v.split('\n').map((l) => l.trim()).filter(Boolean);
    put(['author', 'bio'], lines.length ? lines : undefined);
  }
  const socials = $derived((get('socials') as Link[] | undefined) ?? []);
  const socialValue = (read: RegExp) => {
    for (const l of socials) {
      const m = read.exec(l.href);
      if (m) return m[1] ?? '';
    }
    return '';
  };
  const setSocials = (list: Link[]) => put(['socials'], list.length ? list : undefined);

  /* 首页横幅 */
  const hero = $derived(previewOf(text('hero', 'image')));

  /* 颜色 */
  const SEASONS = [['spring', '春'], ['summer', '夏'], ['autumn', '秋'], ['winter', '冬']] as const;
  const seasons = $derived({ ...(options.seasons.default as Record<string, number>), ...((get('seasons') as Record<string, number> | undefined) ?? {}) });
  const hue = $derived(typeof get('hue') === 'number' ? (get('hue') as number) : (options.hue.default as number));
  const listStyle = $derived(text('listStyle') || String(options.listStyle.default));
  const listLabels = $derived(options.listStyle['x-labels']!);

  /* 可选功能 */
  const pages = $derived(
    repo.docs.filter((d) => d.kind === 'pages').map((d): Link => ({ label: titleOf(d), href: docUrl(d)!, icon: d.slug === 'about' ? 'user' : 'file' })),
  );
  const nav = $derived((get('nav') as Link[] | undefined) ?? (options.nav.default as Link[]));
  const choices = $derived(navChoices(data, root, pages));
  const toggleNav = (link: Link, on: boolean) => put(['nav'], on ? [...nav, link] : nav.filter((l) => l.href !== link.href));

  /* 完成 */
  const changes = $derived(changedSettings(root, base, data));
  const uploads = $derived(usedUploads());

  function go(n: number) {
    step = n;
    // 时区 starts as the browser's when the options do not name one
    if (n === 1 && get('timezone') === undefined) put(['timezone'], browserZone);
  }
  function start() {
    onseen();
    go(1);
  }
  function later() {
    onseen();
    onclose();
  }

  let dialog = $state<HTMLElement>();
  onMount(() => {
    if (!intro) go(1);
    dialog?.focus();
  });
  // Esc or a press beside the box: the first-visit question counts as answered with 以后再说
  const dismiss = () => (step === 0 ? later() : onclose());
</script>

{#snippet errors(path: string)}
  {#each problems.get(path) ?? [] as e (e)}<small class="st-err">{e}</small>{/each}
{/snippet}

<dialog class="st-modal" aria-labelledby="st-wiz-title" {@attach modal(dismiss, { outside: false })} out:leave|global>
  <div class={['st-dialog', 'st-wiz', step === 0 && 'intro']} tabindex="-1" bind:this={dialog}>
    {#if step === 0}
      <svg class="i flower" aria-hidden="true"><use href="#i-flower" /></svg>
      <h2 id="st-wiz-title">第一次来？用几步把站点设置好</h2>
      <p>站点名称、你的资料、首页横幅、颜色和几个常用功能，两三分钟就好。每一步都能跳过，没问到的都保持默认，之后随时可以在设置页细调。</p>
      <div class="st-dialog-actions">
        <button type="button" class="st-btn" onclick={later}>以后再说</button>
        <button type="button" class="st-btn primary" onclick={start}>开始</button>
      </div>
    {:else}
      <header>
        <h2 id="st-wiz-title">快速设置</h2>
        <ol class="st-wiz-steps">
          {#each STEPS as s, i (s)}
            <li><button type="button" class:on={step === i + 1} class:done={step > i + 1} aria-current={step === i + 1 ? 'step' : undefined} onclick={() => go(i + 1)}><b>{i + 1}</b>{s}</button></li>
          {/each}
        </ol>
      </header>

      <div class="st-wiz-body">
        {#if step === 1}
          <div class="st-wiz-cols">
            <div>
              <label class="fld"><span>站点名称</span><input value={text('title')} oninput={(e) => putText(['title'], e.currentTarget.value, true)} placeholder="比如：雪見の小屋" /></label>
              {@render errors('title')}
              <label class="fld"><span>副标题</span><input value={text('subtitle')} oninput={(e) => putText(['subtitle'], e.currentTarget.value)} placeholder="标题上方的一小行，比如罗马音" /></label>
              <label class="fld"><span>一句话简介</span><input value={text('description')} oninput={(e) => putText(['description'], e.currentTarget.value)} placeholder="搜索结果和分享卡片里显示" /></label>
              <div class="st-wiz-row">
                <label class="fld"><span>建站日期</span><input type="date" value={text('since')} onchange={(e) => putText(['since'], e.currentTarget.value)} /></label>
                <label class="fld">
                  <span>时区</span>
                  <input value={text('timezone')} oninput={(e) => putText(['timezone'], e.currentTarget.value.trim())} list="st-wiz-zones" class:bad={!zoneKnown(zone)} spellcheck="false" />
                  <datalist id="st-wiz-zones">{#each zones as z (z)}<option value={z}></option>{/each}</datalist>
                </label>
              </div>
              {#if !zoneKnown(zone)}<small class="st-err">不认识这个时区，写成 Asia/Shanghai 这样的形式</small>
              {:else if zone !== browserZone}<button type="button" class="st-link tiny" onclick={() => put(['timezone'], browserZone)}>用这台电脑的时区（{browserZone}）</button>{/if}
              {@render errors('since')}
            </div>
            <div class="st-wiz-preview" aria-hidden="true">
              <div class="tab"><svg class="i s" style="color:var(--primary)"><use href="#i-flower" /></svg><span>某篇文章 - {text('title') || '站点名称'}</span></div>
              <div class="hero">
                {#if text('subtitle')}<small>{text('subtitle')}</small>{/if}
                <b>{text('title') || '站点名称'}</b>
                {#if text('description')}<p>{text('description')}</p>{/if}
              </div>
              <p class="foot">
                © {text('since').slice(0, 4) || new Date().getFullYear()}{text('since') && text('since').slice(0, 4) !== String(new Date().getFullYear()) ? `–${new Date().getFullYear()}` : ''} {name}
                {#if days !== null}· 已运行 {days} 天{/if}
              </p>
              <p class="foot">日期按 {zone} 显示</p>
            </div>
          </div>
        {:else if step === 2}
          <div class="st-wiz-cols">
            <div>
              <label class="fld"><span>名字</span><input value={name} oninput={(e) => putText(['author', 'name'], e.currentTarget.value, true)} placeholder="署名和资料卡上显示" /></label>
              {@render errors('author.name')}
              <div class="fld"><span>头像</span><ImagePick value={text('author', 'avatar') || undefined} set={(v) => put(['author', 'avatar'], v)} /></div>
              <label class="fld"><span>简介</span><textarea rows="3" value={bioText} oninput={(e) => setBio(e.currentTarget.value)} placeholder="每行一句，显示在资料卡上"></textarea></label>
            </div>
            <div class="st-wiz-preview" aria-hidden="true">
              <div class="card">
                <span class="ava" style={avatar && 'url' in avatar ? `background-image:url(${JSON.stringify(avatar.url)})` : ''}>{avatar && 'url' in avatar ? '' : (text('author', 'avatarText') || name).slice(0, 1)}</span>
                <b>{name || '你的名字'}</b>
                {#each bioText.split('\n').filter((l) => l.trim()) as line, i (i)}<p>{line}</p>{/each}
                <div class="soc">{#each socials as s (s.href)}<span><Ico name={s.icon ?? 'link'} small /></span>{/each}</div>
              </div>
            </div>
          </div>
          <div class="fld">
            <span>社交链接</span>
            <div class="st-wiz-socials">
              {#each SOCIALS as s (s.label)}
                <label><Ico name={s.icon} small /><span>{s.label}</span>
                  <input value={socialValue(s.read)} placeholder={s.hint} spellcheck="false"
                    oninput={(e) => { const v = e.currentTarget.value.trim(); setSocials(withLink(socials, s.read, v ? { label: s.label, href: s.href(v), icon: s.icon } : null)); }} />
                </label>
              {/each}
              <label class="st-switch"><input type="checkbox" checked={socials.some((l) => RSS.read.test(l.href))}
                onchange={(e) => setSocials(withLink(socials, RSS.read, e.currentTarget.checked ? { label: RSS.label, href: RSS.href, icon: RSS.icon } : null))} /><span></span>RSS 订阅按钮</label>
            </div>
            <small>资料卡下面的圆形图标；别的链接（微博、Twitter…）可以在设置页的「社交链接」里加</small>
          </div>
        {:else if step === 3}
          <div class="st-wiz-cols">
            <div>
              <div class="fld"><span>背景图</span><ImagePick value={text('hero', 'image') || undefined} set={(v) => put(['hero', 'image'], v)} /><small>横图效果最好；不放就是柔和的渐变</small></div>
              <label class="fld"><span>标语</span><input value={text('hero', 'motto')} oninput={(e) => putText(['hero', 'motto'], e.currentTarget.value)} placeholder="首页标题下的一行字" /></label>
              <label class="fld"><span>图片署名</span><input value={text('hero', 'credit')} oninput={(e) => putText(['hero', 'credit'], e.currentTarget.value)} placeholder="比如：插画 @某某" /></label>
            </div>
            <div class="st-wiz-preview" aria-hidden="true">
              <div class="banner" style={hero && 'url' in hero ? `background-image:url(${JSON.stringify(hero.url)})` : ''}>
                {#if text('subtitle')}<small>{text('subtitle')}</small>{/if}
                <b>{text('title') || '站点名称'}</b>
                {#if text('hero', 'motto')}<p>{text('hero', 'motto')}</p>{/if}
                {#if text('hero', 'credit')}<span class="credit">{text('hero', 'credit')}</span>{/if}
              </div>
            </div>
          </div>
        {:else if step === 4}
          <div class="fld">
            <span>主色相</span>
            <div class="st-wiz-seasons">
              {#each SEASONS as [k, label] (k)}
                <button type="button" class:on={hue === seasons[k]} style={`--sw:${seasons[k]}`} onclick={() => put(['hue'], seasons[k])}><i></i>{label}</button>
              {/each}
            </div>
            <div class="f-hue">
              <input type="range" min="0" max="360" value={hue} oninput={(e) => put(['hue'], Number(e.currentTarget.value))} aria-label="色相" />
              <span class="swatch" style={`--sw:${hue}`}></span>
              <input type="number" min="0" max="360" value={hue} oninput={(e) => e.currentTarget.value !== '' && put(['hue'], Number(e.currentTarget.value))} aria-label="色相角" />
            </div>
            <small>写作室现在就是这个颜色；访客还能在调色板里换成四季色</small>
          </div>
          <div class="fld">
            <label class="st-switch"><input type="checkbox" checked={get('petals') !== false} onchange={(e) => putChoice(['petals'], e.currentTarget.checked, options.petals.default)} /><span></span>樱花飘落<small>访客可以自己关掉</small></label>
          </div>
          <div class="fld">
            <span>首页文章列表</span>
            <div class="st-wiz-lists" role="radiogroup" aria-label="首页文章列表">
              {#each Object.entries(listLabels) as [v, label] (v)}
                <button type="button" role="radio" aria-checked={listStyle === v} class:on={listStyle === v} onclick={() => putChoice(['listStyle'], v, options.listStyle.default)}>
                  <span class={['demo', v]}><i></i><i></i><i></i><i></i></span>{label}
                </button>
              {/each}
            </div>
          </div>
        {:else if step === 5}
          <label class="fld">
            <span>Bangumi 用户名</span>
            <input value={text('bangumi', 'user')} oninput={(e) => { const v = e.currentTarget.value.trim(); put(v ? ['bangumi', 'user'] : ['bangumi'], v || undefined); }} placeholder="bgm.tv 的用户名或数字 id" spellcheck="false" />
            <small>填了就生成番组页，列出你在 Bangumi 上看过、在看、想看的</small>
          </label>
          <label class="fld">
            <span>Waline 服务地址</span>
            <input type="url" value={text('waline', 'server')} oninput={(e) => { const v = e.currentTarget.value.trim(); put(v ? ['waline', 'server'] : ['waline'], v || undefined); }} placeholder="https://comments.example.com" spellcheck="false" />
            <small>填了就有评论、浏览量和点赞，动态页上访客也能留言（要先自己部署 Waline 服务端）</small>
          </label>
          {@render errors('waline.server')}
          <div class="fld">
            <label class="st-switch"><input type="checkbox" checked={get('moments') !== undefined} onchange={(e) => put(['moments'], e.currentTarget.checked ? (getPath(base, ['moments']) ?? {}) : undefined)} /><span></span>动态页<small>在写作室里发几句话、几张图片的短动态</small></label>
          </div>
          <div class="fld">
            <span>导航里显示</span>
            <div class="st-wiz-nav">
              {#each choices as c (c.href)}
                <label><input type="checkbox" checked={nav.some((l) => l.href === c.href)} onchange={(e) => toggleNav(c, e.currentTarget.checked)} /><Ico name={c.icon ?? 'link'} small />{c.label}<code>{c.href}</code></label>
              {/each}
            </div>
            <small>{signedIn() ? '站点里的页面也在这里；' : '登录后这里也会列出站点里的页面；'}顺序和别的链接可以在设置页的「导航」里调</small>
          </div>
        {:else}
          {#if changes.length}
            <p>这次改了这些设置：</p>
            <ul class="st-wiz-changes">
              {#each changes as c (c.title)}<li><b>{c.title}</b>{#if c.value}<span>{c.value}</span>{/if}</li>{/each}
            </ul>
          {:else}
            <p class="st-muted">还没有改动。可以回到前面几步，或者直接去设置页看看。</p>
          {/if}
          {#if uploads.length}
            <p class="st-muted">还要上传 {uploads.length} 张图片到 src/assets/：{uploads.map(([p]) => p.split('/').pop()).join('、')}{signedIn() ? '' : '（登录后才能提交；不登录可以下载设置，图片会一起打包）'}</p>
          {/if}
          {#if problems.size}
            <ul class="st-issues">{#each [...problems] as [p, msgs] (p)}<li><Ico name="alert" small /><code>{p || '（整体）'}</code> {msgs.join('；')}</li>{/each}</ul>
          {/if}
          <p class="st-muted">{signedIn() ? '提交后站点会重新构建，几分钟后就用上新设置。' : '还没有登录：可以下载设置文件替换项目里的，或者登录后再提交。'}</p>
        {/if}
      </div>

      <footer class="st-dialog-actions">
        {#if step > 1}<button type="button" class="st-btn" onclick={() => go(step - 1)}><Ico name="left" small />上一步</button>{/if}
        <span class="grow"></span>
        {#if step < STEPS.length}
          <button type="button" class="st-link" onclick={onclose}>先到这里</button>
          <button type="button" class="st-btn primary" onclick={() => go(step + 1)}>下一步<Ico name="right" small /></button>
        {:else}
          <button type="button" class="st-btn" onclick={onclose}>去设置页细调</button>
          {#if signedIn()}
            <button type="button" class="st-btn primary" onclick={oncommit} disabled={!changes.length || problems.size > 0}><Ico name="send" small />提交</button>
          {:else}
            <button type="button" class="st-btn primary" onclick={ondownload}><Ico name="download" small />下载设置</button>
          {/if}
        {/if}
      </footer>
    {/if}
  </div>
</dialog>
