/** App state (Svelte 5 runes) plus the actions that change it. Saving to the device is debounced. */
import { db, probeDuration, requestPersistence, type FileInfo } from './db';
import { matchFile, titleFromFile } from './match';
import { emptyProject, sangeetProject } from './seed';
import { uid, type Mix, type Project, type Song } from './types';
import { loadSpeed } from './speed';

/** A finished render, kept for this session so every mix can be played (and practised) without re-making it. */
export interface RenderedMix {
  blob: Blob;
  url: string;
  name: string;
  seconds: number;
  warnings: string[];
  /** What the mix looked like when it was made, to spot later edits. */
  signature: string;
}

export const app = $state({
  ready: false,
  projects: [] as Project[],
  currentId: '',
  mixId: '',
  tab: 'mixes' as 'songs' | 'mixes',
  files: {} as Record<string, FileInfo>,
  toast: '',
  editingSongId: null as string | null,
  /** Practice playback speed (0.8–1), listening only. */
  speed: loadSpeed(),
  /** Rendered files by mix id (memory only; cleared on reload). */
  renders: {} as Record<string, RenderedMix>,
});

export function setRender(mixId: string, r: RenderedMix): void {
  dropRender(mixId);
  app.renders[mixId] = r;
}
function dropRender(mixId: string): void {
  const old = app.renders[mixId];
  if (!old) return;
  URL.revokeObjectURL(old.url);
  delete app.renders[mixId];
}

export function current(): Project {
  return app.projects.find((p) => p.id === app.currentId) ?? app.projects[0];
}
export function currentMix(): Mix | undefined {
  const p = current();
  return p?.mixes.find((m) => m.id === app.mixId) ?? p?.mixes[0];
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(message: string, ms = 4000): void {
  app.toast = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (app.toast = ''), ms);
}

const LAST_KEY = 'medley-maker:last';

export async function init(): Promise<void> {
  requestPersistence();
  let projects: Project[] = [];
  try { projects = await db.allProjects(); } catch { toast("This browser won't let the app save on the device; work will be lost on reload."); }
  if (!projects.length) {
    const seed = sangeetProject();
    projects = [seed];
    await db.putProject(seed).catch(() => {});
  }
  projects.sort((a, b) => b.updated - a.updated);
  app.projects = projects;
  const last = localStorage.getItem(LAST_KEY);
  await openProject(projects.some((p) => p.id === last) ? last! : projects[0].id);
  app.ready = true;
}

export async function openProject(id: string): Promise<void> {
  app.currentId = id;
  localStorage.setItem(LAST_KEY, id);
  app.mixId = current()?.mixes[0]?.id ?? '';
  app.files = await db.fileInfos(id).catch(() => ({}));
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Called from an $effect whenever a project changes. */
export function scheduleSave(project: Project): void {
  const snapshot = $state.snapshot(project) as Project;
  clearTimeout(saveTimers.get(snapshot.id));
  saveTimers.set(snapshot.id, setTimeout(() => {
    db.putProject({ ...snapshot, updated: Date.now() }).catch(() => toast("Couldn't save on this device (storage full?)."));
  }, 400));
}

export async function addProject(project: Project): Promise<void> {
  app.projects.unshift(project);
  await db.putProject($state.snapshot(project) as Project).catch(() => {});
  await openProject(project.id);
}

export async function newProject(name: string): Promise<void> {
  await addProject(emptyProject(name || 'New project'));
  app.tab = 'songs';
}

export async function deleteProject(project: Project): Promise<void> {
  for (const m of project.mixes) dropRender(m.id);
  await db.deleteProject($state.snapshot(project) as Project).catch(() => {});
  app.projects = app.projects.filter((p) => p.id !== project.id);
  if (!app.projects.length) app.projects = [sangeetProject()];
  await openProject(app.projects[0].id);
}

async function storeFile(project: Project, song: Song, file: File): Promise<void> {
  const duration = await probeDuration(file);
  await db.putFile(project.id, song.id, { name: file.name, type: file.type, size: file.size, duration, data: await file.arrayBuffer() });
  song.fileName = file.name;
  app.files[song.id] = { name: file.name, size: file.size, duration };
}

/** Add dropped/picked files: attach each to the song it matches, or make a new song. */
export async function addFiles(files: FileList | File[]): Promise<void> {
  const project = current();
  const taken = new Set<string>();
  let matched = 0, created = 0, failed = 0;
  for (const file of Array.from(files)) {
    if (!/^audio\//.test(file.type) && !/\.(mp3|m4a|wav|flac|aac|ogg|opus)$/i.test(file.name)) { failed++; continue; }
    let song = matchFile(file.name, project.songs, taken);
    if (song) matched++;
    else {
      song = { id: uid('s-'), title: titleFromFile(file.name), inPoint: 0 };
      project.songs.push(song);
      song = project.songs[project.songs.length - 1];
      created++;
    }
    taken.add(song.id);
    try { await storeFile(project, song, file); } catch { failed++; }
  }
  const parts = [];
  if (matched) parts.push(`${matched} matched to songs`);
  if (created) parts.push(`${created} added as new songs`);
  if (failed) parts.push(`${failed} couldn't be added`);
  toast(parts.join(', ') || 'No files added.');
}

export async function attachFile(songId: string, file: File): Promise<void> {
  const project = current();
  const song = project.songs.find((s) => s.id === songId);
  if (!song) return;
  try { await storeFile(project, song, file); toast(`Added ${file.name}`); }
  catch { toast("Couldn't save that file (storage full?)."); }
}

export async function getFile(songId: string, projectId = current().id): Promise<Blob | null> {
  const stored = await db.getFile(projectId, songId);
  return stored ? new Blob([stored.data], { type: stored.type || 'audio/mpeg' }) : null;
}

export async function removeSong(songId: string): Promise<void> {
  const project = current();
  project.songs = project.songs.filter((s) => s.id !== songId);
  for (const m of project.mixes) m.clips = m.clips.filter((c) => c.songId !== songId);
  delete app.files[songId];
  await db.deleteFile(project.id, songId).catch(() => {});
}

export function removeMix(mixId: string): void {
  const project = current();
  project.mixes = project.mixes.filter((m) => m.id !== mixId);
  dropRender(mixId);
}

/** Which songs are used where, and the longest any of their blocks runs (for the editor's highlight). */
export function songUse(project: Project, songId: string): { mixes: number; longest: number } {
  let mixes = 0, longest = 0;
  for (const m of project.mixes) {
    const blocks = m.clips.filter((c) => c.songId === songId);
    if (blocks.length) mixes++;
    for (const c of blocks) longest = Math.max(longest, c.length + (c.transition === 'crossfade' ? c.seconds : 0));
  }
  return { mixes, longest };
}
