/**
 * On-device storage (IndexedDB): projects, and each song's audio file so it doesn't have to be re-added
 * every visit. Files are stored as ArrayBuffers, which every browser (including older iPhones) can keep.
 * Nothing leaves the device.
 */
import type { Project } from './types';

export interface StoredFile { name: string; type: string; size: number; duration: number | null; data: ArrayBuffer }
export interface FileInfo { name: string; size: number; duration: number | null }

const DB_NAME = 'medley-maker';
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('projects', { keyPath: 'id' });
      req.result.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error ?? req.error);
    t.onabort = () => reject(t.error ?? new Error('Storage is full or blocked.'));
  });
}

const fileKey = (projectId: string, songId: string) => `${projectId}/${songId}`;

export const db = {
  allProjects: () => tx<Project[]>('projects', 'readonly', (s) => s.getAll() as IDBRequest<Project[]>),
  putProject: (p: Project) => tx('projects', 'readwrite', (s) => s.put(p)),
  deleteProject: async (p: Project) => {
    await tx('projects', 'readwrite', (s) => s.delete(p.id));
    const db = await open();
    const t = db.transaction('files', 'readwrite');
    t.objectStore('files').delete(IDBKeyRange.bound(`${p.id}/`, `${p.id}/\uffff`));
  },
  putFile: (projectId: string, songId: string, file: StoredFile) =>
    tx('files', 'readwrite', (s) => s.put(file, fileKey(projectId, songId))),
  getFile: (projectId: string, songId: string) =>
    tx<StoredFile | undefined>('files', 'readonly', (s) => s.get(fileKey(projectId, songId)) as IDBRequest<StoredFile | undefined>),
  deleteFile: (projectId: string, songId: string) => tx('files', 'readwrite', (s) => s.delete(fileKey(projectId, songId))),
  /** Name, size and duration of every stored file in a project, without loading the audio. */
  async fileInfos(projectId: string): Promise<Record<string, FileInfo>> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const out: Record<string, FileInfo> = {};
      const t = db.transaction('files', 'readonly');
      const req = t.objectStore('files').openCursor(IDBKeyRange.bound(`${projectId}/`, `${projectId}/\uffff`));
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        const v = cur.value as StoredFile;
        out[String(cur.key).slice(projectId.length + 1)] = { name: v.name, size: v.size, duration: v.duration };
        cur.continue();
      };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
    });
  },
};

/** Ask the browser not to clear our storage when space runs low (helps on iPhones). */
export function requestPersistence(): void {
  navigator.storage?.persist?.().catch(() => {});
}

/** Read a track's length from its metadata, without decoding it. */
export function probeDuration(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (d: number | null) => { URL.revokeObjectURL(url); resolve(d); };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    audio.src = url;
  });
}
