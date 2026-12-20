<script lang="ts">
  import { app, current, currentMix, getFile, toast } from '../lib/store.svelte';
  import { planMix } from '../lib/plan';
  import { renderPlan } from '../lib/engine';
  import { encodeWav } from '../lib/encode';
  import { formatTime, parseTime } from '../lib/time';
  import { mixFromCsv, mixToCsv } from '../lib/csv';
  import { download, pickText, safeFileName, songColour } from '../lib/share';
  import { applySpeed } from '../lib/speed';
  import { buildCueSheet, cueSheetText } from '../lib/cuesheet';
  import { LENGTH_TOLERANCE, uid, type Clip, type Mix } from '../lib/types';
  import ClipCard from './ClipCard.svelte';
  import TransitionChip from './TransitionChip.svelte';
  import RenderPanel from './RenderPanel.svelte';

  const project = $derived(current());
  const mix = $derived(currentMix());
  const plan = $derived(mix ? planMix(mix, project.songs) : null);
  let menu = $state<HTMLDetailsElement>();
  let targetText = $state('');
  $effect(() => { targetText = mix?.target ? formatTime(mix.target) : ''; });

  // ---- warnings per block (plan issues + missing files + track too short) ----
  const warningsFor = (i: number): string[] => {
    if (!plan || !mix) return [];
    const out = plan.issues.filter((x) => x.clipIndex === i).map((x) => x.message);
    const pc = plan.clips[i];
    if (pc.songId) {
      const f = app.files[pc.songId];
      if (!f) out.push('This song has no audio file yet (Songs tab).');
      else if (f.duration && pc.sourceIn + pc.renderLength > f.duration + 0.05)
        out.push(`The track ends at ${formatTime(f.duration, 0)}, before this block does. Move its start point earlier.`);
    }
    return out;
  };

  const status = $derived.by(() => {
    if (!plan || !mix?.target) return null;
    const off = plan.total - mix.target;
    return { off, ok: Math.abs(off) <= LENGTH_TOLERANCE };
  });

  // ---- mix-level actions ----
  const select = (id: string) => (app.mixId = id);
  const closeMenu = () => menu && (menu.open = false);
  function newMix() {
    const m: Mix = { id: uid('m-'), title: `Mix ${project.mixes.length + 1}`, endFade: 3, clips: [] };
    project.mixes.push(m); app.mixId = m.id;
  }
  function duplicate() {
    closeMenu(); if (!mix) return;
    const copy: Mix = { ...($state.snapshot(mix) as Mix), id: uid('m-'), title: `${mix.title} (copy)` };
    copy.clips = copy.clips.map((c) => ({ ...c, id: uid('c-') }));
    project.mixes.splice(project.mixes.indexOf(mix) + 1, 0, copy); app.mixId = copy.id;
  }
  function removeMix() {
    closeMenu(); if (!mix) return;
    if (!confirm(`Delete "${mix.title}"?`)) return;
    project.mixes = project.mixes.filter((m) => m.id !== mix.id);
    if (!project.mixes.length) newMix();
    app.mixId = project.mixes[0].id;
  }
  function exportCsv() {
    closeMenu(); if (!mix) return;
    download(new Blob([mixToCsv(mix, project.songs)], { type: 'text/csv' }), safeFileName(mix.title, 'csv'));
  }
  async function importCsv() {
    closeMenu();
    const picked = await pickText('.csv,text/csv,text/plain');
    if (!picked) return;
    try {
      const { mix: m, newSongs, warnings } = mixFromCsv(picked.text, picked.name.replace(/\.[^.]+$/, ''), project.songs);
      project.songs.push(...newSongs); project.mixes.push(m); app.mixId = m.id;
      toast([`Imported ${m.clips.length} blocks.`, newSongs.length ? `${newSongs.length} new song(s) need files.` : '', ...warnings].filter(Boolean).join(' '), 7000);
    } catch (e) { toast((e as Error).message, 7000); }
  }
  function printCueSheet() {
    closeMenu();
    // The sheet itself is <CueSheet> in App.svelte, shown only when printing.
    requestAnimationFrame(() => window.print());
  }
  async function shareCueSheet() {
    closeMenu(); if (!mix || !plan) return;
    const text = cueSheetText(buildCueSheet(mix, plan, project.name));
    try { await navigator.share({ title: mix.title, text }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Cue sheet copied. Paste it into WhatsApp or a note.'); }
    catch { download(new Blob([text], { type: 'text/plain' }), safeFileName(`${mix.title} cue sheet`, 'txt')); }
  }
  function onTarget() {
    if (!mix) return;
    const t = targetText.trim() ? parseTime(targetText) : null;
    if (targetText.trim() && t === null) { targetText = mix.target ? formatTime(mix.target) : ''; return; }
    mix.target = t ?? undefined;
  }

  // ---- block actions ----
  function addBlock(kind: 'song' | 'silence', songId?: string) {
    if (!mix) return;
    const clip: Clip = { id: uid('c-'), kind, songId, length: kind === 'silence' ? 2 : 30, transition: 'cut', seconds: 2 };
    mix.clips.push(clip);
    requestAnimationFrame(() => document.getElementById(`clip-${clip.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  function move(i: number, delta: number) {
    if (!mix) return;
    const j = i + delta;
    if (j < 0 || j >= mix.clips.length) return;
    const [c] = mix.clips.splice(i, 1);
    mix.clips.splice(j, 0, c);
  }
  function removeBlock(i: number) { mix?.clips.splice(i, 1); }
  const scrollTo = (id: string) => document.getElementById(`clip-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  // ---- transition preview: 5 s either side of the join ----
  // iPhones only let audio start inside the tap itself, so the player is unlocked with a
  // silent sound during the tap, then given the preview once it has been mixed.
  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  let previewing = $state(-1);
  let previewEl: HTMLAudioElement | null = null;
  let previewUrl = '';
  async function preview(i: number) {
    if (!plan || !mix) return;
    const pc = plan.clips[i];
    const join = pc.start + pc.slot;
    const window = { from: Math.max(0, join - 5), to: Math.min(plan.total, join + 5 + (pc.transition === 'crossfade' ? pc.seconds : 0)) };
    previewEl ??= new Audio();
    previewEl.pause();
    previewEl.src = SILENT_WAV;
    previewEl.play().catch(() => {});
    previewing = i;
    try {
      const r = await renderPlan(plan, project.output, getFile, () => {}, window);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(encodeWav(r.channels, r.sampleRate));
      previewEl.src = previewUrl;
      applySpeed(previewEl, app.speed);
      await previewEl.play();
    } catch (e) { toast((e as Error).message, 6000); }
    finally { previewing = -1; }
  }
</script>

{#if mix && plan}
  <section class="stack" aria-label="Mixes">
    <div class="chips" role="tablist" aria-label="Mixes in this project">
      {#each project.mixes as m (m.id)}
        <button role="tab" aria-selected={m.id === mix.id} class={["btn small", { primary: m.id === mix.id }]} onclick={() => select(m.id)}>
          {m.title.split(':')[0]}
        </button>
      {/each}
      <button class="btn small ghost" onclick={newMix}>＋ New mix</button>
    </div>

    <div class="card stack">
      <div class="row">
        <input class="title-input grow" bind:value={mix.title} aria-label="Mix name" />
        <details class="menu" bind:this={menu}>
          <summary class="btn icon" aria-label="Mix menu">⋯</summary>
          <div class="menu-items">
            <button onclick={printCueSheet}>Print cue sheet (DJ &amp; anchor)</button>
            <button onclick={shareCueSheet}>Share cue sheet as text</button>
            <button onclick={duplicate}>Duplicate mix (try a variation)</button>
            <button onclick={importCsv}>Import CSV as new mix</button>
            <button onclick={exportCsv}>Export as CSV</button>
            <button class="danger" onclick={removeMix}>Delete mix</button>
          </div>
        </details>
      </div>
      <div class="row wrapline" style="justify-content:space-between">
        <div class={["total", { ok: status?.ok, warn: status && !status.ok }]}>
          <b>{formatTime(plan.total)}</b>
          {#if status}<span class="small">of {formatTime(mix.target!)} {status.ok ? '✓' : `(${status.off > 0 ? '+' : ''}${Math.round(status.off)} s)`}</span>{/if}
        </div>
        <div class="row small wrapline">
          <label class="row">Target <input class="field time" bind:value={targetText} onchange={onTarget} placeholder="none" inputmode="decimal" /></label>
          <button class="btn small" onclick={printCueSheet} disabled={!mix.clips.length}>🖨 Cue sheet</button>
          <label class="row">End fade
            <select class="field" style="width:auto" bind:value={mix.endFade}>{#each [0, 1, 2, 3, 5, 8] as s}<option value={s}>{s} s</option>{/each}</select>
          </label>
        </div>
      </div>
      {#if plan.total > 0}
        <div class="strip" aria-label="Mix overview">
          {#each plan.clips as pc (pc.clipId)}
            {const idx = $derived(project.songs.findIndex((s) => s.id === pc.songId))}
            <button style:flex-grow={pc.slot} style:background={pc.kind === 'silence' ? '#9aa0a6' : songColour(idx)}
              title="{pc.title} · {formatTime(pc.slot)}" onclick={() => scrollTo(pc.clipId)}>
              <span>{pc.index + 1}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    {#each mix.clips as clip, i (clip.id)}
      <ClipCard {clip} planned={plan.clips[i]} count={mix.clips.length} warnings={warningsFor(i)}
        onmove={(d) => move(i, d)} onremove={() => removeBlock(i)} />
      {#if i < mix.clips.length - 1}
        <TransitionChip {clip} previewing={previewing === i} onpreview={() => preview(i)} />
      {/if}
    {/each}

    <div class="card row wrapline">
      <select class="field grow" onchange={(e) => { const v = e.currentTarget.value; if (v) addBlock('song', v); e.currentTarget.value = ''; }} aria-label="Add a song block">
        <option value="">＋ Add a song…</option>
        {#each project.songs as s (s.id)}<option value={s.id}>{s.title}</option>{/each}
      </select>
      <button class="btn" onclick={() => addBlock('silence')}>＋ Silence</button>
    </div>

    <RenderPanel {mix} {plan} />
  </section>
{/if}

<style>
  .chips { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 4px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .total b { font-size: 1.5rem; font-variant-numeric: tabular-nums; }
  .strip { display: flex; height: 30px; border-radius: 8px; overflow: hidden; gap: 2px; }
  .strip button { flex-basis: 0; min-width: 8px; border: none; color: #fff; font-size: 0.7rem; font-weight: 700; padding: 0; }
  @media (min-width: 700px) { .strip { height: 44px; } }
</style>
