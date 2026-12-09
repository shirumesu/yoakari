<script lang="ts">
  // A date field of the frontmatter, shown in the site's time zone and written back with its offset
  // (2026-04-10T16:12:00+08:00). An optional one (`addText`) can be added and removed.
  import { site } from './env.ts';
  import { isoInZone } from './frontmatter.ts';

  interface Props { label: string; value: unknown; set: (v: string | undefined) => void; addText?: string }
  let { label, value, set, addText }: Props = $props();

  const tz = site.timezone;
  const local = $derived.by(() => {
    if (!value) return '';
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? '' : isoInZone(d, tz).slice(0, 16);
  });
  function fromLocal(v: string) {
    const offset = isoInZone(new Date(`${v}:00Z`), tz).slice(19);
    return `${v}:00${offset}`;
  }
  const now = () => isoInZone(new Date(), tz);
</script>

<div class="fld">
  <span>{label}</span>
  {#if value || !addText}
    <div class="row">
      <input type="datetime-local" value={local} onchange={(e) => e.currentTarget.value && set(fromLocal(e.currentTarget.value))} />
      <button type="button" class="st-link" onclick={() => set(now())}>现在</button>
      {#if addText}<button type="button" class="st-link" onclick={() => set(undefined)}>去掉</button>{/if}
    </div>
    {#if !addText}<small>{tz}</small>{/if}
  {:else}
    <button type="button" class="st-link" onclick={() => set(now())}>{addText}</button>
  {/if}
</div>
