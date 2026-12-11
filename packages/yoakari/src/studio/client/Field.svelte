<script lang="ts" module>
  // One field of the settings form, drawn from the JSON Schema of the theme's options (config.ts, with
  // the Chinese titles from .meta()). Objects and lists recurse, so new options show up without UI work.
  import type { FieldWidget } from '../../config.ts';

  export type Schema = {
    type?: string;
    title?: string;
    description?: string;
    default?: unknown;
    enum?: unknown[];
    const?: unknown;
    anyOf?: Schema[];
    properties?: Record<string, Schema>;
    required?: string[];
    items?: Schema;
    minimum?: number;
    maximum?: number;
    format?: string;
    'x-widget'?: FieldWidget;
    /** Chinese names of enum values (on the enum, or on an array of them). */
    'x-labels'?: Record<string, string>;
  };

  /** A fresh value for a field that is being switched on or added to a list. */
  export function initial(s: Schema): unknown {
    if (s.default !== undefined) return structuredClone(s.default);
    if (s.type === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of s.required ?? []) o[k] = initial(s.properties![k]);
      return o;
    }
    if (s.type === 'array') return [];
    if (s.type === 'boolean') return false;
    if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 0;
    if (s.enum) return s.enum[0];
    return '';
  }
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { iconNames } from '../../config.ts';
  import Field from './Field.svelte';
  import Ico from './Ico.svelte';
  import ImagePick from './ImagePick.svelte';

  interface Props {
    schema: Schema;
    value: unknown;
    set: (v: unknown) => void;
    path: string;
    name: string;
    required: boolean;
    problems: Map<string, string[]>;
    /** An object drawn without its own heading: one item of a list, under the list's tabs. */
    bare?: boolean;
    /** A top-level option that is its section's only one: the section already shows its title. */
    solo?: boolean;
  }
  let { schema, value, set, path, name, required, problems, bare = false, solo = false }: Props = $props();

  const label = $derived(schema.title ?? name);
  const errs = $derived(problems.get(path) ?? []);
  const kind = $derived(
    schema.anyOf ? 'union' : schema.type === 'object' ? 'object' : schema.type === 'array' ? 'array' : schema.type === 'boolean' ? 'boolean' : schema.type === 'number' || schema.type === 'integer' ? 'number' : schema.enum ? 'enum' : 'string',
  );
  const shown = $derived(value === undefined ? schema.default : value);
  const optionalAbsent = $derived(value === undefined && !required && schema.default === undefined);

  // lists
  const list = $derived((Array.isArray(shown) ? shown : []) as unknown[]);
  const move = (i: number, d: number) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  const setItem = (i: number, v: unknown) => set(list.map((x, j) => (j === i ? v : x)));
  const removeItem = (i: number) => set(list.filter((_, j) => j !== i));

  // a list of objects shows one item at a time, picked from its tabs; which one is this field's own state, so
  // editing the item (a new value from above) never closes it
  let picked = $state(0);
  const cur = $derived(Math.min(picked, list.length - 1));
  const hasProblem = (i: number) => [...problems.keys()].some((p) => p === `${path}.${i}` || p.startsWith(`${path}.${i}.`));
  function addItem() {
    const n = list.length;
    set([...list, initial(schema.items!)]);
    picked = n;
  }
  function moveCur(d: number) {
    const i = cur;
    move(i, d);
    picked = i + d;
  }
  const summary = (item: unknown) => {
    if (!item || typeof item !== 'object') return String(item ?? '');
    const o = item as Record<string, unknown>;
    return String(o.label ?? o.name ?? o.title ?? Object.values(o).find((v) => typeof v === 'string') ?? '');
  };

  // objects
  const obj = $derived((shown && typeof shown === 'object' ? shown : {}) as Record<string, unknown>);
  const setProp = (k: string, v: unknown) => {
    const next = { ...obj };
    if (v === undefined) delete next[k];
    else next[k] = v;
    set(next);
  };

  // strings: an empty optional field is left out of the file
  const setString = (v: string) => set(v === '' && !required ? undefined : v);

  /** An enum value as the reader knows it. */
  const labelOf = (v: unknown) => (schema['x-labels'] ?? schema.items?.['x-labels'])?.[String(v)] ?? String(v);
  // enum lists: the chosen values in order, then the ones that can be added
  const unused = $derived((schema.items?.enum ?? []).filter((o) => !list.includes(o)));
  let order = $state<HTMLElement>();
  /** Moving a value re-inserts its element, which loses the focus: put it back on the same button (or the other arrow at an end). */
  async function moveChip(i: number, d: number) {
    move(i, d);
    await tick();
    const chip = order?.children[i + d];
    const arrow = chip?.querySelector<HTMLButtonElement>(`[data-move="${d}"]:not(:disabled)`) ?? chip?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)');
    arrow?.focus();
  }

  let iconOpen = $state(false);
  const icons = $derived((schema.enum ?? iconNames) as string[]);
  const falseBranch = $derived(schema.anyOf?.some((b) => b.const === false) ?? false);
