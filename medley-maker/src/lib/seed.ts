/**
 * Sample project: the sangeet couple medley plan ("Master Song Pool & All Variations"): the 8 core songs,
 * the backup and 5 option tracks, and every variation, with transitions per the DJ notes.
 */
import songsCsv from '../../samples/sangeet/songs.csv?raw';
import splitA from '../../samples/sangeet/split-a.csv?raw';
import splitB from '../../samples/sangeet/split-b.csv?raw';
import m1 from '../../samples/sangeet/medley-1.csv?raw';
import m2 from '../../samples/sangeet/medley-2.csv?raw';
import m3 from '../../samples/sangeet/medley-3.csv?raw';
import vE from '../../samples/sangeet/variation-e.csv?raw';
import vF from '../../samples/sangeet/variation-f.csv?raw';
import vG from '../../samples/sangeet/variation-g.csv?raw';
import vH from '../../samples/sangeet/variation-h.csv?raw';
import { parseCsv, mixFromCsv } from './csv';
import { parseTime } from './time';
import { DEFAULT_OUTPUT, uid, type Project, type Song } from './types';

/**
 * Mixes in plan order. `endFade`: the plan says to leave open finales open (the DJ plays on as guests join),
 * so those files end with a long, gentle 8 s fade; Medley 2 and Split A end on a pose, so 3 s.
 */
export const SANGEET_MIXES: { title: string; file: string; csv: string; endFade: number }[] = [
  { title: 'Split A: Couple entry', file: 'split-a.csv', csv: splitA, endFade: 3 },
  { title: 'Split B: Couple performance', file: 'split-b.csv', csv: splitB, endFade: 8 },
  { title: 'Medley 1: The classic build', file: 'medley-1.csv', csv: m1, endFade: 8 },
  { title: 'Medley 2: Party first, romance last', file: 'medley-2.csv', csv: m2, endFade: 3 },
  { title: 'Medley 3: Film story in chapters', file: 'medley-3.csv', csv: m3, endFade: 8 },
  { title: 'Variation E: 90s rom-com and banter', file: 'variation-e.csv', csv: vE, endFade: 8 },
  { title: 'Variation F: 2000s campus musical', file: 'variation-f.csv', csv: vF, endFade: 8 },
  { title: 'Variation G: Dharma party lift', file: 'variation-g.csv', csv: vG, endFade: 8 },
  { title: 'Variation H: Full core + Maahi Ve encore', file: 'variation-h.csv', csv: vH, endFade: 8 },
];

export function songsFromCsv(text: string): Song[] {
  const [header, ...rows] = parseCsv(text);
  const h = header.map((x) => x.trim().toLowerCase());
  return rows.map((r) => ({
    id: r[h.indexOf('id')].trim(),
    title: r[h.indexOf('title')].trim(),
    fileName: r[h.indexOf('file')]?.trim() || undefined,
    inPoint: parseTime(r[h.indexOf('in')] ?? '0') ?? 0,
  }));
}

export function sangeetProject(): Project {
  const songs = songsFromCsv(songsCsv);
  const mixes = SANGEET_MIXES.map(({ title, csv, endFade }) => ({ ...mixFromCsv(csv, title, songs).mix, endFade }));
  return { id: uid('p-'), name: 'Sangeet medleys', songs, mixes, output: { ...DEFAULT_OUTPUT }, updated: Date.now() };
}

export function emptyProject(name: string): Project {
  return {
    id: uid('p-'), name, songs: [], output: { ...DEFAULT_OUTPUT }, updated: Date.now(),
    mixes: [{ id: uid('m-'), title: 'Mix 1', endFade: 3, clips: [] }],
  };
}

/** Project file for sharing: the plan only, never audio. */
export const PROJECT_FORMAT = 'medley-maker/1';

export function projectToFile(project: Project): string {
  return JSON.stringify({ format: PROJECT_FORMAT, project }, null, 2);
}

export function projectFromFile(text: string): Project {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error("That file isn't a Medley Maker project."); }
  const d = data as { format?: string; project?: Project };
  if (d.format !== PROJECT_FORMAT || !d.project || !Array.isArray(d.project.songs) || !Array.isArray(d.project.mixes)) {
    throw new Error("That file isn't a Medley Maker project.");
  }
  // New id so importing never overwrites an existing project on this device.
  return { ...d.project, id: uid('p-'), output: { ...DEFAULT_OUTPUT, ...d.project.output }, updated: Date.now() };
}
