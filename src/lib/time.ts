/** '1:12' -> 72, '0:01:12.5' -> 72.5, '40' -> 40. Returns null for anything else. */
export function parseTime(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  const text = value.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(text)) return null;
  return text.split(':').reduce((acc, part) => acc * 60 + parseFloat(part), 0);
}

/** 72.4 -> '1:12.4'; whole seconds drop the decimal: 72 -> '1:12'. */
export function formatTime(seconds: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const s = Math.round(Math.max(0, seconds) * factor) / factor;
  const minutes = Math.floor(s / 60);
  const rest = Number((s - minutes * 60).toFixed(decimals));
  const secText = Number.isInteger(rest) ? String(rest).padStart(2, '0') : rest.toFixed(decimals).padStart(decimals + 3, '0');
  return `${minutes}:${secText}`;
}
