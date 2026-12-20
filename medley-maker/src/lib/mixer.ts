/**
 * Pure mixing: adds planned clips into stereo output arrays. No browser APIs, so it is unit-tested in Node.
 * The browser layer (engine.ts) decodes one song at a time and calls addClip, then lets the decoded song go,
 * so memory stays at roughly one decoded song plus the output.
 */
import { fadeGain, type PlannedClip } from './plan';
import { normalisingGainDb } from './loudness';

export interface Window { from: number; to: number }

export function createOutput(seconds: number, sampleRate: number): [Float32Array, Float32Array] {
  const length = Math.max(1, Math.round(seconds * sampleRate));
  return [new Float32Array(length), new Float32Array(length)];
}

/**
 * Cut this clip's audio out of the decoded song (views, no copy).
 * Mono sources are used for both channels.
 */
export function sliceSource(song: Float32Array[], clip: PlannedClip, sampleRate: number): Float32Array[] {
  const start = Math.round(clip.sourceIn * sampleRate);
  const end = start + Math.round(clip.renderLength * sampleRate);
  const left = song[0].subarray(start, end);
  const right = (song[1] ?? song[0]).subarray(start, end);
  return [left, right];
}

/** Envelope for one sample at time t (seconds from the clip's start). */
function envelope(clip: PlannedClip, t: number): number {
  let g = 1;
  if (t < clip.fadeIn.seconds) g *= fadeGain(clip.fadeIn.curve, t / clip.fadeIn.seconds);
  const outStart = clip.renderLength - clip.fadeOut.seconds;
  if (t > outStart) g *= fadeGain(clip.fadeOut.curve, (clip.renderLength - t) / clip.fadeOut.seconds);
  return g;
}

/**
 * Add one clip into the output. `window` renders only part of the mix (transition previews);
 * output index 0 then corresponds to window.from.
 */
export function addClip(
  out: Float32Array[], source: Float32Array[], clip: PlannedClip, sampleRate: number,
  gainDb: number, window: Window = { from: 0, to: Infinity },
): void {
  const gain = 10 ** (gainDb / 20);
  const clipStart = Math.round(clip.start * sampleRate);
  const offset = Math.round(window.from * sampleRate);
  const n = Math.min(source[0].length, Math.round(clip.renderLength * sampleRate));
  for (let i = 0; i < n; i++) {
    const o = clipStart + i - offset;
    if (o < 0) continue;
    if (o >= out[0].length) break;
    const g = gain * envelope(clip, i / sampleRate);
    out[0][o] += source[0][i] * g;
    out[1][o] += source[1][i] * g;
  }
}

export function clipGainDb(source: Float32Array[], sampleRate: number, lufs: number, peakLimit: number): number {
  return normalisingGainDb(source, sampleRate, lufs, peakLimit);
}

/** If the finished mix peaks above the limit (crossfades can add up), scale it down. Returns dB applied. */
export function limitMaster(out: Float32Array[], peakLimitDb: number): number {
  let peak = 0;
  for (const c of out) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v; }
  const limit = 10 ** (peakLimitDb / 20);
  if (peak <= limit || peak === 0) return 0;
  const scale = limit / peak;
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= scale;
  return 20 * Math.log10(scale);
}

/** Clips that sound at least partly inside the window. */
export function clipsInWindow(clips: PlannedClip[], window: Window): PlannedClip[] {
  return clips.filter((c) => c.kind === 'song' && c.start < window.to && c.start + c.renderLength > window.from);
}
