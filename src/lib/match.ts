import type { Song } from './types';

/** 'Koi Mil Gaya (KKHH) - 320kbps.mp3' -> 'koi mil gaya kkhh 320kbps' */
export function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.(mp3|m4a|wav|flac|aac|ogg|opus|mp4)$/i, '')
    .replace(/[^a-z0-9\u0900-\u0dff]+/g, ' ')
    .trim();
}

/**
 * Find the song a dropped file belongs to. Exact matches on the expected file name, id or title win;
 * otherwise the longest song title contained in the file name (or vice versa), if any.
 * Songs in `taken` already got a file in this batch and are skipped.
 */
export function matchFile(fileName: string, songs: Song[], taken: Set<string> = new Set()): Song | null {
  const f = normalise(fileName);
  const free = songs.filter((s) => !taken.has(s.id));
  const exact = free.find((s) => (s.fileName && normalise(s.fileName) === f) || normalise(s.id) === f || normalise(s.title) === f);
  if (exact) return exact;
  let best: Song | null = null, bestLen = 0;
  for (const s of free) {
    const t = normalise(s.title);
    if (t.length < 4) continue;
    if ((f.includes(t) || t.includes(f)) && t.length > bestLen) { best = s; bestLen = t.length; }
  }
  return best;
}

/** Title for a new song made from a file name: 'koi-mil-gaya_HQ.mp3' -> 'koi mil gaya HQ'. */
export function titleFromFile(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
