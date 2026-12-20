/** One-page cue sheet for the DJ and anchor: when each song starts, how long it plays, how it hands over. */
import type { MixPlan, PlannedClip } from './plan';
import type { Mix } from './types';
import { formatTime } from './time';

export interface CueRow {
  n: number;
  start: string;
  song: string;
  length: string;
  /** Where in the original track the block starts (blank for silence). */
  from: string;
  transition: string;
  note: string;
}

export interface CueSheet {
  title: string;
  project: string;
  total: string;
  target: string;
  rows: CueRow[];
}

const whole = (s: number) => formatTime(s, Number.isInteger(Math.round(s * 10) / 10) ? 0 : 1);

export function transitionText(pc: PlannedClip, endFade: number): string {
  switch (pc.transition) {
    case 'end': return endFade > 0 ? `End: fade out ${endFade} s` : 'End';
    case 'cut': return 'Cut';
    case 'crossfade': return pc.seconds > 0 ? `Crossfade ${pc.seconds} s` : 'Cut';
    case 'fadedown': return `Fade down ${pc.seconds} s`;
  }
}

export function buildCueSheet(mix: Mix, plan: MixPlan, projectName: string): CueSheet {
  return {
    title: mix.title,
    project: projectName,
    total: whole(plan.total),
    target: mix.target ? whole(mix.target) : '',
    rows: plan.clips.map((pc, i) => ({
      n: i + 1,
      start: whole(pc.start),
      song: pc.title,
      length: whole(pc.slot),
      from: pc.kind === 'song' ? whole(pc.sourceIn) : '',
      transition: transitionText(pc, mix.endFade),
      note: mix.clips[i]?.note?.trim() ?? '',
    })),
  };
}

/** Plain-text version for WhatsApp or a notes app. */
export function cueSheetText(sheet: CueSheet): string {
  const head = [`${sheet.title}`, `${sheet.project} · ${sheet.total}${sheet.target ? ` (target ${sheet.target})` : ''}`, ''];
  const lines = sheet.rows.map((r) => {
    const main = `${r.n}. ${r.start}  ${r.song} (${r.length}) → ${r.transition}`;
    return r.note ? `${main}\n    ${r.note}` : main;
  });
  return [...head, ...lines].join('\n');
}
