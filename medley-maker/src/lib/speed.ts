/**
 * Practice speed: play a mix slower without changing its pitch. Listening only; renders are always 100%.
 * Uses the browser's own time-stretching on <audio> (playbackRate with preservesPitch on).
 */
export const SPEEDS = [0.8, 0.85, 0.9, 0.95, 1] as const;

/** Any value -> the nearest allowed practice speed (80–100% in 5% steps). */
export function clampSpeed(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return 1;
  return SPEEDS.reduce((best, s) => (Math.abs(s - n) < Math.abs(best - n) ? s : best), 1 as number);
}

/** 0.9 -> '90%' */
export const speedLabel = (speed: number): string => `${Math.round(speed * 100)}%`;

/** How long a mix of `seconds` takes to hear at `speed`. */
export const practiceSeconds = (seconds: number, speed: number): number => seconds / clampSpeed(speed);

type PitchAudio = HTMLMediaElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean; mozPreservesPitch?: boolean };

/** Set the speed on a player, keeping the pitch (older Safari and Firefox use prefixed names). */
export function applySpeed(el: HTMLMediaElement, speed: number): void {
  const a = el as PitchAudio;
  a.preservesPitch = true;
  a.webkitPreservesPitch = true;
  a.mozPreservesPitch = true;
  const s = clampSpeed(speed);
  a.defaultPlaybackRate = s; // survives a new src on some browsers
  a.playbackRate = s;
}

const KEY = 'medley-maker:speed';
export function loadSpeed(): number {
  try { return clampSpeed(localStorage.getItem(KEY) ?? 1); } catch { return 1; }
}
export function saveSpeed(speed: number): void {
  try { localStorage.setItem(KEY, String(clampSpeed(speed))); } catch { /* private mode */ }
}
