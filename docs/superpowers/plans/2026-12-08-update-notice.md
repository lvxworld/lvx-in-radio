# New Version Notice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app tells the listener when a newer LVX in Radio release is published on GitHub, with a Download / Later card, and never updates itself.

**Architecture:** A small server-side service, `UpdateCheck`, shaped like `Season` (`src/radio/season.js`): it fetches the GitHub latest-release JSON at start and every 24 h, keeps a snapshot, emits `change`, and stores the dismissed version in `<data>/update.json`. The snapshot rides on the SSE stream as `update`, and one POST route dismisses it. The window renders a `signal-card` in the notice stack.

**Tech Stack:** Node 24 (global `fetch`, `AbortSignal.timeout`), node:test, dc-runtime `index.html`.

**Spec:** `docs/superpowers/specs/2026-12-08-update-notice-design.md`

## Global Constraints

- Inform only: no download, no installer, no Electron autoUpdater.
- Releases URL: `https://api.github.com/repos/lvxworld/lvx-in-radio/releases/latest`, overridable with `LVX_UPDATE_URL`.
- Accept only `tag_name` matching `/^v(\d+)\.(\d+)\.(\d+)$/` and `html_url` starting with `https://github.com/lvxworld/lvx-in-radio/releases/`; anything else means no update.
- 10 s fetch timeout; recheck every 24 h; every timer `unref`'d; no other timers.
- Any failure (offline, HTTP error, bad JSON, rate limit) is silent: no toast, no console noise, snapshot unchanged.
- Card copy, English: kicker `New version`, title `LVX in Radio <version>` (version without the `v`), quote `You have <current>. Nothing is installed for you.`, buttons `Download` and `Later`.
- Do not edit vendored files. Code clean: no unused code; keep CLAUDE.md and release notes in step.

## Review Focus

1. Same version or an older release (a dev build ahead of the latest release, as 0.2.4 is today vs v0.2.3): no card. Test in Task 1.
2. Version compared as numbers, not strings (`0.2.10` > `0.2.9`). Test in Task 1.
3. A tag like `v0.3.0-beta` or an `html_url` on another host: no card, and Download can never open a foreign URL. Test in Task 1.
4. Later survives a restart (dismissed version read back from `update.json`), and a corrupt `update.json` is treated as nothing dismissed. Test in Task 1.
5. Closing the app while a check is in flight neither throws nor keeps the process alive. Test in Task 1 (`close()` aborts).

---

### Task 1: `UpdateCheck` service

**Files:**
- Create: `src/update-check.js`
- Test: `tests/update-check.test.js`

**Interfaces:**
- Produces:
  - `export const RELEASES_URL = 'https://api.github.com/repos/lvxworld/lvx-in-radio/releases/latest'`
  - `export function isNewer(a: string, b: string): boolean` (both `x.y.z`, true when `a` > `b`)
  - `export class UpdateCheck extends EventEmitter`
    - `constructor({ current: string, path: string, url = RELEASES_URL, fetch = globalThis.fetch, intervalMs = 86_400_000 })`
    - `async load(): Promise<void>` reads `path` (`{ dismissed: "x.y.z" }`), missing or invalid file means none
    - `start(): void` checks once now, then every `intervalMs`
    - `async check(): Promise<void>` one fetch; emits `change` only when the snapshot changes
    - `snapshot(): { available: boolean, version?: string, current: string, url?: string }` — `available` true only for a valid, newer, not dismissed release
    - `async dismiss(version: string): Promise<void>` saves it, emits `change`
    - `close(): void` clears the timer and aborts an in-flight fetch

- [ ] **Step 1: Write the failing tests** in `tests/update-check.test.js`, with a fake `fetch` returning `{ ok, json() }` and a temp dir:
  - `newer release is available`: current `0.2.4`, tag `v0.2.5`, valid url → `snapshot()` deep-equals `{ available: true, version: '0.2.5', current: '0.2.4', url }`.
  - `same or older release is not`: tags `v0.2.4` and `v0.2.3` → `available: false`.
  - `versions compare as numbers`: `isNewer('0.2.10','0.2.9') === true`, `isNewer('0.10.0','0.9.9') === true`, `isNewer('0.2.4','0.2.4') === false`.
  - `odd releases are ignored`: tag `v0.3.0-beta`; tag `0.3.0` without `v`; url `https://evil.example/x`; missing fields; `ok: false`; `fetch` rejecting → all `available: false`, `check()` resolves.
  - `later is remembered across restarts`: dismiss `0.2.5`, new instance on same path + `load()` → `available: false`; then release `v0.2.6` → `available: true`.
  - `corrupt state file counts as nothing dismissed`: write `{nope` → `load()` resolves, release `v0.2.5` available.
  - `change fires only when the snapshot changes`: two identical checks → one `change`.
  - `close aborts an in-flight check`: fake fetch that waits on `signal` → `close()`; `check()` resolves without throwing.
