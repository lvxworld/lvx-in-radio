# Christmas Edition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **This repository, this plan:** every task is implemented by **Codex** (herdr terminal `xmas`) in
> the worktree `/Users/theluke/Development/lux-in-radio-xmas`. The lead (Claude) does not write
> product code: it reviews each task's diff and test run against this plan and the spec, and sends
> corrections back before the next task starts. Local only: no push, no tag, no release.

**Goal:** Ship v0.2.4 with a self-expiring Christmas edition: a locked "Christmas" scenario with a fixed YuE2 recipe, the approved festive Create screen, and Santa + Mrs. Claus as family-safe DJs. Hand the owner a DMG for a real user test.

**Architecture:** One shared definition (`src/ui/assets/christmas.js`) is imported by the server and by the page, the same way `lvx-code.js` already is. The server owns the lock (normalising every Christmas config), library isolation (`xmas-` buckets) and the edition clock (`src/radio/season.js`, sent on the SSE snapshot). The page reads `season` from the snapshot, locks Create for Christmas and draws the hat, seal and snow, ported from the approved mockup. DJ work stays inside `src/radio/dj/`: a `christmas` style, two new hosts, per-host voice instructions and a family filter.

**Tech Stack:** Node 24 ESM, `node:test`, Electron 45, Canvas 2D/SVG in a dc-runtime page, audio.cpp (YuE2, Qwen3-TTS), llama.cpp (Qwen3.5-4B).

**Spec:** `docs/superpowers/specs/2026-12-06-christmas-edition-design.md`. Approved look: `docs/superpowers/specs/2026-12-06-christmas-edition-mockup.html` (the source for every visual in Task 9).

## Global Constraints

