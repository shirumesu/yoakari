<script lang="ts">
  // The projects page's wall (`projects` option): a tile per project, as big and with the effect its options say.
  // The site renders it without any script (routes/projects.astro) and client/wall.ts adds the pointer effects; the
  // studio draws it live beside the settings.
  import { projectStatus, type YoakariConfig } from '../config.ts';
  import '../styles/pages.css';
  import '../styles/projects.css';
  import { hostOf, tileImg } from '../utils/tiles.ts';
  import { toneOf } from '../utils/tone.ts';

  type Project = NonNullable<YoakariConfig['projects']>['items'][number];
  interface Props {
    items: Project[];
    /** The picture of each tile with the 图片 style, as the page can load it (made smaller at build time, or a preview in the studio). */
    photos: Array<string | undefined>;
  }
  let { items, photos }: Props = $props();
</script>

<div class="pj-wall">
  <ul class="pj-grid">
    {#each items as p, i (i)}
      <li class="pj pj-{p.size} pj-{p.style}" class:pj-dim={p.status === 'paused' || p.status === 'archived'}
        style:--tone={p.hue ?? toneOf(p.title)} style:--i={i}>
        <!-- the effect's layers: the picture, or three patches of light (projects.css) -->
        <span class="pj-fx" aria-hidden="true">
          {#if p.style === 'photo'}{#if photos[i]}<img src={photos[i]} alt="" loading="lazy" decoding="async" />{/if}{:else}<i></i><i></i><i></i>{/if}
        </span>
        <span class="bm-icon pj-icon" aria-hidden="true">
          <span>{p.title.slice(0, 1)}</span>
          {#if p.icon}{@html tileImg(p.icon)}{/if}
        </span>
        <span class="pj-status">{projectStatus[p.status]}</span>
        <h2 class="pj-name"><a href={p.url} target="_blank" rel="noopener">{p.title}</a></h2>
        {#if p.description}<p class="pj-desc">{p.description}</p>{/if}
        {#if p.tags.length}<p class="pj-tags">{#each p.tags as t (t)}<span>{t}</span>{/each}</p>{/if}
        <span class="pj-host">{hostOf(p.url)}<svg class="i s" aria-hidden="true"><use href="#i-external" /></svg></span>
      </li>
    {/each}
  </ul>
</div>
