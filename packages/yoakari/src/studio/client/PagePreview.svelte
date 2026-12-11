<script lang="ts" module>
  /** The settings sections that are a page of the site, and how the studio can show it. */
  export const previewPages = { bookmarks: 'live', projects: 'live', bangumi: 'site', moments: 'site', friends: 'site' } as const;
  export type PreviewPage = keyof typeof previewPages;
  export const isPreviewPage = (k: string): k is PreviewPage => k in previewPages;
</script>

<script lang="ts">
  // Beside the settings of a page: what the page looks like. The bookmarks and projects pages come from the
  // settings alone, so they are drawn live with the site's own components; the others need what the build fetches
  // (Bangumi collections, friends' feeds and screenshots, the moments), so the site's page as last published shows.
  import { wallPointer } from '../../client/wall.ts';
  import BookmarkGroups from '../../components/BookmarkGroups.svelte';
  import ProjectWall from '../../components/ProjectWall.svelte';
  import { configSchema } from '../../config.ts';
  import { site } from './env.ts';
  import Ico from './Ico.svelte';
  import { settings } from './settings.svelte.ts';
  import { previewOf } from './site-images.svelte.ts';
  import { split, toggleWhole } from './split.svelte.ts';

  interface Props { page: PreviewPage }
  let { page }: Props = $props();

  /** Widths the page is laid out at before being scaled down to the pane: the site's main column, and a desktop window. */
  const LIVE_WIDTH = 920;
  const SITE_WIDTH = 1280;

  const bookmarks = $derived(page === 'bookmarks' ? configSchema.shape.bookmarks.safeParse(settings.data?.bookmarks) : null);
  const projects = $derived(page === 'projects' ? configSchema.shape.projects.safeParse(settings.data?.projects) : null);
  const parsed = $derived(bookmarks ?? projects);
  /** The pictures of the 图片 tiles, as the settings form shows them (picked in the studio, in the repository, or a URL). */
  const photos = $derived((projects?.data?.items ?? []).map((p) => {
    const preview = p.image ? previewOf(p.image) : null;
    return preview && 'url' in preview ? preview.url : undefined;
  }));

  /** The page as the site has it now: the path in the settings it was built with. */
  const built = $derived(site[page]);
  const href = $derived(built ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${built.path}` : '');

  let paneWidth = $state(0);
  let paneHeight = $state(0);
  const live = $derived(previewPages[page] === 'live');
  const zoom = $derived(paneWidth ? Math.min(1, (paneWidth - 32) / (live ? LIVE_WIDTH : SITE_WIDTH)) : 1);
</script>

<aside class="st-pv" aria-label="页面预览">
  <header class="st-pv-head">
    <span class="st-pv-title"><Ico name="eye" small />预览</span>
    <small class="st-muted">{live ? '跟着修改实时更新' : '线上的样子：改动提交、重新构建后才更新'}</small>
    {#if href}<a class="st-link tiny" href={href} target="_blank" rel="noopener">打开页面<Ico name="external" small /></a>{/if}
    <button type="button" class="st-icon" onclick={toggleWhole} aria-pressed={split.share === 1} title={split.share === 1 ? '还原，和设置各占一边' : '预览占满，先把设置收起来'}
      aria-label={split.share === 1 ? '还原预览大小' : '预览占满'}><Ico name={split.share === 1 ? 'split' : 'focus'} small /></button>
  </header>
  <div class="st-pv-pane" bind:clientWidth={paneWidth} bind:clientHeight={paneHeight}>
    {#if live}
      {#if parsed && !parsed.success}
        <p class="st-pv-note"><Ico name="alert" small />设置里有标红的地方，改好后这里接着更新。</p>
      {:else if !parsed?.data}
        <p class="st-pv-note"><Ico name="info" small />这个页面还没开，启用后这里就有预览。</p>
      {:else}
        <!-- the tiles' pointer effects follow the mouse here too -->
        <div class="st-pv-site" style:width="{LIVE_WIDTH}px" style:zoom {@attach wallPointer}>
          {#if bookmarks?.data}<BookmarkGroups page={bookmarks.data} />{/if}
          {#if projects?.data}<ProjectWall items={projects.data.items} {photos} />{/if}
        </div>
      {/if}
    {:else if href}
      <iframe class="st-pv-frame" src={href} title="线上页面" loading="lazy"
        style:width="{SITE_WIDTH}px" style:height="{Math.max(0, paneHeight - 32) / zoom}px" style:zoom></iframe>
    {:else}
      <p class="st-pv-note"><Ico name="info" small />线上的网站还没有这个页面：启用后提交，重新构建完就能在这里看到。</p>
    {/if}
  </div>
</aside>
