<script lang="ts">
  import { app, current } from '../lib/store.svelte';
  import { formatTime, parseTime } from '../lib/time';
  import { songColour } from '../lib/share';
  import type { PlannedClip } from '../lib/plan';
  import type { Clip } from '../lib/types';

  let { clip, planned, count, warnings, onmove, onremove }: {
    clip: Clip; planned: PlannedClip; count: number; warnings: string[];
    onmove: (delta: number) => void; onremove: () => void;
  } = $props();

  const project = $derived(current());
  const songIndex = $derived(project.songs.findIndex((s) => s.id === clip.songId));
  const colour = $derived(clip.kind === 'silence' ? '#9aa0a6' : songColour(songIndex));
  let lengthText = $state('');
  $effect(() => { lengthText = formatTime(clip.length); });

  function pick(value: string) {
    if (value === '__silence') { clip.kind = 'silence'; clip.songId = undefined; }
    else { clip.kind = 'song'; clip.songId = value; }
  }
  function setLength(v: number) { clip.length = Math.max(0.5, Math.round(v * 10) / 10); }
  function onLengthInput() {
    const t = parseTime(lengthText);
    if (t !== null && t > 0) setLength(t); else lengthText = formatTime(clip.length);
  }
</script>

<article class="card clip" id="clip-{clip.id}" style:border-left="6px solid {colour}">
  <div class="row">
    <span class="num small muted">{planned.index + 1}</span>
    <select class="field grow" value={clip.kind === 'silence' ? '__silence' : clip.songId ?? ''} onchange={(e) => pick(e.currentTarget.value)} aria-label="Song">
      {#if clip.kind === 'song' && !clip.songId}<option value="">Choose a song…</option>{/if}
      {#each project.songs as s (s.id)}<option value={s.id}>{s.title}{app.files[s.id] ? '' : ' (no file)'}</option>{/each}
      <option value="__silence">— Silence —</option>
    </select>
  </div>

  <div class="row wrapline" style="justify-content:space-between;margin-top:8px">
    <div class="small muted" style="font-variant-numeric:tabular-nums">
      {formatTime(planned.start)} → {formatTime(planned.start + planned.slot)}
    </div>
    <div class="row" role="group" aria-label="Length">
      <button class="btn small icon" onclick={() => setLength(clip.length - 1)} aria-label="1 second shorter">−</button>
      <input class="field time" bind:value={lengthText} onchange={onLengthInput} inputmode="decimal" aria-label="Length (m:ss)" />
      <button class="btn small icon" onclick={() => setLength(clip.length + 1)} aria-label="1 second longer">+</button>
    </div>
  </div>

  <div class="row" style="margin-top:6px">
    <div class="grow small muted">
      {#if clip.kind === 'song' && clip.songId}
        <button class="linkish" onclick={() => app.files[clip.songId!] ? (app.editingSongId = clip.songId!) : (app.tab = 'songs')}>
          from {formatTime(planned.sourceIn)} in the track{clip.inPoint !== undefined ? ' (this block only)' : ''}
        </button>
      {/if}
      <input class="note" bind:value={clip.note} placeholder="Note, e.g. walk in" aria-label="Note" />
    </div>
    <button class="btn small icon ghost" onclick={() => onmove(-1)} disabled={planned.index === 0} aria-label="Move up">↑</button>
    <button class="btn small icon ghost" onclick={() => onmove(1)} disabled={planned.index === count - 1} aria-label="Move down">↓</button>
    <button class="btn small icon ghost" onclick={onremove} aria-label="Remove block">✕</button>
  </div>

  {#each warnings as w}<p class="small warn" style="margin:6px 0 0">⚠ {w}</p>{/each}
</article>

<style>
  .num { width: 1.4em; text-align: center; }
  .linkish { border: none; background: none; padding: 0; color: inherit; text-decoration: underline dotted; text-underline-offset: 3px; }
  .note { display: block; width: 100%; border: none; background: transparent; padding: 4px 0; font-style: italic; color: var(--muted); }
  .note:focus { outline: 1px solid var(--line); border-radius: 6px; }
</style>
