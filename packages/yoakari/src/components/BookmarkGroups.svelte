<script lang="ts">
  // The bookmarks page's groups of link tiles (`bookmarks` option). The site renders them without any script
  // (routes/bookmarks.astro); the studio draws them live beside the settings.
  import type { YoakariConfig } from '../config.ts';
  import '../styles/pages.css';
  import { hostOf, tileImg } from '../utils/tiles.ts';
  import { toneOf } from '../utils/tone.ts';

  type Bookmarks = NonNullable<YoakariConfig['bookmarks']>;
  interface Props { page: Bookmarks }
  let { page }: Props = $props();

  const iconOf = (item: Bookmarks['groups'][number]['items'][number]) =>
    item.icon || (page.favicon ? page.favicon.replace('{domain}', new URL(item.url).host) : undefined);
</script>

{#each page.groups as group, i (i)}
  <section class="bm-group" id="bm-{i}" aria-labelledby="bm-{i}-h">
    <header class="bm-head">
      <h2 id="bm-{i}-h"><svg class="i" aria-hidden="true"><use href="#i-{group.icon ?? 'flower'}" /></svg>{group.name}</h2>
      {#if group.description}<p>{group.description}</p>{/if}
    </header>
    <ul class="bm-grid">
      {#each group.items as item, j (j)}
        {@const src = iconOf(item)}
        <li>
          <a class="card bm-card" href={item.url} target="_blank" rel="noopener" style:--tone={toneOf(item.title)}>
            <span class="bm-icon" aria-hidden="true">
              <!-- the letter shows until the icon has loaded, and stays when there is none or it fails -->
              <span>{item.title.slice(0, 1)}</span>
              {#if src}{@html tileImg(src, { noReferrer: true })}{/if}
            </span>
            <span class="bm-text">
              <span class="bm-title">{item.title}</span>
              {#if item.description}<span class="bm-desc">{item.description}</span>{/if}
              <span class="bm-host">{hostOf(item.url)}<svg class="i s" aria-hidden="true"><use href="#i-link" /></svg></span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  </section>
{/each}
