# Deploying on Cloudflare Pages (free)

The app is a static site: no server, no database, no secrets. Cloudflare Pages builds it from this
private GitHub repo and redeploys on every push to `main`. Audio is never uploaded anywhere. It stays in the
phone's browser storage, and the site's Content-Security-Policy (`public/_headers`) blocks the page from
connecting to any other site.

## One-time setup (about 5 minutes, in the Cloudflare dashboard)

1. Sign in at dash.cloudflare.com (a free account is enough).
2. **Workers & Pages → Create → Pages → Connect to Git.** Authorise the Cloudflare GitHub app for
   `Buildsomething` only (private repos are fine).
3. Settings:

   | Setting | Value |
   |---|---|
   | Production branch | `main` |
   | Framework preset | None |
   | Root directory (advanced) | `medley-maker` |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

   Node 22 comes from `medley-maker/.node-version`; no environment variables are needed.
4. **Save and Deploy.** The site goes live at `https://<project-name>.pages.dev`.
5. Optional, under **Settings → Builds**:
   - *Build watch paths → Include* `medley-maker/*`, so Career OS changes elsewhere in the repo don't trigger builds.
   - *Branch control*: turn off preview deployments if you don't want a URL for every branch.

After that, merging to `main` redeploys automatically. Phones with the app installed pick up the new version
the next time they open it online and show **A new version is ready · Reload**.

## Who can open it

The `pages.dev` address is public to anyone who has the link. Search engines are told not to index it
(`robots.txt`, `X-Robots-Tag`). There is no data on the server to see: songs and projects live only on each
device. The site files do include the sangeet seed project (song titles and the cue notes). If that should stay
private, put the site behind **Cloudflare Access** (Zero Trust, free for up to 50 people) with an email
one-time-PIN policy. Note that Access needs signing in again when its session expires, which needs a network
connection.

## What's in `dist/`

| File | Why |
|---|---|
| `index.html`, `assets/*` | The app (hashed file names, cached for a year) |
| `sw.js` | Generated at build time with the list of every file, so the app works offline |
| `manifest.webmanifest`, `icons/*` | Add to Home Screen name, colours and icons |
| `_headers` | Security headers (CSP, no-referrer, noindex) and cache rules, read by Cloudflare Pages |
| `robots.txt` | Keeps search engines out |

`npm run serve` serves `dist/` locally with the same headers, which is how the e2e check runs.
