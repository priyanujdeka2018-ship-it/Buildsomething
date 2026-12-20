/** File names keep letters, digits, spaces, dots, dashes and underscores only. */
export function safeFileName(title: string, ext: string): string {
  const base = title.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'medley';
  return `${base}.${ext}`;
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareFile(blob: Blob, name: string): boolean {
  try { return !!navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] }); } catch { return false; }
}

/** Opens the phone's share sheet (WhatsApp, Files, AirDrop...). Returns false if the user cancels. */
export async function shareFile(blob: Blob, name: string, title: string): Promise<boolean> {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title });
    return true;
  } catch { return false; }
}

/** Read a picked file as text (CSV, project file). */
export function pickText(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    input.click();
  });
}

const PALETTE = ['#e4572e', '#2f9c95', '#f3a712', '#6a4c93', '#1982c4', '#8ac926', '#d1495b', '#00798c', '#ff7f51', '#5e548e'];
export function songColour(index: number): string {
  return index < 0 ? '#9aa0a6' : PALETTE[index % PALETTE.length];
}
