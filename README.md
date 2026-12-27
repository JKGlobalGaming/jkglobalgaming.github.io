# jkglobalgaming.github.io

Org-level GitHub Pages site for [JK Global Gaming](https://jkglobalgaming.github.io/).

This repo exists for two reasons:

1. **`app-ads.txt`** — Google AdMob requires the file to live at the root of the
   developer website to verify ownership of the apps using their SDK. AdMob
   walks up from each app's marketing URL (`jkglobalgaming.github.io/<app>/`)
   to `jkglobalgaming.github.io/app-ads.txt`. Without this, apps show as
   "Not verified" in the AdMob console.

2. **`index.html`** — a small landing page so the bare domain doesn't 404.

The repo is **public** because both files have to be publicly readable for
AdMob's verifier and Apple's App Store reviewers.

Per-app pages (privacy / support / marketing) live under each app's own
private repo at `<app>/docs/` and are served at
`jkglobalgaming.github.io/<app>/`.

`lexicon-daily/` is the browser version of Lexicon's daily puzzle, with no build
step. `engine.js` holds the rules, ported from the app; keep the order of its
random calls or the boards stop matching the app.
