<script lang="ts">
  import { app, current, addFiles, attachFile, removeSong, songUse } from '../lib/store.svelte';
  import { formatTime } from '../lib/time';
  import { songColour } from '../lib/share';

  const project = $derived(current());
  const missing = $derived(project.songs.filter((s) => !app.files[s.id]).length);
  let dragging = $state(false);

  function onPick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    if (input.files?.length) addFiles(input.files);
    input.value = '';
  }
  function onAttach(songId: string, e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    if (f) attachFile(songId, f);
    input.value = '';
  }
  function onDrop(e: DragEvent) {
    e.preventDefault(); dragging = false;
    if (e.dataTransfer?.files.length) addFiles(e.dataTransfer.files);
  }
  function remove(id: string, title: string) {
    const used = songUse(project, id).mixes;
    if (confirm(used ? `Remove "${title}"? It's used in ${used} mix${used > 1 ? 'es' : ''} and will be taken out of them.` : `Remove "${title}"?`)) removeSong(id);
  }
  const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;
</script>

<section class="stack" ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)} ondrop={onDrop} aria-label="Songs">
  <div class="card stack" style:outline={dragging ? '2px dashed var(--accent)' : 'none'}>
    <label class="btn primary block">
      ＋ Add audio files
      <input class="sr-only" type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.flac,.aac" onchange={onPick} />
    </label>
    <p class="small muted" style="margin:0">
      Pick several at once. Files are matched to songs by name and stay on this device; nothing is uploaded.
      {#if missing}<br /><span class="warn">{missing} song{missing > 1 ? 's need' : ' needs'} a file.</span>{/if}
      Files from streaming apps (Spotify, YouTube Music) are locked and can't be used.
    </p>
  </div>

  {#if !project.songs.length}
    <p class="muted" style="text-align:center">No songs yet. Add audio files to start.</p>
  {/if}

  {#each project.songs as song, i (song.id)}
    {const file = $derived(app.files[song.id])}
    {const use = $derived(songUse(project, song.id))}
    <article class="card">
      <div class="row">
        <span class="dot" style:background={songColour(i)}></span>
        <div class="grow">
          <div class="ellipsis" style="font-weight:600">{song.title}</div>
          <div class="small muted ellipsis">
            {#if file}✓ {file.duration ? formatTime(file.duration, 0) : '?'} · {mb(file.size)} · {file.name}
            {:else}<span class="warn">No file yet</span>{/if}
          </div>
          <div class="small muted">
            Starts at <b>{formatTime(song.inPoint)}</b>{#if use.mixes} · in {use.mixes} mix{use.mixes > 1 ? 'es' : ''}{/if}
          </div>
        </div>
        {#if file}
          <button class="btn small" onclick={() => (app.editingSongId = song.id)}>Set start</button>
        {:else}
          <label class="btn small">Add file<input class="sr-only" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.aac" onchange={(e) => onAttach(song.id, e)} /></label>
        {/if}
        <details class="menu">
          <summary class="btn small icon ghost" aria-label="More for {song.title}">⋯</summary>
          <div class="menu-items">
            <label style="display:block;padding:11px 12px;cursor:pointer">Replace file<input class="sr-only" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.aac" onchange={(e) => onAttach(song.id, e)} /></label>
            <button class="danger" onclick={() => remove(song.id, song.title)}>Remove song</button>
          </div>
        </details>
      </div>
    </article>
  {/each}
</section>