</script>

{#snippet head()}
  <div class="f-head">
    <span class="f-label">{label}{#if required}<b class="req" title="必填">*</b>{/if}</span>
    {#if value !== undefined && schema.default !== undefined && kind !== 'object'}
      <button type="button" class="st-link tiny" onclick={() => set(undefined)} title={`默认：${JSON.stringify(schema.default)}`}>恢复默认</button>
    {:else if value !== undefined && !required && schema['x-widget'] === 'hue'}
      <button type="button" class="st-link tiny" onclick={() => set(undefined)}>改回自动</button>
    {/if}
  </div>
  {#if schema.description}<small class="f-desc">{schema.description}</small>{/if}
{/snippet}

{#snippet errors()}
  {#each errs as e (e)}<small class="st-err">{e}</small>{/each}
{/snippet}

{#if kind === 'object'}
  {#if optionalAbsent}
    <div class="f f-off">
      <div>{@render head()}</div>
      <button type="button" class="st-btn" onclick={() => set(initial({ ...schema, default: undefined }))}><Ico name="plus" small />启用</button>
    </div>
  {:else}
    <!-- no box of its own: a heading, then the fields (an object inside another one hangs off a line on the left) -->
    <div class={['f', 'f-obj', !bare && !solo && 'sub']} role="group" aria-label={label || undefined}>
      {#if !bare}
        <!-- the only option of its section: the section shows the title, so the description takes its place -->
        <div class="f-obj-head">
          {#if solo}
            {#if schema.description}<small class="f-desc">{schema.description}</small>{/if}
          {:else}
            <span class="f-obj-title">{label}</span>
          {/if}
          {#if !required && schema.default === undefined}
            <button type="button" class="st-link tiny" onclick={() => set(undefined)}>不用了</button>
          {/if}
        </div>
        {#if !solo && schema.description}<small class="f-desc">{schema.description}</small>{/if}
      {/if}
      {@render errors()}
      <div class="f-kids">
        {#each Object.entries(schema.properties ?? {}) as [k, s] (k)}
          <Field schema={s} value={obj[k]} set={(v) => setProp(k, v)} path={path ? `${path}.${k}` : k} name={k} required={schema.required?.includes(k) ?? false} {problems} />
        {/each}
      </div>
    </div>
  {/if}
{:else if kind === 'array'}
  <div class="f f-arr">
    {@render head()}
    {@render errors()}
    {#if schema.items?.enum}
      <ol class="f-order" aria-label={`${label}（按顺序）`} bind:this={order}>
        {#each list as opt, i (opt)}
          <li>
            <button type="button" class="st-icon tiny" data-move="-1" disabled={i === 0} onclick={() => moveChip(i, -1)} aria-label={`${labelOf(opt)} 往前移`}><Ico name="left" small /></button>
            <span>{labelOf(opt)}</span>
            <button type="button" class="st-icon tiny" data-move="1" disabled={i === list.length - 1} onclick={() => moveChip(i, 1)} aria-label={`${labelOf(opt)} 往后移`}><Ico name="right" small /></button>
            <button type="button" class="st-icon tiny" onclick={() => removeItem(i)} aria-label={`去掉 ${labelOf(opt)}`}><Ico name="close" small /></button>
          </li>
        {:else}
          <li class="none">一个都没选</li>
        {/each}
      </ol>
      {#if unused.length}
        <div class="f-chips">
          {#each unused as opt (opt)}
            <button type="button" onclick={() => set([...list, opt])}><Ico name="plus" small />{labelOf(opt)}</button>
          {/each}
        </div>
      {/if}
    {:else if schema.items?.['x-widget'] === 'image'}
      <div class="f-images">
        {#each list as item, i (i)}
          <div class="item">
            <ImagePick value={typeof item === 'string' ? item : undefined} set={(v) => (v === undefined ? removeItem(i) : setItem(i, v))} compact />
            <div class="tools">
              <button type="button" class="st-icon tiny" disabled={i === 0} onclick={() => move(i, -1)} aria-label={`第 ${i + 1} 张往前移`}><Ico name="left" small /></button>
              <button type="button" class="st-icon tiny" disabled={i === list.length - 1} onclick={() => move(i, 1)} aria-label={`第 ${i + 1} 张往后移`}><Ico name="right" small /></button>
              <button type="button" class="st-icon tiny" onclick={() => removeItem(i)} aria-label={`去掉第 ${i + 1} 张`}><Ico name="trash" small /></button>
            </div>
            {#each problems.get(`${path}.${i}`) ?? [] as e (e)}<small class="st-err">{e}</small>{/each}
          </div>
        {/each}
        <div class="item">
          <!-- a new image goes to the end of the list -->
          {#key list.length}<ImagePick value={undefined} set={(v) => v && set([...list, v])} compact adding empty="加一张" />{/key}
        </div>
      </div>
    {:else if schema.items?.type === 'object'}
      <!-- one item at a time: its tab above, its fields below; nothing to open and close -->
      <div class="f-tabs" role="tablist" aria-label={label}>
        {#each list as item, i (i)}
          <button type="button" role="tab" class={['f-tab', i === cur && 'on', hasProblem(i) && 'bad']} aria-selected={i === cur} onclick={() => (picked = i)}>
            <span class="n">{i + 1}</span><span class="s">{summary(item) || '新的一项'}</span>
          </button>
        {/each}
        <button type="button" class="f-tab add" onclick={addItem}><Ico name="plus" small />加一项</button>
      </div>
      {#if cur >= 0}
        <div class="f-item" role="tabpanel">
          <div class="f-item-bar">
            <span>第 {cur + 1} 项，共 {list.length} 项</span>
            <button type="button" class="st-icon tiny" disabled={cur === 0} onclick={() => moveCur(-1)} aria-label="往前移"><Ico name="left" small /></button>
            <button type="button" class="st-icon tiny" disabled={cur === list.length - 1} onclick={() => moveCur(1)} aria-label="往后移"><Ico name="right" small /></button>
            <button type="button" class="st-icon tiny" onclick={() => removeItem(cur)} aria-label="删掉这一项"><Ico name="trash" small /></button>
          </div>
          <!-- another item starts afresh (a list inside it back on its first tab) -->
          {#key cur}
            <Field schema={schema.items} value={list[cur]} set={(v) => setItem(cur, v)} path={`${path}.${cur}`} name="" required={true} bare {problems} />
          {/key}
        </div>
      {/if}
    {:else}
      <ol class="f-lines">
        {#each list as item, i (i)}
          <li>
            <input value={String(item ?? '')} oninput={(e) => setItem(i, e.currentTarget.value)} />
            <button type="button" class="st-icon tiny" disabled={i === 0} onclick={() => move(i, -1)} aria-label="上移"><Ico name="up" small /></button>
            <button type="button" class="st-icon tiny" onclick={() => removeItem(i)} aria-label="删除"><Ico name="trash" small /></button>
            {#each problems.get(`${path}.${i}`) ?? [] as e (e)}<small class="st-err">{e}</small>{/each}
          </li>
        {/each}
      </ol>
      <button type="button" class="st-btn" onclick={() => set([...list, ''])}><Ico name="plus" small />加一行</button>
    {/if}
  </div>
{:else if kind === 'boolean'}
  <div class="f">
    <label class="st-switch"><input type="checkbox" checked={shown === true} onchange={(e) => set(e.currentTarget.checked)} /><span></span>{label}</label>
    {#if schema.description}<small class="f-desc">{schema.description}</small>{/if}
    {@render errors()}
  </div>
{:else if kind === 'number'}
  <div class="f">
    {@render head()}
    {#if schema['x-widget'] === 'hue' && optionalAbsent}
      <!-- an optional hue left out is picked automatically (a project's colour follows its name) -->
      <button type="button" class="st-btn" onclick={() => set(schema.minimum ?? 0)}><Ico name="plus" small />自己选</button>
    {:else if schema['x-widget'] === 'hue'}
      <div class="f-hue">
        <input type="range" min={schema.minimum ?? 0} max={schema.maximum ?? 360} value={Number(shown ?? 0)}
          oninput={(e) => set(Number(e.currentTarget.value))} />
        <span class="swatch" style={`--sw:${Number(shown ?? 0)}`}></span>
        <input type="number" min={schema.minimum} max={schema.maximum} value={Number(shown ?? 0)} oninput={(e) => e.currentTarget.value !== '' && set(Number(e.currentTarget.value))} />
      </div>
    {:else}
      <input type="number" min={schema.minimum} max={schema.maximum} step={schema.type === 'integer' ? 1 : 'any'} value={value === undefined ? '' : Number(value)}
        placeholder={schema.default !== undefined ? String(schema.default) : ''} oninput={(e) => set(e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
    {/if}
    {@render errors()}
  </div>
{:else if kind === 'enum'}
  <div class="f">
    {@render head()}
    {#if schema['x-widget'] === 'icon'}
      <div class="f-icon">
        <button type="button" class="st-btn" onclick={() => (iconOpen = !iconOpen)} aria-expanded={iconOpen}>
          {#if shown}<Ico name={String(shown)} small />{String(shown)}{:else}不用图标{/if}
        </button>
        {#if iconOpen}
          <div class="f-icon-grid">
            {#if !required}<button type="button" class:on={!shown} onclick={() => { set(undefined); iconOpen = false; }} title="不用图标"><Ico name="close" small /></button>{/if}
            {#each icons as ic (ic)}
              <button type="button" class:on={shown === ic} onclick={() => { set(ic); iconOpen = false; }} title={ic}><Ico name={ic} /></button>
            {/each}
          </div>
        {/if}
      </div>
    {:else if (schema.enum?.length ?? 0) <= 5}
      <!-- a few choices: one click each, no menu -->
      <div class="f-seg" role="group" aria-label={label}>
        {#if !required && schema.default === undefined}<button type="button" aria-pressed={shown === undefined} onclick={() => set(undefined)}>不设置</button>{/if}
        {#each schema.enum ?? [] as opt (opt)}
          <button type="button" aria-pressed={shown === opt} onclick={() => set(opt)}>{labelOf(opt)}</button>
        {/each}
      </div>
    {:else}
      <select value={shown ?? ''} onchange={(e) => set(e.currentTarget.value === '' ? undefined : e.currentTarget.value)}>
        {#if !required}<option value="">（不设置）</option>{/if}
        {#each schema.enum ?? [] as opt (opt)}<option value={opt}>{labelOf(opt)}</option>{/each}
      </select>
    {/if}
    {@render errors()}
  </div>
{:else if kind === 'union' && falseBranch}
  <div class="f">
    {@render head()}
    <div class="row">
      <label class="st-switch"><input type="checkbox" checked={shown !== false} onchange={(e) => set(e.currentTarget.checked ? undefined : false)} /><span></span>开启</label>
      {#if shown !== false}
        <input value={typeof value === 'string' ? value : ''} placeholder={typeof schema.default === 'string' ? schema.default : ''} oninput={(e) => setString(e.currentTarget.value)} />
      {/if}
    </div>
    {@render errors()}
  </div>
{:else}
  <div class="f">
    {@render head()}
    {#if schema['x-widget'] === 'textarea'}
      <textarea rows="3" value={typeof value === 'string' ? value : ''} oninput={(e) => setString(e.currentTarget.value)}></textarea>
    {:else if schema['x-widget'] === 'image'}
      <ImagePick value={typeof value === 'string' ? value : undefined} set={(v) => setString(v ?? '')} />
    {:else}
      <input type={schema.format === 'uri' ? 'url' : 'text'} value={typeof value === 'string' ? value : ''}
        placeholder={typeof schema.default === 'string' ? schema.default : ''} oninput={(e) => setString(e.currentTarget.value)} spellcheck="false" />
    {/if}
    {@render errors()}
  </div>
{/if}
