<script lang="ts">
  import { app, current, getFile, setRender } from '../lib/store.svelte';
  import { renderPlan } from '../lib/engine';
  import { encodeMp3, encodeWav } from '../lib/encode';
  import { formatTime } from '../lib/time';
  import { canShareFile, download, safeFileName, shareFile } from '../lib/share';
  import { applySpeed } from '../lib/speed';
  import { LENGTH_TOLERANCE, type Mix } from '../lib/types';
  import type { MixPlan } from '../lib/plan';
  import SpeedPicker from './SpeedPicker.svelte';

  let { mix, plan }: { mix: Mix; plan: MixPlan } = $props();
  const project = $derived(current());
  const output = $derived(project.output);

  let busy = $state(false);
  let stage = $state('');
  let fraction = $state(0);
  let error = $state('');
  let player = $state<HTMLAudioElement>();

  const missingFiles = $derived([...new Set(plan.clips.filter((c) => c.songId && !app.files[c.songId]).map((c) => c.title))]);
  const blocked = $derived(plan.issues.length > 0 || missingFiles.length > 0 || plan.total === 0);
  /** Changes whenever anything that affects the sound changes. */
  const signature = $derived(JSON.stringify([plan.clips, output, mix.endFade]));

  async function render() {
    busy = true; error = ''; fraction = 0;
    const started = performance.now();
    const sig = signature, mixId = mix.id, title = mix.title, format = output.format;
    try {
      const r = await renderPlan(plan, output, getFile, (s, f) => { stage = s; fraction = f * 0.6; });
      let blob: Blob;
      if (format === 'mp3') {
        stage = 'Making the MP3';
        blob = await encodeMp3(r.channels, r.sampleRate, output.kbps, (f) => (fraction = 0.6 + f * 0.4));
      } else { stage = 'Making the WAV'; blob = encodeWav(r.channels, r.sampleRate); }
      setRender(mixId, { blob, url: URL.createObjectURL(blob), name: safeFileName(title, format),
        seconds: r.channels[0].length / r.sampleRate, warnings: r.warnings, signature: sig });
      stage = `Done in ${Math.round((performance.now() - started) / 1000)} s`;
      fraction = 1;
    } catch (e) {
      error = (e as Error).message;
    } finally { busy = false; }
  }
  async function share() {
    if (!shown) return;
    if (!(await shareFile(shown.blob, shown.name, mix.title))) download(shown.blob, shown.name);
  }

  const shown = $derived(app.renders[mix.id] ?? null);
  const stale = $derived(!!shown && shown.signature !== signature);
  // A new mix shown in the panel starts with a clean status line.
  $effect(() => { mix.id; stage = ''; error = ''; });
  // Keep the practice speed on the player, including after a new file is loaded into it.
  $effect(() => { if (player) applySpeed(player, app.speed); });
  const keepSpeed = () => player && applySpeed(player, app.speed);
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
    {busy ? 'Working…' : `${shown ? 'Remake' : 'Make'} ${formatTime(plan.total)} ${output.format.toUpperCase()}`}
  </button>

  {#if busy || stage}
    <div>
      <progress max="1" value={fraction}></progress>
      <div class="tiny muted">{stage}</div>
    </div>
  {/if}
  {#if error}<p class="small danger" style="margin:0">{error}</p>{/if}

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
