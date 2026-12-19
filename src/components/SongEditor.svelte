<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import WaveSurfer from 'wavesurfer.js';
  import RegionsPlugin, { type Region } from 'wavesurfer.js/dist/plugins/regions.esm.js';
  import { app, current, getFile, songUse } from '../lib/store.svelte';
  import { formatTime, parseTime } from '../lib/time';
  import { songColour } from '../lib/share';

  let { songId }: { songId: string } = $props();

  // The editor is re-created per song ({#key} in App), so reading songId once is intended.
  // svelte-ignore state_referenced_locally
  const id = songId;
  const project = current();
  const index = project.songs.findIndex((s) => s.id === id);
  const song = project.songs[index];
  const windowLength = Math.max(10, songUse(project, id).longest || 30);

  let container: HTMLDivElement;
  let ws: WaveSurfer | null = null;
  let region: Region | null = null;
  let url = '';
  let loading = $state(true);
  let error = $state('');
  let playing = $state(false);
  let now = $state(0);
  let duration = $state(0);
  let timeText = $state(formatTime(song.inPoint));

  function setIn(t: number) {
    const max = Math.max(0, duration - 1);
    const v = Math.round(Math.min(max, Math.max(0, t)) * 10) / 10;
    song.inPoint = v;
    timeText = formatTime(v);
    region?.setOptions({ start: v, end: Math.min(duration, v + windowLength) });
  }

  onMount(async () => {
    const blob = await getFile(id);
    if (!blob) { error = 'No file for this song.'; loading = false; return; }
    url = URL.createObjectURL(blob);
    const regions = RegionsPlugin.create();
    const colour = songColour(index);
    ws = WaveSurfer.create({
      container, url, height: 110, normalize: true, barWidth: 2, barGap: 1, barRadius: 2,
      waveColor: '#b9b7b0', progressColor: colour, cursorColor: '#1d1d1f', cursorWidth: 2,
      plugins: [regions],
    });
    ws.on('ready', (d) => {
      duration = d; loading = false;
      region = regions.addRegion({ start: song.inPoint, end: Math.min(d, song.inPoint + windowLength), drag: true, resize: false, color: colour + '33' });
      region.on('update-end', () => region && setIn(region.start));
    });
    ws.on('timeupdate', (t) => (now = t));
    ws.on('play', () => (playing = true));
    ws.on('pause', () => (playing = false));
    ws.on('error', () => { error = "This browser can't play that file."; loading = false; });
  });

  onDestroy(() => { ws?.destroy(); if (url) URL.revokeObjectURL(url); });

  const playFromStart = () => ws?.play(song.inPoint);
  const togglePlay = () => (playing ? ws?.pause() : ws?.play());
  const close = () => (app.editingSongId = null);
  function onTimeInput() {
    const t = parseTime(timeText);
    if (t === null) timeText = formatTime(song.inPoint);
    else setIn(t);
  }
</script>

<div class="sheet-backdrop" onclick={close} role="presentation"></div>
<div class="sheet card stack" role="dialog" aria-modal="true" aria-label="Set start point">
  <div class="row">
    <input class="title-input grow" bind:value={song.title} aria-label="Song title" />
    <button class="btn" onclick={close}>Done</button>
  </div>
  <p class="small muted" style="margin:0">
    Drag the shaded box to where the clip should start, or play the song and tap <b>Start here</b> when you hear the part you want.
    The box shows the longest block this song plays ({formatTime(windowLength, 0)}).
  </p>

  <div class="wave" bind:this={container}>
    {#if loading}<p class="muted small" style="text-align:center;padding-top:40px">Loading waveform…</p>{/if}
  </div>
  {#if error}<p class="danger small">{error}</p>{/if}

  <div class="row wrapline" style="justify-content:space-between">
    <div class="row">
      <button class="btn icon" onclick={togglePlay} disabled={loading} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '⏸' : '▶'}</button>
      <span class="small muted" style="font-variant-numeric:tabular-nums">{formatTime(now)} / {formatTime(duration, 0)}</span>
    </div>
    <button class="btn primary" onclick={() => setIn(now)} disabled={loading}>Start here</button>
  </div>

  <div class="card stack" style="background:var(--bg)">
    <div class="row wrapline" style="justify-content:space-between">
      <label class="row small">Starts at
        <input class="field time" bind:value={timeText} onchange={onTimeInput} inputmode="decimal" aria-label="Start point (m:ss)" />
      </label>
      <button class="btn small" onclick={playFromStart} disabled={loading}>▶ From start point</button>
    </div>
    <div class="row" style="justify-content:space-between">
      <button class="btn small" onclick={() => setIn(song.inPoint - 1)}>−1 s</button>
      <button class="btn small" onclick={() => setIn(song.inPoint - 0.1)}>−0.1</button>
      <button class="btn small" onclick={() => setIn(song.inPoint + 0.1)}>+0.1</button>
      <button class="btn small" onclick={() => setIn(song.inPoint + 1)}>+1 s</button>
    </div>
  </div>
</div>

<style>
  .sheet-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.35); z-index: 30; }
  .sheet {
    position: fixed; z-index: 31; left: 0; right: 0; bottom: 0; max-height: 92dvh; overflow: auto;
    border-radius: 18px 18px 0 0; padding: 16px 14px calc(16px + env(safe-area-inset-bottom));
    max-width: 760px; margin: 0 auto;
  }
  .wave { min-height: 110px; touch-action: pan-y; }
</style>
