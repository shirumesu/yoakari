<script lang="ts">
  // The projects page's cards (`projects` option): a card per project with its state and tags.
  // The site renders them without any script (routes/projects.astro); the studio draws them live beside the settings.
  import { projectStatus, type YoakariConfig } from '../config.ts';
  import '../styles/pages.css';
  import '../styles/projects.css';
  import { hostOf, tileImg } from '../utils/tiles.ts';
  import { toneOf } from '../utils/tone.ts';

  type Project = NonNullable<YoakariConfig['projects']>['items'][number];
  interface Props { items: Project[] }
  let { items }: Props = $props();
</script>

<ul class="pj-grid">
  {#each items as p, i (i)}
    <li>
      <article class="card pj-card {p.status}" style:--tone={toneOf(p.title)}>
        <header>
          <span class="bm-icon" aria-hidden="true">
            <span>{p.title.slice(0, 1)}</span>
            {#if p.icon}{@html tileImg(p.icon)}{/if}
          </span>
          <div>
            <h2><a href={p.url} target="_blank" rel="noopener">{p.title}</a></h2>
            <span class="pj-status">{projectStatus[p.status]}</span>
          </div>
        </header>
        {#if p.description}<p class="pj-desc">{p.description}</p>{/if}
        {#if p.tags.length}<p class="pj-tags">{#each p.tags as t, j (j)}<span>{t}</span>{/each}</p>{/if}
        <footer>
          <a href={p.url} target="_blank" rel="noopener">{hostOf(p.url)}<svg class="i s" aria-hidden="true"><use href="#i-external" /></svg></a>
        </footer>
      </article>
    </li>
  {/each}
</ul>
