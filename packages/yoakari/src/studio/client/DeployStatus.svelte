<script lang="ts">
  // The build after a commit, in the top bar: a pill with the state and the time it has taken, opening to the
  // three steps (committed, built, live) with links to the commit, the build's page and the changed pages.
  import { closeDeploy, deploy, retryDeploy } from './deploy.svelte.ts';
  import Ico from './Ico.svelte';

  let open = $state(false);
  let box = $state<HTMLElement>();
  $effect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => box && !box.contains(e.target as Node) && (open = false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  });
  // a finished build opens the details once, so the result is not missed
  $effect(() => {
    if (deploy.state === 'live' || deploy.state === 'failed') open = true;
  });

  const elapsed = $derived.by(() => {
    const s = Math.max(0, Math.round((deploy.now - deploy.startedAt) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  const label = $derived(
    ({
      idle: '',
      building: deploy.built ? '马上就好' : `构建中 ${elapsed}`,
      live: '已上线',
      failed: '构建失败',
      stalled: '还没上线',
      error: '状态读取失败',
    })[deploy.state],
  );
  const at = (t: number) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const step = (n: 1 | 2 | 3) => {
    const s = deploy.state;
    if (n === 1) return 'done';
    if (n === 2) return s === 'failed' ? 'bad' : s === 'live' || deploy.built ? 'done' : s === 'building' ? 'now' : 'wait';
    return s === 'live' ? 'done' : s === 'building' && deploy.built ? 'now' : 'wait';
  };
</script>

{#if deploy.state !== 'idle'}
  <div class="st-deploy-wrap" bind:this={box}>
    <button type="button" class={['st-deploy', deploy.state]} onclick={() => (open = !open)} aria-expanded={open} title="提交之后的构建进度">
      <span class="dot"></span>{label}
    </button>
    {#if open}
      <div class="st-pop st-deploy-pop" role="dialog" aria-label="构建进度">
        <ol class="st-timeline">
          <li class={step(1)}>
            <b>已提交</b>
            <small>{at(deploy.startedAt)} · <a href={deploy.commitUrl} target="_blank" rel="noopener">{deploy.sha.slice(0, 7)}</a></small>
          </li>
          <li class={step(2)}>
            <b>{deploy.state === 'failed' ? '构建失败' : step(2) === 'done' ? '构建完成' : '构建中'}</b>
            <small>
              {#if deploy.state === 'building' && !deploy.built}已经 {elapsed}，一般要 1–3 分钟{/if}
              {#each deploy.checks as c (c.name)}<span class="check">{#if c.url}<a href={c.url} target="_blank" rel="noopener">{c.name}</a>{:else}{c.name}{/if}：{c.state === 'success' ? '通过' : c.state === 'failure' ? '失败' : '进行中'}</span>{/each}
            </small>
          </li>
          <li class={step(3)}>
            <b>{deploy.state === 'live' ? '已上线' : '上线'}</b>
            {#if deploy.state === 'live'}
              <small class="links">{#each deploy.links as l (l.url)}<a href={l.url} target="_blank" rel="noopener"><Ico name="external" small />{l.label}</a>{/each}</small>
            {:else if deploy.state === 'building'}
              <small>博客用上这次提交后，这里会变成绿色</small>
            {/if}
          </li>
        </ol>
        {#if deploy.state === 'failed'}
          <p class="st-err">构建没有通过，博客还是上一个版本。点上面的检查名看构建日志。</p>
        {:else if deploy.state === 'stalled'}
          <p class="st-muted">等了 15 分钟，博客还没用上这次提交。可能构建被排队或卡住了，点上面的提交号去看看。</p>
        {:else if deploy.state === 'error'}
          <p class="st-err">{deploy.error}</p>
        {/if}
        <div class="st-dialog-actions">
          {#if deploy.state === 'stalled' || deploy.state === 'error'}<button type="button" class="st-btn" onclick={retryDeploy}><Ico name="refresh" small />再看看</button>{/if}
          {#if deploy.state !== 'building'}<button type="button" class="st-btn" onclick={() => { open = false; closeDeploy(); }}>知道了</button>{/if}
        </div>
        <p class="st-muted tiny">刷新或关掉页面也没关系，回来时会接着看。</p>
      </div>
    {/if}
  </div>
{/if}
