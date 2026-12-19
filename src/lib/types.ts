export type TransitionType = 'cut' | 'crossfade' | 'fadedown';

/** A song in a project's pool. The audio file itself lives in IndexedDB, keyed by project + song id. */
export interface Song {
  id: string;
  title: string;
  /** Expected or attached file name, used to match dropped files to songs. */
  fileName?: string;
  /** Where clips of this song start in the original track, in seconds. */
  inPoint: number;
}

/** One block in a mix: a song excerpt or a stretch of silence. */
export interface Clip {
  id: string;
  kind: 'song' | 'silence';
  songId?: string;
  /** Length of this block's slot in the mix, in seconds. */
  length: number;
  /** How this block hands over to the next one. Ignored on the last block. */
  transition: TransitionType;
  seconds: number;
  /** Optional override of the song's start point for this block only. */
  inPoint?: number;
  note?: string;
}

export interface Mix {
  id: string;
  title: string;
  /** Target length in seconds, if there is one (checked within 10 s). */
  target?: number;
  /** Fade-out at the very end, in seconds. */
  endFade: number;
  clips: Clip[];
}

export interface OutputSettings {
  format: 'mp3' | 'wav';
  kbps: number;
  /** Loudness every clip is brought to (EBU R128 integrated, LUFS). */
  lufs: number;
  /** Highest sample peak allowed, dBFS. */
  peakDb: number;
}

export interface Project {
  id: string;
  name: string;
  songs: Song[];
  mixes: Mix[];
  output: OutputSettings;
  updated: number;
}

export const DEFAULT_OUTPUT: OutputSettings = { format: 'mp3', kbps: 192, lufs: -16, peakDb: -1.5 };
export const SAMPLE_RATE = 44100;
export const LENGTH_TOLERANCE = 10;

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 10);
}
