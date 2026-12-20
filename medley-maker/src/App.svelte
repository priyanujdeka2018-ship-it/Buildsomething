<script lang="ts">
  import { onMount } from 'svelte';
  import { app, init, current, scheduleSave } from './lib/store.svelte';
  import ProjectBar from './components/ProjectBar.svelte';
  import SongList from './components/SongList.svelte';
  import MixEditor from './components/MixEditor.svelte';
  import SongEditor from './components/SongEditor.svelte';
  import CueSheet from './components/CueSheet.svelte';
  import { pwa, applyUpdate } from './lib/pwa.svelte';

  onMount(() => { init(); });

  // Save whenever anything in the open project changes.
  $effect(() => {
    if (!app.ready) return;
    const p = current();
    if (!p) return;
    JSON.stringify(p); // read every field so the effect tracks deep changes
    scheduleSave(p);
  });

  const missing = $derived(app.ready ? current().songs.filter((s) => !app.files[s.id]).length : 0);
</script>

<div class="wrap">
  {#if !app.ready}
    <p class="muted" style="padding:40px 0;text-align:center">Loading…</p>
  {:else}
    <ProjectBar />
    <nav class="tabs" aria-label="Sections">
      <div class="seg" role="group">
        <button aria-pressed={app.tab === 'songs'} onclick={() => (app.tab = 'songs')}>
          Songs{#if missing}<span class="badge" title="songs without a file">{missing}</span>{/if}
        </button>
        <button aria-pressed={app.tab === 'mixes'} onclick={() => (app.tab = 'mixes')}>Mixes</button>
      </div>
    </nav>
    {#if app.tab === 'songs'}
      <SongList />
    {:else}
      <MixEditor />
    {/if}
  {/if}
</div>

{#if app.editingSongId}
  {#key app.editingSongId}
    <SongEditor songId={app.editingSongId} />
  {/key}
{/if}

{#if app.ready}<CueSheet />{/if}

{#if pwa.updateReady}
  <div class="update card row" role="status">
    <span class="grow small">A new version is ready.</span>
    <button class="btn small primary" onclick={applyUpdate}>Reload</button>
  </div>
{/if}

{#if app.toast}
  <div class="toast" role="status">{app.toast}</div>
{/if}
