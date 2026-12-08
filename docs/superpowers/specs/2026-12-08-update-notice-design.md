# New version notice (short design)

Approved by the owner on 2026-12-08, to ship in v0.2.4 (PR #16).

## Intent

Tell the listener when a newer LVX in Radio release is out on GitHub. Inform only: the app never downloads or installs anything.

## Goals

- At launch, and every 24 hours while the app stays open, ask GitHub for the latest published release.
- If its version is newer than the running one, show a card in the notice stack: kicker "New version", title "LVX in Radio <version>", buttons **Download** (opens the release page in the browser) and **Later**.
- **Later** remembers that version: the card comes back only for a newer one.

## Non-goals and anti-goals

- No auto-update, no download, no installer, no Electron autoUpdater.
- No error or toast when offline, rate-limited or when GitHub answers oddly: the check fails silently.
- No frequent timers or polling: must not regress the PR #14 power work.

## Constraints

- The request is `GET https://api.github.com/repos/lvxworld/lvx-in-radio/releases/latest` (drafts and pre-releases are already excluded by GitHub). Remote input: accept only a `tag_name` of the form `v<major>.<minor>.<patch>` and an `html_url` that starts with `https://github.com/lvxworld/lvx-in-radio/releases/`; anything else counts as no update.
- 10 s timeout. Timers `unref`'d so they never keep the process alive.
- The running version is the one the server already reads from `package.json` (`src/server/app.js`, `VERSION`).
- The dismissed version is stored in `<data>/update.json`.
- `LVX_UPDATE_URL` overrides the releases URL, for tests and DMG checks, like `LVX_STATION_CATALOG_URL`.
- UI copy in English; the card reuses the existing `signal-card` look; reduced motion is respected by the existing card styles.

## Approaches

- **Server-side check (chosen).** The local server fetches GitHub, like the live catalog and news feeds already do, and exposes the result on the API; the window only renders a card. Testable with node:test and a fake fetch, works in `npm start` and the app.
- Electron main process check with a native notification: macOS notification permissions and no browser preview; rejected.
- Renderer fetches GitHub directly: the page would talk to the internet and the logic would be untestable without a browser; rejected.

## Left to the builder

Module name and placement, the exact API route names, and where the card's state lives in `index.html`.