- Node 24+; if Homebrew node fails prefix `PATH=/opt/homebrew/opt/node@24/bin:$PATH`.
- `npm test` must pass after every task (fake engine, no GPU).
- UI copy in English. Display name **LVX in Radio**.
- Never reorder or delete `SCENARIOS` entries; Christmas is index **9**.
- Never edit vendored files (`assets/vendor/*`, dc-runtime) or `POC/`.
- Battery (owner, 2026-12-06): the Christmas additions must not bring back the power drain Ivan fixed in v0.2.3 (PR #14, `d751450`, `tests/power-usage.test.js`). Decorative animation respects `prefers-reduced-motion`, runs only while it is on screen, and requests no frames while the window is hidden, in menu-bar-only mode, on another tab, or when Christmas is not selected. Server timers stay `unref`'d and stop when not needed (the Season clock already does).
- An exception in `renderVals()` blanks the window: check the console after every UI change.
- Edition window: active until local `new Date(2026, 11, 26, 0, 0, 0)`; build switch `CHRISTMAS_EDITION = true` in this release.
- Sung requests stay `cot=off` + lyrics `[instrumental]`; Instrumental only stays the planned/muted path. No lyric writer.
- Commit locally after each task with the attribution trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (Codex adds `Co-Authored-By: Codex <noreply@openai.com>` too). Never push.

## Review Focus

1. **A Christmas station saved before the cutoff, reopened after it**: it must tune, generate and show the seal; it must not become Have fun. Test owned by Task 5 (server) and Task 8 (UI restore).
2. **A Lux code with scenario 9 and edited DNA** (someone tampers with the mix): the server rejects it instead of playing an ordinary sound under the Christmas seed. Test owned by Task 4.
3. **Toggling Instrumental only on Christmas while a song is composing**: the running song finishes, and replays never cross the sung/instrumental buckets. Test owned by Task 3.
4. **A DJ writer line that slips an unsafe topic** ("naughty list", "I'm watching you", a brand): it is rejected, retried once, then a reviewed Christmas fallback plays. Ordinary hosts on a Christmas station get the same filter. Test owned by Task 7.
5. **App left open across midnight 25→26 December** (window hidden, mini player only): the snapshot flips `season.christmas.active` to false within a minute. The open Create draft leaves Christmas only when it is not mid-drag, and a composing song finishes. Test owned by Task 5 (clock) and Task 8 (draft fallback).

---

### Task 1: Shared Christmas definition and fixed recipe

**Files:**
- Create: `src/ui/assets/christmas.js`
- Modify: `src/radio/style.js:60-71` (SCENARIO_MOOD), `:186-206` (validateConfig), `:252-276` (buildStyle)
- Test: `tests/christmas.test.js`

**Interfaces:**
- Produces (exports of `src/ui/assets/christmas.js`, plain ESM, no Node APIs):
  - `CHRISTMAS_SCENARIO = 'Christmas'`
  - `CHRISTMAS = { n:'Christmas', code:'XMAS', c:'#c8443c', g:{Jazz:45, Pop:35, Classical:20}, e:45, bpm:100, dark:20, melody:true, st:'Snow Globe', stInstrumental:'Snow Globe Instrumental', tag:'Lights on the tree, cocoa in hand, everyone singing along.', energyLabel:'Cozy and bright' }`
  - `CHRISTMAS_STYLE_SUNG`, `CHRISTMAS_STYLE_INSTRUMENTAL`: the two exact strings in spec §2.
  - `isChristmas(config) -> boolean` (`config?.scenario === 'Christmas'`)
  - `canonicalChristmas({ seed, instrumental } = {}) -> config`: `{ mix:{Jazz:45,Pop:35,Classical:20}, energy:45, bpm:100, dark:20, melody:true, scenario:'Christmas', mood:'', flavors:[], ...(instrumental ? {instrumental:true} : {}), ...(seed !== undefined ? {seed} : {}) }`
  - `sameChristmasDna(config) -> boolean`: true when mix, energy, bpm, dark, melody, mood, flavors and hint match the canonical config (seed and instrumental ignored).
  - `CHRISTMAS_TITLES`: a reviewed list of 12 titles. Start from "Paper Stars", "Lanterns in the Snow", "A Little Light"; the owner reviews the rest at the Task 6 gate.

- [ ] **Step 1: Write the failing tests** in `tests/christmas.test.js`:
  - `buildStyle(canonicalChristmas())` equals `CHRISTMAS_STYLE_SUNG` exactly; `buildStyle(canonicalChristmas({instrumental:true}))` equals `CHRISTMAS_STYLE_INSTRUMENTAL`.
  - `validateConfig(canonicalChristmas({seed: 7}))` does not throw, with any system date.
  - `sameChristmasDna({...canonicalChristmas(), mix:{Jazz:50,Pop:30,Classical:20}})` is false; with only seed and instrumental changed it is true.
  - `directRequest(canonicalChristmas({seed:1}), 1)` has `lyrics:'[instrumental]'` and `options.cot:'off'`; with instrumental, `cot:'full'`.
- [ ] **Step 2: Run** `node --test tests/christmas.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Create the module. In `style.js`, add `Christmas: 'joyful, cozy'` to `SCENARIO_MOOD` (it allows validation; the branch does not use it). At the top of `buildStyle`, return the matching fixed string when `isChristmas(config)`.
- [ ] **Step 4: Run** `node --test tests/christmas.test.js && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): shared definition and fixed YuE2 recipe`.

### Task 2: Lux code index 9 and the "newer version" error

**Files:**
- Modify: `src/ui/assets/lvx-code.js:10` (SCENARIOS), `:49` (scenario decode)
- Test: `tests/share-code.test.js`

**Interfaces:**
- Produces: `SCENARIOS[9] === 'Christmas'`. `decodeCode` throws `Error('This code needs a newer LVX in Radio')` for an integer scenario index ≥ `SCENARIOS.length`; other malformed input keeps throwing `'Not a Lux code'`.

- [ ] **Step 1: Write the failing tests:**
  - Round trip `encodeShareCode`/`decodeShareCode` of `canonicalChristmas({seed:123456, instrumental:true})` and of the sung variant. The result `scenario` is `'Christmas'` and `instrumental` is preserved.
  - Decoding `LVX1~Pop100~50~100~20~1~10~~~1~` throws the newer-version message.
  - The first nine indices are unchanged; reuse the existing fixtures.
- [ ] **Step 2: Run** `node --test tests/share-code.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the append, then the bounds message.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): Lux code scenario 9`.

### Task 3: Library isolation and Christmas titles

**Files:**
- Modify: `src/radio/library.js:22` (`bucketFor`), `src/radio/station.js:219`, `:710` (titles)
- Test: `tests/station.test.js` (new `describe('christmas library')`)

**Interfaces:**
- Consumes: `isChristmas`, `CHRISTMAS_TITLES` (Task 1).
- Produces: `bucketFor(config)` returns `'xmas-' + <today's key>` when `isChristmas(config)`; every other config returns exactly today's key.

