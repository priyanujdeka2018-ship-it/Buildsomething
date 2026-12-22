---
name: verify
description: Build and drive Medley Maker in headless Chromium at phone size to verify a change.
---
From `medley-maker/`:

```bash
npm ci && npm run build
e2e/make-test-audio.sh <audio-dir>     # 14 stand-in tracks, needs ffmpeg
npm run serve &                        # dist/ on :4173 with the Cloudflare headers (CSP enforced)
CHROME=/opt/pw-browsers/chromium node e2e/render-check.mjs <audio-dir> <out-dir>   # about 2.5 min
```

For your own script, import `chromium` from `playwright-core` and copy the launch options from `e2e/render-check.mjs`.

Flows worth driving: make a mix, change practice speed, remake, edit after a render (stale note), cue sheet,
switch mix or tab during a render, delete a mix or project, offline reload, update banner.

Gotchas:
- Stub `window.print` before clicking Cue sheet, or `page.pdf()` fails with "already being printed".
- The ⋯ menus are `<summary>`: use `summary[aria-label="Mix menu"]`, not the button role.
- Update banner: serve a copy of `dist/`, change the cache name in its `sw.js`, then reload.
- `ERR_FILE_NOT_FOUND` in the console is expected if you probe a released blob URL.
- Split A is the fastest mix to render (about 5 s).
