<script lang="ts">
  import { onDestroy } from 'svelte';
  import { app, current, getFile } from '../lib/store.svelte';
  import { renderPlan } from '../lib/engine';
  import { encodeMp3, encodeWav } from '../lib/encode';
  import { formatTime } from '../lib/time';
  import { canShareFile, download, safeFileName, shareFile } from '../lib/share';
  import { LENGTH_TOLERANCE, type Mix } from '../lib/types';
  import type { MixPlan } from '../lib/plan';

  let { mix, plan }: { mix: Mix; plan: MixPlan } = $props();
  const project = $derived(current());
  const output = $derived(project.output);

  let busy = $state(false);
  let stage = $state('');
  let fraction = $state(0);
  let error = $state('');
  let result = $state<{ mixId: string; blob: Blob; url: string; name: string; seconds: number; warnings: string[] } | null>(null);

  const missingFiles = $derived([...new Set(plan.clips.filter((c) => c.songId && !app.files[c.songId]).map((c) => c.title))]);
  const blocked = $derived(plan.issues.length > 0 || missingFiles.length > 0 || plan.total === 0);

  async function render() {
    busy = true; error = ''; fraction = 0;
    const started = performance.now();
    try {
      const r = await renderPlan(plan, output, getFile, (s, f) => { stage = s; fraction = f * 0.6; });
      let blob: Blob;
      if (output.format === 'mp3') {
        stage = 'Making the MP3';
        blob = await encodeMp3(r.channels, r.sampleRate, output.kbps, (f) => (fraction = 0.6 + f * 0.4));
      } else { stage = 'Making the WAV'; blob = encodeWav(r.channels, r.sampleRate); }
      if (result) URL.revokeObjectURL(result.url);
      result = { mixId: mix.id, blob, url: URL.createObjectURL(blob), name: safeFileName(mix.title, output.format),
        seconds: r.channels[0].length / r.sampleRate, warnings: r.warnings };
      stage = `Done in ${Math.round((performance.now() - started) / 1000)} s`;
      fraction = 1;
    } catch (e) {
      error = (e as Error).message;
    } finally { busy = false; }
  }
  async function share() {
    if (!result) return;
    if (!(await shareFile(result.blob, result.name, mix.title))) download(result.blob, result.name);
  }
  onDestroy(() => { if (result) URL.revokeObjectURL(result.url); });

  const shown = $derived(result && result.mixId === mix.id ? result : null);
  const verdict = $derived.by(() => {
    if (!shown || !mix.target) return null;
    const off = shown.seconds - mix.target;
    return { off, ok: Math.abs(off) <= LENGTH_TOLERANCE };
  });
</script>

<div class="card stack render">
  <div class="row">
    <h2 class="grow" style="font-size:1.05rem">Make the medley</h2>
    <details>
      <summary class="small muted">Output</summary>
      <div class="stack small" style="padding-top:8px">
        <label class="row">Format
          <select class="field" bind:value={output.format}><option value="mp3">MP3</option><option value="wav">WAV (larger)</option></select>
        </label>
        {#if output.format === 'mp3'}
          <label class="row">Quality
            <select class="field" bind:value={output.kbps}>{#each [128, 192, 256, 320] as k}<option value={k}>{k} kbps</option>{/each}</select>
          </label>
        {/if}
        <label class="row">Loudness
          <select class="field" bind:value={output.lufs}>
            <option value={-14}>Loud (−14 LUFS)</option><option value={-16}>Standard (−16 LUFS)</option><option value={-18}>Quieter (−18 LUFS)</option>
          </select>
        </label>
      </div>
    </details>
  </div>

  {#if missingFiles.length}
    <p class="small warn" style="margin:0">Add files for: {missingFiles.join(', ')} (Songs tab).</p>
  {:else if plan.issues.length}
    <p class="small warn" style="margin:0">Fix the ⚠ notes above first.</p>
  {/if}

  <button class="btn primary block" onclick={render} disabled={busy || blocked}>
    {busy ? 'Working…' : `Make ${formatTime(plan.total)} ${output.format.toUpperCase()}`}
  </button>

  {#if busy || stage}
    <div>
      <progress max="1" value={fraction}></progress>
      <div class="tiny muted">{stage}</div>
    </div>
  {/if}
  {#if error}<p class="small danger" style="margin:0">{error}</p>{/if}

  {#if shown}
    <audio controls src={shown.url}></audio>
    <p class="small" style="margin:0">
      {formatTime(shown.seconds)}
      {#if verdict}<span class={{ ok: verdict.ok, warn: !verdict.ok }}>· {verdict.ok ? 'on target ✓' : `${Math.round(verdict.off)} s off target`}</span>{/if}
      · {(shown.blob.size / 1048576).toFixed(1)} MB
    </p>
    {#each shown.warnings as w}<p class="small warn" style="margin:0">⚠ {w}</p>{/each}
    <div class="row">
      <button class="btn grow" onclick={() => download(shown.blob, shown.name)}>Download</button>
      {#if canShareFile(shown.blob, shown.name)}<button class="btn grow" onclick={share}>Share…</button>{/if}
    </div>
  {/if}
</div>

<style>
  .render { border: 2px solid var(--accent); }
  details summary { cursor: pointer; }
  label.row { justify-content: space-between; }
  label.row select { width: auto; }
</style>