- [ ] **Step 1: Write the failing tests:**
  - `bucketFor(canonicalChristmas())` is `'xmas-jazz+pop-steady'`; with instrumental `'xmas-jazz+pop-steady-instrumental'`.
  - `bucketFor({mix:{Jazz:45,Pop:35,Classical:20}, energy:45})` (no scenario) is unchanged: `'jazz+pop-steady'`.
  - With a fake engine, an ordinary Jazz/Pop liked song in the library is never picked as a replay on a Christmas station, and a Christmas song is never picked on an ordinary Jazz/Pop station.
  - Review Focus 3: on a Christmas station, steer to instrumental while a sung job runs. The job finishes and is stored in the sung bucket; the next replay comes from the instrumental bucket only.
  - New Christmas songs (prepare and ordinary generation) take their titles from `CHRISTMAS_TITLES`.
- [ ] **Step 2: Run** `node --test --test-name-pattern="christmas library" tests/station.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Bucket prefix; a `#titleFor(config, n)` helper in `station.js` that picks from `CHRISTMAS_TITLES` or `TITLES`, used at both call sites.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): isolated library buckets and titles`.

### Task 4: Server-side lock and fixed station name

**Files:**
- Modify: `src/radio/station.js:115` (tune), `:208` (prepare), `:278` (renameStation), `:284` (steer); `src/radio/stations.js:66` (open)
- Test: `tests/station.test.js` (new `describe('christmas lock')`)

**Interfaces:**
- Consumes: `isChristmas`, `sameChristmasDna`, `canonicalChristmas`, `CHRISTMAS` (Task 1).
- Produces: `lockChristmas(config) -> config` in `src/radio/christmas-lock.js`. It returns `canonicalChristmas({seed, instrumental})` when `isChristmas(config) && sameChristmasDna(config)`, throws `TypeError('Christmas has a fixed sound')` when it is Christmas with different DNA, and returns ordinary configs unchanged. `tune`, `prepare` and `steer` call it before `validateConfig`.

- [ ] **Step 1: Write the failing tests:**
  - Review Focus 2: `prepare({...canonicalChristmas({seed:5}), mix:{Pop:100}})` rejects with "Christmas has a fixed sound".
  - `tune(canonicalChristmas({seed:5}))` stores the canonical config; `steer` keeps it canonical and honours instrumental.
  - A Christmas station opens with the name "Snow Globe" (or "Snow Globe Instrumental") and the reviewed quote, whatever `identity` says. `renameStation` on it keeps the name.
  - Tuning a saved Christmas `stationId` with a non-Christmas config rejects.
- [ ] **Step 2: Run** `node --test --test-name-pattern="christmas lock" tests/station.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `lockChristmas` and the four call sites, and the name/quote override in `stations.open` and `rename`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): server-side lock`.

### Task 5: Edition clock on the snapshot

**Files:**
- Create: `src/radio/season.js`
- Modify: `src/start.js:84-93` (construct, close), `src/server/app.js:79-90` (`streamEvents` also listens to season changes), `:228` (snapshot gains `season`)
- Test: `tests/season.test.js`, `tests/start-radio.test.js`

