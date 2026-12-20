/** Sample project: the three sangeet medleys from Notion (Wedding HQ › Deliverables). */
import songsCsv from '../../samples/sangeet/songs.csv?raw';
import m1 from '../../samples/sangeet/medley-1.csv?raw';
import m2 from '../../samples/sangeet/medley-2.csv?raw';
import m3 from '../../samples/sangeet/medley-3.csv?raw';
import { parseCsv, mixFromCsv } from './csv';
import { parseTime } from './time';
import { DEFAULT_OUTPUT, uid, type Project, type Song } from './types';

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
  const mixes = [
    ['Medley 1: Romance, violin bridge, party', m1],
    ['Medley 2: Party first, romance last', m2],
    ['Medley 3: Film story in chapters', m3],
  ].map(([title, csv]) => mixFromCsv(csv, title, songs).mix);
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
