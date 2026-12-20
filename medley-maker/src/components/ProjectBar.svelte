<script lang="ts">
  import { app, current, openProject, newProject, addProject, deleteProject, toast } from '../lib/store.svelte';
  import { projectFromFile, projectToFile, sangeetProject } from '../lib/seed';
  import { canShareFile, download, pickText, safeFileName, shareFile } from '../lib/share';
  import { pwa, install } from '../lib/pwa.svelte';

  let menu = $state<HTMLDetailsElement>();
  const close = () => menu && (menu.open = false);

  async function create() {
    close();
    const name = prompt('Name the new project (e.g. "Office party mix")');
    if (name !== null) await newProject(name.trim());
  }
  function rename() {
    close();
    const p = current();
    const name = prompt('Project name', p.name);
    if (name?.trim()) p.name = name.trim();
  }
  async function shareProject() {
    close();
    const p = current();
    const blob = new Blob([projectToFile($state.snapshot(p) as typeof p)], { type: 'application/json' });
    const name = safeFileName(p.name, 'medley.json');
    if (canShareFile(blob, name)) { if (await shareFile(blob, name, p.name)) return; }
    download(blob, name);
    toast('Saved the project file. It holds the plan only; the other person adds their own song files.');
  }
  async function openFile() {
    close();
    const picked = await pickText('.json,application/json');
    if (!picked) return;
    try { await addProject(projectFromFile(picked.text)); toast(`Opened "${current().name}". Add the song files on the Songs tab.`); app.tab = 'songs'; }
    catch (e) { toast((e as Error).message); }
  }
  async function addSample() { close(); await addProject(sangeetProject()); toast('Added the sangeet sample project.'); }
  async function addToHome() {
    close();
    if (pwa.canInstall) { await install(); return; }
    toast('In Safari, tap the Share button (square with an arrow), then "Add to Home Screen". It then opens like an app and works offline.', 10000);
  }
  async function remove() {
    close();
    const p = current();
    if (confirm(`Delete "${p.name}" and its song files from this device? This can't be undone.`)) await deleteProject(p);
  }
</script>

<header class="row" style="padding-top: calc(10px + env(safe-area-inset-top))">
  <span aria-hidden="true" style="font-size:1.4rem">🎶</span>
  <label class="grow">
    <span class="sr-only">Project</span>
    <select class="field" value={app.currentId} onchange={(e) => openProject(e.currentTarget.value)}>
      {#each app.projects as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </select>
  </label>
  <details class="menu" bind:this={menu}>
    <summary class="btn icon" aria-label="Project menu">⋯</summary>
    <div class="menu-items">
      <button onclick={create}>New project</button>
      <button onclick={rename}>Rename project</button>
      <button onclick={shareProject}>Share project file</button>
      <button onclick={openFile}>Open project file</button>
      <button onclick={addSample}>Add sangeet sample</button>
      {#if pwa.canInstall || pwa.showIOSHint}<button onclick={addToHome}>Add to Home Screen</button>{/if}
      <button class="danger" onclick={remove}>Delete project</button>
      <p class="menu-note tiny muted">
        {pwa.offlineReady ? 'Works offline on this device ✓' : 'Offline use is set up after the first load online.'}
        Your audio never leaves this device.
      </p>
    </div>
  </details>
</header>