**Interfaces:**
- Produces: `class Season extends EventEmitter { constructor({ now = defaultNow, enabled = CHRISTMAS_EDITION, tickMs = 60_000 }); start(); close(); snapshot() -> { christmas: { active: boolean, endsAt: string /* christmasEnd().toISOString() */ } } }`. `defaultNow()` returns `new Date(process.env.LVX_NOW)` when `LVX_NOW` is set (for the cutoff check in Task 11), else `new Date()`. It emits `'change'` only when `active` flips. The interval is `unref`'d and stops once inactive. Exported constants: `CHRISTMAS_EDITION = true`, `christmasEnd() -> Date` (= `new Date(2026, 11, 26)`).
- SSE snapshot shape: `{ ...station.snapshot(), season: season.snapshot(), ... }`.

- [ ] **Step 1: Write the failing tests:**
  - Active at 2026-12-06 and at 2026-12-25 23:59:59 local. Inactive at 2026-12-26 00:00 and in December 2027.
  - `enabled:false` is inactive any day.
  - With a fake clock advanced across the cutoff and `tickMs` small, exactly one `'change'` fires and the timer stops.
  - Review Focus 1, server side: after the cutoff, `station.tune(canonicalChristmas({seed:1}))` on a saved Christmas station still works.
  - `start-radio`: `/api/events` first payload has `season.christmas.active`.
- [ ] **Step 2: Run** `node --test tests/season.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement**, then wire it into `startRadio` and `createApp({ ..., season })`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): edition clock`.

### Task 6: Recipe audition (owner gate)

**Files:**
- Create: `scripts/christmas-audition.mjs`

**Interfaces:**
- Consumes: `directRequest`, `canonicalChristmas`, the audio.cpp engine through `src/engine/audiocpp.js` (same setup as `npm start`, real weights).

- [ ] **Step 1: Write the script.** It generates seeds 11, 22 and 33 sung, and seed 11 instrumental (with the planned/muted path, as `#composeInstrumental` does). It writes WAVs to `.data/audition/xmas-<seed>-<mode>.wav` and prints duration and truncated per file. One job at a time.
- [ ] **Step 2: Run** `node scripts/christmas-audition.mjs` (about 10–20 minutes on the GPU). Expected: four WAVs, none truncated.
- [ ] **Step 3: Owner listens** (the lead plays them with the owner). If words in the recipe change, update `CHRISTMAS_STYLE_*` and the Task 1 test strings, re-run, and listen again. The owner also approves `CHRISTMAS_TITLES`.
- [ ] **Step 4: Commit** `chore(christmas): audition script and frozen recipe`. The recipe is frozen from here.

### Task 7: Santa and Mrs. Claus, family filter

**Files:**
- Create: `src/radio/dj/prompts/djs/santa.json`, `src/radio/dj/prompts/djs/mrs-claus.json`, `src/radio/dj/prompts/styles/christmas.json`, `src/radio/dj/family.js`
- Modify: `src/radio/dj/dj-style.js` (styleFor, DJ_IDS), `src/radio/dj/prompts/defaults.json`, `src/radio/dj/dj-duo.js:15` (coHostFor), `:57` (validateDuo), `src/radio/dj/dj-desk.js:15` (LINE_VERSION), `:534` (speak instruct), `:566-590` (story off, family check), `:450-500` (lineText fallback bank), `src/radio/dj/prompts/writer/fallback-templates.json` (a `christmas` bank), `src/radio/dj/prompts.js` (`familyRules` into the writer prompt), `src/radio/station.js:182` (setDj guard), `src/ui/assets/dj-flow.js:118` (picker filter)
- Test: `tests/dj-christmas.test.js`

