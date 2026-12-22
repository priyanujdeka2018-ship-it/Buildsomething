<script lang="ts">
  import { app, current } from '../lib/store.svelte';
  import { job, makeMix, renderSignature } from '../lib/render.svelte';
  import { formatTime } from '../lib/time';
  import { canShareFile, download, shareFile } from '../lib/share';
  import { applySpeed } from '../lib/speed';
  import { LENGTH_TOLERANCE, type Mix } from '../lib/types';
  import type { MixPlan } from '../lib/plan';
  import SpeedPicker from './SpeedPicker.svelte';

  let { mix, plan }: { mix: Mix; plan: MixPlan } = $props();
  const project = $derived(current());
  const output = $derived(project.output);

  let player = $state<HTMLAudioElement>();

  const missingFiles = $derived([...new Set(plan.clips.filter((c) => c.songId && !app.files[c.songId]).map((c) => c.title))]);
  const blocked = $derived(plan.issues.length > 0 || missingFiles.length > 0 || plan.total === 0);
  /** Progress belongs to the mix being made; other mixes only wait for it. */
  const mine = $derived(job.mixId === mix.id);

  async function share() {
    if (!shown) return;
    if (!(await shareFile(shown.blob, shown.name, mix.title))) download(shown.blob, shown.name);
  }

  const shown = $derived(app.renders[mix.id] ?? null);
  const stale = $derived(!!shown && shown.signature !== renderSignature(plan, output));
  // Keep the practice speed on the player, including after a new file is loaded into it.
  const keepSpeed = () => { if (player) applySpeed(player, app.speed); };
  $effect(keepSpeed);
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

  <button class="btn primary block" onclick={() => makeMix(mix, plan)} disabled={job.running || blocked}>
    {job.running ? (mine ? 'Working…' : `Busy making ${job.title.split(':')[0]}…`) : `${shown ? 'Remake' : 'Make'} ${formatTime(plan.total)} ${output.format.toUpperCase()}`}
  </button>

  {#if mine && (job.running || job.stage)}
    <div>
      <progress max="1" value={job.fraction}></progress>
      <div class="tiny muted">{job.stage}</div>
    </div>
  {/if}
  {#if mine && job.error}<p class="small danger" style="margin:0">{job.error}</p>{/if}

  {#if shown}
    {#if stale}<p class="small warn" style="margin:0">Made before your last changes. Remake to hear them.</p>{/if}
    <audio controls src={shown.url} bind:this={player} onloadedmetadata={keepSpeed} onplay={keepSpeed}></audio>
    <p class="small" style="margin:0">
      {formatTime(shown.seconds)}
      {#if verdict}<span class={{ ok: verdict.ok, warn: !verdict.ok }}>· {verdict.ok ? 'on target ✓' : `${Math.round(verdict.off)} s off target`}</span>{/if}
      · {(shown.blob.size / 1048576).toFixed(1)} MB
    </p>
    <SpeedPicker seconds={shown.seconds} />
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
