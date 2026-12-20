/**
 * Browser side of rendering: decode each song once, mix its clips in, let it go.
 * Peak memory is about one decoded song (~100 MB for 5 min) plus the output (~90 MB for 4.5 min).
 */
import type { MixPlan, PlannedClip } from './plan';
import { addClip, clipGainDb, clipsInWindow, createOutput, limitMaster, sliceSource, type Window } from './mixer';
import { SAMPLE_RATE, type OutputSettings } from './types';
import { formatTime } from './time';

export type Progress = (stage: string, fraction: number) => void;
export type FileGetter = (songId: string) => Promise<Blob | null>;

export interface RenderResult {
  channels: [Float32Array, Float32Array];
  sampleRate: number;
  warnings: string[];
}

let decoderCtx: OfflineAudioContext | null = null;
function decoder(): OfflineAudioContext {
  // Decoding through a 44.1 kHz context resamples every file to the same rate.
  decoderCtx ??= new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return decoderCtx;
}

export async function decodeBlob(blob: Blob, title: string): Promise<Float32Array[]> {
  let buffer: AudioBuffer;
  try {
    buffer = await decoder().decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error(`Couldn't read "${title}". The file may be protected (from a streaming app) or in a format this browser can't play.`);
  }
  const chans = [buffer.getChannelData(0)];
  if (buffer.numberOfChannels > 1) chans.push(buffer.getChannelData(1));
  return chans;
}

const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Render the whole mix, or just `window` of it (transition previews). */
export async function renderPlan(
  plan: MixPlan, output: OutputSettings, getFile: FileGetter,
  onProgress: Progress = () => {}, window?: Window,
): Promise<RenderResult> {
  const sr = SAMPLE_RATE;
  const span: Window = window ?? { from: 0, to: plan.total };
  const out = createOutput(span.to - span.from, sr);
  const clips = window ? clipsInWindow(plan.clips, window) : plan.clips.filter((c) => c.kind === 'song');
  const warnings: string[] = [];

  // Group clips by song so each file is decoded once, in the order songs first appear.
  const groups = new Map<string, PlannedClip[]>();
  for (const c of clips) if (c.songId) groups.set(c.songId, [...(groups.get(c.songId) ?? []), c]);

  let done = 0;
  for (const [songId, songClips] of groups) {
    const title = songClips[0].title;
    onProgress(`Reading ${title}`, done / clips.length);
    await breathe();
    const blob = await getFile(songId);
    if (!blob) throw new Error(`"${title}" has no audio file yet. Add it on the Songs tab.`);
    const song = await decodeBlob(blob, title);
    for (const clip of songClips) {
      const source = sliceSource(song, clip, sr);
      const needed = Math.round(clip.renderLength * sr);
      if (source[0].length < needed) {
        warnings.push(`"${title}" ends before its block does (starting at ${formatTime(clip.sourceIn)}). Move its start point earlier.`);
      }
      onProgress(`Levelling ${title}`, (done + 0.5) / clips.length);
      await breathe();
      addClip(out, source, clip, sr, clipGainDb(source, sr, output.lufs, output.peakDb), span);
      done++;
    }
  }
  limitMaster(out, output.peakDb);
  onProgress('Mixed', 1);
  return { channels: out, sampleRate: sr, warnings };
}