**Interfaces:**
- `styleFor(config)` returns `'christmas'` when `isChristmas(config)`, before the genre rules. `defaults.json` gains `"christmas": "santa"`. `DJ_IDS` gains `'santa'` and `'mrs-claus'`.
- DJ JSON: `santa = { id:'santa', name:'Santa', speaker:'Ryan', gender:'man', language:'en', bestFor:['christmas'], onlyFor:['christmas'], partner:'mrs-claus', character:'A warm, jolly old storyteller with a gentle smile.', instruct:'Speak in warm, mellow American English with a relaxed lower register, a gentle smile and an unhurried storytelling rhythm. Friendly Santa radio host, clear and soft, close to the microphone. Natural speech, no shouting, no exaggerated laughter.' }`. `mrs-claus` is the same shape: `speaker:'Serena'`, `gender:'woman'`, `partner:'santa'`, a warm, kind, lightly witty instruct.
- `christmas.json` style: `family:true`, `names:['Santa','Mrs','Claus','North','Pole','Rudolph','Christmas','Snow','Globe']`, `familyRules`, the exact rules list from spec §7 "Writer instructions", plus `tone`, `themes`, `vocabulary`, `avoid` and `moodWords` (cozy, joyful, gentle, bright).
- `family.js`: `familySafe(text: string) -> boolean`, a deny list of the spec §7 topics plus a short profanity list, matched as whole words or phrases, case-insensitive.
- `coHostFor(djs, dj, styleId)`: a host's `partner` comes first when present. Hosts with `onlyFor` are never auto-picked for other styles.
- `validateDuo(turns, { ..., names = [] })`: `names` are added to the allowed capitalised words.
- `#speak` sends `instruct: dj.instruct ?? style.instruct`.
- `LINE_VERSION = 'dj-duo-v3'`.
- `stationDjChoices(djs, style)` hides `onlyFor` hosts unless `style` is listed. `station.setDj` rejects `santa`/`mrs-claus` on a non-Christmas station with `RangeError('This host is only on Christmas stations')`.

- [ ] **Step 1: Write the failing tests:**
  - A Christmas station with no choice gets dj `santa` and co-host `mrs-claus`. An explicit No DJ stays null.
  - The engine request for Santa's turn carries Santa's instruct; Mrs. Claus's turn carries hers. An ordinary Ryan station still carries `style.instruct`.
  - Review Focus 4: a fake writer returning a duo with "naughty list" is rejected twice, and the break comes from the `christmas` fallback bank. The same happens with Ryan + Serena picked on a Christmas station.
  - `validateDuo` accepts "Santa" and "North Pole" mid-sentence when `names` is passed.
  - No headline is spliced on a Christmas station even when a light story is available.
  - The cache key for Santa differs from Ryan's for the same song.
  - The picker hides Santa on a Pop station, and `setDj('santa')` there rejects.
