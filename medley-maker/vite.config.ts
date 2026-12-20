import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { precacheList, serviceWorkerSource } from './src/lib/precache';

/** After the build, list every output file and write dist/sw.js so the app works offline. */
function serviceWorker(): Plugin {
  let config: ResolvedConfig;
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  return {
    name: 'medley-service-worker',
    apply: 'build',
    configResolved(c) { config = c; },
    closeBundle() {
      const outDir = resolve(config.root, config.build.outDir);
      const files = walk(outDir).map((p) => relative(outDir, p).split(sep).join('/'));
      const urls = precacheList(files);
      const hash = createHash('sha256');
      for (const f of files.sort()) if (f !== 'sw.js') hash.update(f).update(readFileSync(join(outDir, f)));
      writeFileSync(join(outDir, 'sw.js'), serviceWorkerSource(urls, hash.digest('hex').slice(0, 12)));
    },
  };
}

export default defineConfig({
  plugins: [svelte(), serviceWorker()],
  base: './',
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
});