- [ ] **Step 2:** `node --test tests/update-check.test.js` → FAIL (module missing).
- [ ] **Step 3:** Implement `src/update-check.js`. Pass `signal: AbortSignal.any([this.#abort.signal, AbortSignal.timeout(10_000)])` and the header `Accept: application/vnd.github+json`. Timer via `setInterval(...).unref()`. Write `update.json` atomically the way other stores do (temp file + rename) if a helper exists, otherwise plain `writeFile`.
- [ ] **Step 4:** `node --test tests/update-check.test.js` → PASS.
- [ ] **Step 5:** Leave uncommitted for lead review.

### Task 2: Wire into the server and SSE

**Files:**
- Modify: `src/config.js` (add `update: { path: join(dataDir, 'update.json'), url: env.LVX_UPDATE_URL ?? RELEASES_URL }`)
- Modify: `src/start.js` (create `UpdateCheck` with `current` = `package.json` version, `load()`, pass to `createApp`, `start()` after `season.start()`, `close()` in `close()`)
- Modify: `src/server/app.js` (accept `update` in `createApp`; add `update: update.snapshot()` to the `/api/events` snapshot and `update` to its wakers next to `season`; route `POST /api/update/dismiss` with body `{ version }` → 204, 400 if `version` is not a string)
- Test: `tests/update-check.test.js` (API part) or `tests/start-radio.test.js` if that is where wiring is tested

**Interfaces:**
- Consumes: `UpdateCheck` from Task 1.
- Produces: SSE snapshot field `update: { available, version?, current, url? }`; `POST /api/update/dismiss {version}`.

- [ ] **Step 1: Failing test** `dismiss route hides the card`: `createApp({ station, uiDir, update })` with an `UpdateCheck` on a fake fetch (`v0.2.5`), POST `/api/update/dismiss {"version":"0.2.5"}` → 204 and `update.snapshot().available === false`; POST `{}` → 400.
- [ ] **Step 2:** run it → FAIL.
- [ ] **Step 3:** implement the wiring above. `start.js` must not make the real network call in tests: tests that call `startRadio` set `LVX_UPDATE_URL` to a local closed port or the config passes a stub; pick whichever keeps `npm test` offline.
- [ ] **Step 4:** `npm test` → all pass (was 666).
- [ ] **Step 5:** Leave uncommitted.

### Task 3: The card in the window

**Files:**
- Modify: `src/ui/index.html` (notice stack: a new `<sc-if value="{{ updateOpen }}">` `signal-card` after the news card; `applySnapshot` stores `snapshot.update` in `state.update`; `renderVals()` supplies `updateOpen`, `updateVersion`, `updateCurrent`, `updateUrl`, `updateLater`)
- Modify: `src/ui/assets/radio-client.js` only if a POST helper is needed (`window.LvxRadio.post` already exists)

**Interfaces:**
- Consumes: SSE `update` field and `POST /api/update/dismiss` from Task 2.

- [ ] **Step 1:** Markup: `<div class="notice signal-card" style="--signal:#f2a33a" role="alertdialog" aria-label="A new version of LVX in Radio is available">`, beacon, kicker `New version`, title `<h2>LVX in Radio {{ updateVersion }}</h2>`, quote `You have {{ updateCurrent }}. Nothing is installed for you.`, actions: `<a class="signal-card-go" href="{{ updateUrl }}" target="_blank" rel="noopener noreferrer">Download</a>` (the existing `setWindowOpenHandler` in `src/electron/main.js` opens https in the browser) and `<button class="signal-card-later" sc-camel-on-click="{{ updateLater }}">Later</button>`. Download also dismisses that version.
- [ ] **Step 2:** `updateLater` posts `/api/update/dismiss` with the version; on error, toast nothing (silent).
- [ ] **Step 3:** If the `a.signal-card-go` needs styling to match the button, add it to the stylesheet that owns `.signal-card-go` (no new file).
- [ ] **Step 4: Browser check** with `LVX_UPDATE_URL` pointing at a local JSON file server returning `{"tag_name":"v0.2.9","html_url":"https://github.com/lvxworld/lvx-in-radio/releases/tag/v0.2.9"}`: `npm start`, card shows on On air and Create, Later hides it and it stays hidden after reload and restart, console clean. Screenshot at normal size and 1120×720.
- [ ] **Step 5:** Leave uncommitted.

### Task 4: Docs, review, DMG, PR

**Files:**
- Modify: `CLAUDE.md` (one short paragraph under UI: what `UpdateCheck` does, `LVX_UPDATE_URL`, inform only)
- Modify: `.github/release-notes.md` (one bullet: "**New versions, announced.** …")

- [ ] **Step 1:** Lead reviews the diff against this plan and the spec; Codex fixes findings.
- [ ] **Step 2:** `npm test` green; `node --test tests/power-usage.test.js` green.
- [ ] **Step 3:** `npm run dist`; open the packaged app with empty data and `LVX_UPDATE_URL` on the local fake → card shows, Download opens the browser, Later persists across relaunch; without the override (real GitHub, latest v0.2.3) → no card.
- [ ] **Step 4:** Lead commits on `feature/christmas-edition`, pushes, and comments on PR #16 for Ivan (owner authorized on 2026-12-08).
