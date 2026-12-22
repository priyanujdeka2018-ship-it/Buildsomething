/**
 * Making a mix's file. One at a time, because a render needs a lot of memory on a phone. The job lives
 * here rather than in the panel, so it survives switching mix, tab or project and stays with its own mix.
 */
import { app, current, getFile, setRender } from './store.svelte';
import { renderPlan } from './engine';
import { encodeMp3, encodeWav } from './encode';
import { safeFileName } from './share';
import type { Mix, OutputSettings } from './types';
import type { MixPlan } from './plan';

/** The running render, or the last one that finished or failed. */
export const job = $state({ mixId: '', title: '', running: false, stage: '', fraction: 0, error: '' });

/** Changes whenever anything that affects the sound changes. */
export const renderSignature = (plan: MixPlan, output: OutputSettings): string => JSON.stringify([plan.clips, output]);

export async function makeMix(mix: Mix, plan: MixPlan): Promise<void> {
  if (job.running) return;
  // Everything is read up front: the person may edit or leave this mix while it's being made.
  const { id: mixId, title } = mix;
  const { id: projectId, output: live } = current();
  const output = $state.snapshot(live);
  const signature = renderSignature(plan, output);
  const started = performance.now();
  Object.assign(job, { mixId, title, running: true, stage: '', fraction: 0, error: '' });
  try {
    const r = await renderPlan(plan, output, (songId) => getFile(songId, projectId), (s, f) => { job.stage = s; job.fraction = f * 0.6; });
    job.stage = `Making the ${output.format.toUpperCase()}`;
    const blob = output.format === 'mp3'
      ? await encodeMp3(r.channels, r.sampleRate, output.kbps, (f) => (job.fraction = 0.6 + f * 0.4))
      : encodeWav(r.channels, r.sampleRate);
    // Deleted while it was being made: nothing to keep.
    if (!app.projects.some((p) => p.mixes.some((m) => m.id === mixId))) return;
    setRender(mixId, { blob, url: URL.createObjectURL(blob), name: safeFileName(title, output.format),
      seconds: r.channels[0].length / r.sampleRate, warnings: r.warnings, signature });
    job.stage = `Done in ${Math.round((performance.now() - started) / 1000)} s`;
    job.fraction = 1;
  } catch (e) {
    job.error = (e as Error).message;
  } finally { job.running = false; }
}
