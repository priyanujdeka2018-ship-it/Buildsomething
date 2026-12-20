/**
 * CSV import/export of a mix, so mixes can be planned in Excel or Google Sheets.
 *
 * Columns (any order, header names case-insensitive):
 *   song        song title or id (blank or "silence" for a silent block)
 *   length      block length (m:ss)              -- or both of:
 *   at, until   position in the mix (m:ss)
 *   transition  cut | crossfade | fadedown (into the next block; default cut)
 *   seconds     length of that transition (default 2)
 *   in          optional start point in the original track, for this block only
 *   note        optional
 */
import { parseTime, formatTime } from './time';
import { uid, type Clip, type Mix, type Song, type TransitionType } from './types';
import { normalise } from './match';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';' || ch === '\t') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const TRANSITION_WORDS: Record<string, TransitionType> = {
  cut: 'cut', 'hard cut': 'cut', '': 'cut',
  crossfade: 'crossfade', 'cross fade': 'crossfade', xfade: 'crossfade', blend: 'crossfade',
  fadedown: 'fadedown', 'fade down': 'fadedown', fade: 'fadedown', 'fade out': 'fadedown',
};

export interface CsvImport { mix: Mix; newSongs: Song[]; warnings: string[] }

export function mixFromCsv(text: string, title: string, songs: Song[]): CsvImport {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one block.');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const c = { song: col('song'), length: col('length'), at: col('at'), until: col('until'),
    transition: col('transition'), seconds: col('seconds'), inPoint: col('in'), note: col('note') };
  if (c.song < 0) throw new Error('The CSV needs a "song" column.');
  const byLength = c.length >= 0;
  if (!byLength && (c.at < 0 || c.until < 0)) throw new Error('The CSV needs a "length" column, or "at" and "until" columns.');

  const pool = [...songs];
  const newSongs: Song[] = [];
  const warnings: string[] = [];
  const clips: Clip[] = [];

  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const name = get(c.song);
    let length: number | null;
    if (byLength) length = parseTime(get(c.length));
    else {
      const at = parseTime(get(c.at)), until = parseTime(get(c.until));
      length = at !== null && until !== null ? until - at : null;
      if (at !== null && clips.length && Math.abs(clips.reduce((s, x) => s + x.length, 0) - at) > 0.05) {
        warnings.push(`Row ${line}: starts at ${get(c.at)} but the previous block ends elsewhere; lengths were used as given.`);
      }
    }
    if (length === null || length <= 0) throw new Error(`Row ${line}: couldn't read the length or times.`);

    const word = get(c.transition).toLowerCase();
    const transition = TRANSITION_WORDS[word];
    if (!transition) throw new Error(`Row ${line}: transition "${get(c.transition)}" should be cut, crossfade or fadedown.`);
    const secondsText = get(c.seconds);
    const seconds = secondsText ? Number(secondsText) : transition === 'cut' ? 0 : 2;
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`Row ${line}: seconds "${secondsText}" isn't a number.`);
    const inPoint = get(c.inPoint) ? parseTime(get(c.inPoint)) : null;
    if (get(c.inPoint) && inPoint === null) throw new Error(`Row ${line}: start point "${get(c.inPoint)}" isn't a time.`);

    const silent = name === '' || name.toLowerCase() === 'silence';
    let songId: string | undefined;
    if (!silent) {
      const key = normalise(name);
      let song = pool.find((s) => normalise(s.id) === key || normalise(s.title) === key);
      if (!song) {
        song = { id: uid('s-'), title: name, inPoint: 0 };
        pool.push(song); newSongs.push(song);
      }
      songId = song.id;
    }
    clips.push({ id: uid('c-'), kind: silent ? 'silence' : 'song', songId, length, transition, seconds,
      ...(inPoint !== null ? { inPoint } : {}), ...(get(c.note) ? { note: get(c.note) } : {}) });
  });

  const total = clips.reduce((s, x) => s + x.length, 0);
  return { mix: { id: uid('m-'), title, target: total, endFade: 3, clips }, newSongs, warnings };
}

function cell(value: string): string {
  return /[",\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Export uses "length", plus an informational "starts" column that import ignores. */
export function mixToCsv(mix: Mix, songs: Song[]): string {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const lines = ['starts,song,length,transition,seconds,in,note'];
  let pos = 0;
  mix.clips.forEach((clip, i) => {
    const last = i === mix.clips.length - 1;
    const title = clip.kind === 'silence' ? 'silence' : byId.get(clip.songId ?? '')?.title ?? '';
    lines.push([
      formatTime(pos), cell(title), formatTime(clip.length),
      last ? '' : clip.transition, last || clip.transition === 'cut' ? '' : String(clip.seconds),
      clip.inPoint !== undefined ? formatTime(clip.inPoint) : '', cell(clip.note ?? ''),
    ].join(','));
    pos += clip.length;
  });
  return lines.join('\n') + '\n';
}