- [ ] **Step 2: Run** `node --test tests/dj-christmas.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** in the files listed. The `christmas` fallback bank is 8 short reviewed templates using `{title}` and `{mood}`. The lead reviews the wording; the owner approves it at the DMG test.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (existing DJ tests unchanged).
- [ ] **Step 5: Rebuild the bundled previews** for the two new hosts with `node scripts/build-dj-previews.mjs` (real voice; it needs the News voice weights). Expected: preview clips for `santa` and `mrs-claus`.
- [ ] **Step 6: Commit** `feat(christmas): Santa and Mrs. Claus with family filter`.

### Task 8: Create logic for Christmas

**Files:**
- Modify: `src/ui/index.html`, the inline Component:
  - `:774` SCEN, append `CHRISTMAS` mapped to the SCEN shape
  - `:1107` applyScenario
  - `:1181` setEnergy and the DNA pointer handlers at `:1169`: lock
  - `:1233` toggleVocals: stays live
  - `:1236` accendi: skip the questions
  - `:1298` restoreSettings
  - `:1434` generationSnapshot
  - `:919` djStyleFor
  - a selectable-scenarios helper used by the dial, pointer, keyboard, footer and counter
- Modify: `src/ui/assets/radio-client.js` if the snapshot merge needs `season`
- Test: `tests/ui-state.test.js`

**Interfaces:**
- Consumes: `window.LvxChristmas = { CHRISTMAS, canonicalChristmas, isChristmas }`, exposed from the module script at `index.html:16`; `state.season` from the snapshot (Task 5).
- Produces (Component methods):
  - `isXmas() -> boolean` (current scen is Christmas)
  - `xmasFestive() -> boolean` (`isXmas() && state.season?.christmas?.active`)
  - `selectableScenarios() -> number[]`: indices of SCEN. Christmas is included while the edition is active, or when it is the current scen (loaded from a station or code).

- [ ] **Step 1: Write the failing tests** (`tests/ui-state.test.js` style):
  - `applyScenario(9)` sets mix 45/35/20, energy 45, dark 20, melody on, no flavors, no hint, `describe:false`, and keeps `instrumental` as it was.
  - DNA, energy, words and name edits are no-ops while Christmas is selected; toggleVocals still flips.
  - `generationSnapshot()` on Christmas equals `canonicalChristmas({seed, instrumental})`.
  - accendi on Christmas calls the preparation path without opening the questions.
  - Review Focus 1, UI side: `restoreSettings` of a Christmas config with `season.active:false` lands on index 9, not 0.
  - Review Focus 5: when `season` flips to inactive while the draft sits on Christmas and no drag is active, the draft returns to the previous scenario. During a drag it waits for pointer up.
  - Create starts with XMAS off, including when the first season snapshot arrives later. Explicit Christmas station and code state stays on; there is no first-visit flag.
  - `selectableScenarios()` has length 10 while active and 9 after the cutoff, unless the current scen is Christmas.
- [ ] **Step 2: Run** `node --test tests/ui-state.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Every place that uses `SCEN.length` for the wheel uses `selectableScenarios()`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(christmas): Create logic`.

### Task 9: Christmas visuals (hat, seal, snow)

**Files:**
- Create: `src/ui/assets/christmas-decor.js` (places the hat image and runs the snow canvas), `src/ui/assets/christmas.css`
- Use (already committed): `src/ui/assets/christmas/santa-hat.png`, the owner's hat, 512 px with alpha
- Modify: `src/ui/index.html` (markup hooks in the three Create columns, a `<link>` to the CSS, bindings in `renderVals`)

**Interfaces:**
- `mountSantaHat(svg: SVGElement, { x, y, width, rotate }) -> void`: one SVG `<image>` of `santa-hat.png` centred on (x, y), with a CSS drop shadow. In the mockup: `hat(svg, cx-66, cy-72, 96, -14)` in the 360-unit wheel: on the top-left edge of the centre disc, inside the label ring, clear of every scenario label (ODYSSEY, LOVE, XMAS), the needle and the centre text
- `startSnow(canvas: HTMLCanvasElement) -> { setPaused(paused: boolean), destroy() }`: 110 flakes plus 7 bokeh, capped at 30 fps. It follows the `dust-code.js` loop pattern from PR #14: one `#syncLoop` that runs `requestAnimationFrame` only while not destroyed, not paused and `!document.hidden`, and cancels it otherwise. The page pauses it when Create is not the visible screen, when the app reports the window hidden (`radio:window-visible`) or menu-only mode, and when Christmas is not selected. Under reduced motion it draws one still frame and stops.
- The hat is a static image and the seal is static CSS: no infinite CSS animations anywhere.
- Visibility rules: hat and snow only when `xmasFestive()`. The seal and the frozen columns whenever `isXmas()`. The quote footer reads "A FAMILY STATION · UNTIL 25 DECEMBER" while active, "A FAMILY STATION" after.

- [ ] **Step 1: Port** from `docs/superpowers/specs/2026-12-06-christmas-edition-mockup.html`: the hat placement (`hat(...)`), the seal markup and CSS (gunmetal plaque, silver bezel, garnet line, silver holly symbol), `.frozen` (opacity .34), and the snow loop. Keep the same colours and proportions. There is no tree (dropped by the owner). The approved look is the acceptance bar.
- [ ] **Step 2: Wire** the hooks so that every section keeps today's position. The seal sits over the frozen Sound DNA, as in the mockup.
- [ ] **Step 3: Verify in a browser** with `node scripts/fake-radio.mjs` (stub engine; no real generation for UI checks).
  - Screenshot Create with Christmas at 1280×980 and at 1120×720; compare with the mockup. Nothing is clipped and Tune in and the footer stay visible.
  - Check that the hat clears the labels, needle and hit area, and that keyboard focus skips frozen controls.
  - Turn on reduced motion: the snow is a still frame and no frames are requested.
  - Hide the window: no animation frames run (check with the Performance panel or a frame counter).
  - The console stays clean.
