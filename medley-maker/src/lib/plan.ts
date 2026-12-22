import type { Mix, Song, TransitionType } from './types';

export const EDGE_FADE = 0.01; // 10 ms on hard edges so cuts don't click

export type Curve = 'linear' | 'equal';
export interface Fade { curve: Curve; seconds: number }

export interface PlannedClip {
  index: number;
  clipId: string;
  kind: 'song' | 'silence';
  songId: string | null;
  title: string;
  /** Position in the mix where this block's slot starts. */
  start: number;
  slot: number;
  /** How long this block actually sounds: the slot plus any crossfade overlap into the next block. */
  renderLength: number;
  /** Where to read from in the original track. */
  sourceIn: number;
  transition: TransitionType | 'end';
  /** Length of that transition; on the last block, the end fade. */
  seconds: number;
  fadeIn: Fade;
  fadeOut: Fade;
}

export interface Issue { clipIndex: number | null; message: string }

export interface MixPlan {
  clips: PlannedClip[];
  total: number;
  issues: Issue[];
}

/**
 * Turn a mix into exact timings. A crossfade extends the outgoing block by the overlap,
 * so every later block still starts on its planned time and the total equals the sum of slots.
 */
export function planMix(mix: Mix, songs: Song[]): MixPlan {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const issues: Issue[] = [];
  const clips: PlannedClip[] = [];
  let position = 0;
  const n = mix.clips.length;

  mix.clips.forEach((clip, i) => {
    const isLast = i === n - 1;
    const prev = i > 0 ? mix.clips[i - 1] : null;
    const song = clip.kind === 'song' && clip.songId ? byId.get(clip.songId) : undefined;
    if (clip.kind === 'song' && !song) issues.push({ clipIndex: i, message: 'Pick a song for this block.' });
    if (!(clip.length > 0)) issues.push({ clipIndex: i, message: 'Length must be more than 0.' });

    const transition: TransitionType | 'end' = isLast ? 'end' : clip.transition;
    const seconds = transition === 'end' ? Math.min(mix.endFade, clip.length) : transition === 'cut' ? 0 : Math.max(0, clip.seconds);
    if ((transition === 'crossfade' || transition === 'fadedown') && seconds >= clip.length) {
      issues.push({ clipIndex: i, message: `A ${seconds}s ${transition === 'crossfade' ? 'crossfade' : 'fade'} is longer than this ${clip.length}s block.` });
    }

    let fadeIn: Fade = { curve: 'linear', seconds: EDGE_FADE };
    if (prev && prev.transition === 'crossfade' && prev.seconds > 0) fadeIn = { curve: 'equal', seconds: prev.seconds };
    else if (prev && prev.transition === 'fadedown') fadeIn = { curve: 'linear', seconds: Math.min(1, prev.seconds / 2) };

    let fadeOut: Fade;
    if (transition === 'end') fadeOut = { curve: 'linear', seconds };
    else if (transition === 'crossfade' && seconds > 0) fadeOut = { curve: 'equal', seconds };
    else if (transition === 'fadedown') fadeOut = { curve: 'linear', seconds: seconds || EDGE_FADE };
    else fadeOut = { curve: 'linear', seconds: EDGE_FADE };

    clips.push({
      index: i,
      clipId: clip.id,
      kind: clip.kind,
      songId: song ? song.id : null,
      title: clip.kind === 'silence' ? 'Silence' : song?.title ?? 'No song',
      start: position,
      slot: clip.length,
      renderLength: clip.length + (transition === 'crossfade' ? seconds : 0),
      sourceIn: clip.inPoint ?? song?.inPoint ?? 0,
      transition,
      seconds,
      fadeIn,
      fadeOut,
    });
    position += clip.length;
  });

  if (n === 0) issues.push({ clipIndex: null, message: 'Add at least one block.' });
  return { clips, total: position, issues };
}

/** Gain (0..1) of a fade at time t into it, for the incoming (rising) side. */
export function fadeGain(curve: Curve, x: number): number {
  const p = Math.min(1, Math.max(0, x));
  return curve === 'equal' ? Math.sin((p * Math.PI) / 2) : p;
}
