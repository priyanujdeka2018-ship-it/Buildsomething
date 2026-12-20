/** Add to Home Screen and offline: registers the service worker and tracks install / update state. */

interface InstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

const nav = typeof navigator !== 'undefined' ? navigator : undefined;
const isIOS = !!nav && (/iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1));
const standalone = typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (nav as Navigator & { standalone?: boolean })?.standalone === true);

export const pwa = $state({
  /** Android / desktop Chrome: the browser offered an install prompt we can show from the menu. */
  canInstall: false,
  /** iPhone/iPad in Safari, not yet on the Home Screen: show the Share → Add to Home Screen steps. */
  showIOSHint: isIOS && !standalone,
  installed: standalone,
  offlineReady: false,
  updateReady: false,
});

let deferred: InstallPromptEvent | null = null;
let waiting: ServiceWorker | null = null;

export function registerPwa(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    pwa.canInstall = true;
  });
  window.addEventListener('appinstalled', () => { pwa.canInstall = false; pwa.installed = true; deferred = null; });

  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only reload when the person asked for the update, not on the very first install.
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const watch = (sw: ServiceWorker | null) => {
      if (!sw) return;
      const check = () => {
        if (sw.state === 'installed') {
          if (navigator.serviceWorker.controller) { waiting = sw; pwa.updateReady = true; }
          else pwa.offlineReady = true;
        }
        if (sw.state === 'activated') pwa.offlineReady = true;
      };
      check();
      sw.addEventListener('statechange', check);
    };
    if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; pwa.updateReady = true; }
    if (reg.active) pwa.offlineReady = true;
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // Look for a new version when the app comes back to the front (phones keep PWAs open for days).
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { /* offline support unavailable (e.g. private mode); the app still works online */ });
}

export async function install(): Promise<void> {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice.catch(() => null);
  deferred = null;
  pwa.canInstall = false;
}

export function applyUpdate(): void {
  if (waiting) waiting.postMessage('skip-waiting');
  else location.reload();
}