- [ ] **Step 4: Power test** in `tests/power-usage.test.js` style: `startSnow` requests no animation frame while `document.hidden`, while paused, after `destroy()`, and under reduced motion after its one frame; it resumes when visible and unpaused.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(christmas): hat, seal and snow`.

### Task 10: Santa and Mrs. Claus portraits (owner gate)

**Files:**
- Create: `src/ui/assets/dj/avatars/santa.png`, `src/ui/assets/dj/avatars/mrs-claus.png` (256×256, like the others)

- [ ] **Step 1: Draw** both portraits in the hat's style (black velvet, silver fur and holly, garnet accents, warm light), as SVG in a scratch file outside the repo; only the PNGs are committed (no generator script stays in the tree).
- [ ] **Step 2: Render** to 256×256 PNGs. Show them to the owner in the companion browser next to the existing avatars.
- [ ] **Step 3: Owner approves** (iterate if not).
- [ ] **Step 4: Commit** `feat(christmas): DJ portraits`.

### Task 11: v0.2.4 DMG for the owner's user test

**Files:**
- Modify: `package.json`, `package-lock.json` (version `0.2.4`), `.github/release-notes.md` (Christmas edition notes, English)

- [ ] **Step 1: Run** `npm test`. Expected: all pass.
- [ ] **Step 2: Run** `npm run dist`. Expected: `dist/LVX in Radio-0.2.4-arm64.dmg`.
- [ ] **Step 3: End-to-end on the packaged app** with `npm run fresh`, the real engine and real models:
  - Create starts with XMAS off and a subtle red glow; switching it on shows the snowflake and snow.
  - Tune in composes a Christmas song, and it plays.
  - With the DJ on, Santa and Mrs. Claus speak between songs.
  - Instrumental only works.
  - Sharing a code and opening it restores Christmas.
  - Relaunch with `LVX_NOW=2026-12-26T00:00:01` (Task 5): the decorations go and the saved Christmas station still plays.
  
  - Battery: with playback stopped and the window hidden in the menu bar, the renderer's CPU stays near zero as in v0.2.3 (`top -pid` or Activity Monitor, compare with the installed 0.2.3); Create on Christmas with snow stays light, and switching to On air stops the snow loop.

  Per the owner's rule, this check is not done until Santa actually speaks in the packaged app.
- [ ] **Step 4: Hand over** the DMG path and the test command to the owner. Do not push, tag or publish.
- [ ] **Step 5: Commit** `chore: prepare v0.2.4 Christmas edition` (local).

## Changes after the owner's audition (2026-12-06, evening)

See the spec's last section. Task 6 is closed (recipe approved: three recipes by `seed % 3`);
the audition script is deleted with the recipe change. Task 10 is closed: Santa's portrait is
the owner's PNG, committed; Mrs. Claus is removed everywhere (host JSON, preview clip,
manifest entry, ids, tests, fallback lines, names list).

## Task X: the XMAS switch (owner decision of 2026-12-06, night)

The spec section "Owner decisions on the XMAS switch" applies, and so does the mockup at f1c9239. This task supersedes the wheel-edge `mountSantaHat` placement in Task 9.

- Remove Christmas from the wheel: `selectableScenarios()` always excludes it, and the footer count reads 9.
- Add the XMAS key in the Scenario box, shown only while `season.christmas.active` is true. It toggles Christmas on and off and restores `previousScenario`. Keyboard (Enter or Space) works, and so does `aria-pressed`.
- Show the snowflake in the centre of the wheel while `isXmas()` is true, with no needle and no text. Delete `mountSantaHat`/`unmountSantaHat`, `santa-hat.png` and their tests and documentation references.
- Add the red accent set while `isXmas()` is true, as listed in the spec.
- Tests: the Christmas switch helpers and the decor module (snowflake builder). Keep `tests/power-usage.test.js` green; add no animation loop.
- Screenshots: the browser at 1280×980 and 1120×720, both XMAS on and XMAS off.
