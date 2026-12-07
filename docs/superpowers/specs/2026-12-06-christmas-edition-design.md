# LVX in Radio: Christmas edition (design)

Date: 2026-12-06. Status: draft for owner review. Local only, no push.
Branch: `feature/christmas-edition`. Approved look: `2026-12-06-christmas-edition-mockup.html`
(open it in a browser; it is the Create screen with Christmas selected).
Brainstorm partner: Codex (`xmas`), whose code map is folded in below.

## Why

A seasonal gift to listeners: the release after this one turns on a Christmas edition by
itself and keeps it until Christmas Day. It must feel as crafted as the rest of the radio,
and because it is Christmas, it is a **family station**: everything the app writes or says
on it is fit for children.

## Goals

- A new scenario **Christmas**, appended after the nine existing ones, with a fixed sound
  ("sound DNA") chosen by us: the listener only presses Tune in.
- A fixed YuE2 style recipe that makes warm, family Christmas songs with today's generation.
- A Create screen that wears the season: Santa hat on the scenario wheel, a sealed Sound DNA,
  soft snow in the window.
- Santa Claus as DJ, with Mrs. Claus as his co-host, written by the DJ writer like today.
- The edition ends on its own at local midnight between 25 and 26 December 2026. Later
  versions start with it off, but still understand Christmas stations and Lux codes.

## Non-goals

- No written lyrics, no lyric writer, no new generation route. Songs are made exactly like
  today; the Christmas character comes from the style recipe only.
- No new instruments, genres or controls in the UI. The listener does not edit the
  Christmas sound.
- No change to On air layout, the mini player, the menu-bar icon or the app icon.
- No automatic station switch, no automatic generation, no forced DJ: the edition offers
  the scenario, it never changes what is playing.
- No Christmas News: Santa never reads headlines.

## Anti-goals (a failure even if it works)

- Christmas songs mixed with ordinary songs in replays (or the other way round).
- A Christmas station that silently turns into "Have fun" after 26 December.
- Text on the Christmas station, written by the app or the DJ, that a parent would not want
  a child to hear.
- A gaudy look: cartoon flatness, "AI slop" art, cheap gold.
- The festive animation costing battery while the window is hidden (PR #14 just cut idle
  power; keep that).

## Decisions taken with the owner

1. **Locked sound DNA.** Only Tune in. "Non aggiungiamo strumenti che ora non ci sono."
2. **Family station.** All text is reviewed or guarded for children.
3. **Words are improvised by YuE2, as today** (Direct, `cot=off`, lyrics `[instrumental]`,
   the singer improvises sung words). The **Instrumental only** choice stays available on
   Christmas; it is not part of the locked DNA.
4. **After 26 December (option a).** Existing Christmas stations remain the listener's:
   they keep playing and generating with the same recipe and family rules. The Christmas
   scenario and its decorations leave Create. Later versions start with the edition off but
   keep understanding Christmas stations and codes.
5. **Santa's lines are written by the DJ writer (option a)**, Qwen3.5-4B as today, with a
   Santa style and family instructions. Mrs. Claus is the second voice of the duo.
6. **Graphics 1B + 2B**, every section where it is today:
   - 1B: the scenario wheel wears a Santa hat at its top left: the owner's black and silver
     image (2026-12-06), replacing the earlier red vector hat.
   - 2B: Sound DNA and Energy stay in place, frozen and dimmed, under a red "Set for
     Christmas" seal.
   - Delicate snow in the window background while Christmas is selected.
   - No Christmas tree: the owner dropped it (2026-12-06) as not fitting the radio's style.

## Approaches considered

**Sound.** (1) A locked scenario with its own complete style recipe (**chosen**). (2) An
ordinary editable scenario that appends "Christmas" to today's six-slot palette: rejected
because the palette adds synths and guitars that fight the arrangement, and because the
owner wants the DNA fixed. (3) A bundled LVX Christmas station with pre-made MP3s: rejected,
since the point is songs generated on the listener's Mac and shareable as a Lux code.

**Words.** Human-reviewed or LLM-written lyrics in `cot=full` were considered and
dropped by the owner: songs sing improvised words as today.

**Edition clock.** Client-only date check (simple, but the mini player, a hidden window
and the server would disagree) versus **a server-owned seasonal state on the SSE snapshot
(chosen)**.

**Santa's lines.** A bank of human-reviewed scripts (Codex's recommendation: no runtime
text) versus **the DJ writer with a Santa style (chosen by the owner)**. The guardrails below
cover the risk the reviewed bank would have removed.

## Design

### 1. The Christmas scenario (shared definition)

One canonical definition, imported by both the server and the client (a small module, for
example `src/radio/christmas.js`, exposed to the UI the same way other shared assets are):

| Field | Value |
|---|---|
| name / code | `Christmas` / `XMAS` |
| QR scenario index | **9**, appended after Get lost; never reorder the first nine |
| colour | warm red, about `#c8443c` (the wheel arc in the mockup) |
| internal mix | Jazz 45 · Pop 35 · Classical 20 (shown frozen, never sent as slots) |
| energy | 45, shown as "100 BPM · 45%", label "Cozy and bright" |
| darkness / flavors / hint / words | fixed: dark 20, no flavors, no hint, no words |
| station name / quote | "Snow Globe" / "Lights on the tree, cocoa in hand, everyone singing along." |
| allowed listener choices | seed (from a code), Instrumental only on/off |

- `SCENARIO_MOOD` in `src/radio/style.js:60` gains Christmas. Validation (`:200`) accepts it
  **regardless of date**.
- `SCEN` in `src/ui/index.html:774` gains the entry at index 9. Pointer snapping, labels,
  keyboard, footer and counter already derive their count from `SCEN.length`; check ten
  labels fit the 320 px dial.
- `applyScenario` (`:1107`) must set *every* fixed field for Christmas (today it only sets mix,
  energy, prompt and custom, so flavors, hint, darkness, melody and tempo could leak in).
  Leaving Christmas restores ordinary editing.
- `restoreSettings` (`:1298`) maps an unknown scenario to index 0. It must recognise
  Christmas even when the edition is over, so a saved Christmas station never becomes
  Have fun.
- `lvx-code.js:10` appends Christmas at index 9. An index the app does not know shows "This
  code needs a newer LVX in Radio", not "Not a Lux code".

### 2. The fixed YuE2 recipe

A dedicated Christmas branch in `buildStyle` returns a complete prompt; it does not go
through genre slots, mood, tuning flavors or arc words. Starting lines (Codex's proposal),
to be **auditioned by ear before freezing**:

- **Sung:** `English, instrumental, Christmas swing pop, 100 BPM, piano, warm upright bass,
  brushed drums, gentle strings, light sleigh bells, clear gentle lead vocal, joyful, cozy,
  playful, memorable melodic lead, gentle uplifting build, resolved outro, warm live band mix`
- **Instrumental only:** `instrumental, Christmas swing pop, 100 BPM, piano, warm upright
  bass, brushed drums, gentle strings, light sleigh bells, joyful, cozy, playful, memorable
  instrumental melody, gentle uplifting build, resolved outro, warm live band mix`

Request mechanics stay as they are today (`station.js:39`, `:884`): sung uses `cot=off` with
`[instrumental]` lyrics; Instrumental only uses the existing planned-score path with the
vocal line rested (`instrumental.js`). Same guidance, Q8_0/F16, token limits and time
estimates. Notes:

- "Christmas" is free text, not a special token; the arrangement words carry most of the
  sound. If "sleigh bells" does not register, try "light bells"; celesta is a possible
  swap, not an extra layer.
- Positive family cues (joyful, cozy, playful, clear gentle lead) instead of negative tags.
  No artist names, song titles or quotations.
- The recipe is frozen once released: a Lux code carries scenario + seed, not the prompt, so
  changing the text later would break reproducibility. A later change needs an explicit
  version decision.
- The improvised sung words are not controllable. The family promise covers what the app
  writes and says; the recipe asks for a gentle, joyful song.

**Audition step (before the DMG):** generate the sung and instrumental lines on two or three
seeds with the real engine, listen with the owner, adjust words, then freeze.

### 3. Library isolation

- Christmas songs go to their own bucket namespace (for example `xmas-<genres>-<band>`, plus
  the existing instrumental suffix), so sung and instrumental Christmas songs stay apart
  from each other and from everything else (`library.js:22`).
- Replay selection (`library.js:87`) must never cross the Christmas boundary, in either
  direction, including the "own station songs" shortcut at `:91` and liked songs.
- Existing buckets and files are untouched; no migration. The end of the edition never
  deletes, moves or dislikes Christmas audio; ordinary library limits apply as for any
  other bucket.
- The sung and Instrumental only variants are two stations, as for every scenario today.
  The instrumental one is named "Snow Globe Instrumental" (my call).
- Song titles on Christmas come from a reviewed Christmas title list (for example "Paper
  Stars", "Lanterns in the Snow", "A Little Light"), used by both preparation and ordinary
  generation (`station.js:24`, `:219`, `:710`). If the DJ-written titles work on
  `chore/prune-news-dj-feed-songs` lands first, Christmas keeps the reviewed list.

### 4. Server-side lock

The UI lock is not enough. `tune`, `prepare` and `steer` (`station.js:115`, `:208`, `:284`;
`app.js:173`, `:177`, `:203`) normalise a Christmas config to the canonical one, keeping only
seed and the instrumental flag. A request that claims Christmas but sends different DNA is
rejected (a modified QR must not claim the shared seed's sound). Station renames on a
Christmas station keep the reviewed name (`station.js:278`, `app.js:198`). Family behaviour
is derived from the scenario, never from a client-supplied flag.

### 5. Edition clock

- A small seasonal module owns `editionActive`: true from the edition's first launch until
  **local** midnight starting 26 December 2026. The end date is pinned, so any build
  shipped before it (a hotfix too) honours the same window; the first build made after
  26 December turns the build switch off. Month and day alone are not used (that would
  bring it back every year).
- Computed on the server, rechecked at start, on a light periodic tick and after wake, and
  sent on the SSE snapshot, so the main window, the mini player and a hidden window agree.
  Local system clock; tampering is accepted (it is cosmetic). No network time.
- While active, the XMAS switch is available in Create and starts **off**. A faint red
  glow on the off key breathes through opacity only (static with reduced motion).
  The listener switches it on explicitly; loading a Christmas station or Lux code
  preserves its on state. Opening Create never retunes a playing station, overwrites
  the last station, turns the DJ on, or downloads or generates at launch.
- At cutoff: Christmas and its decorations leave Create (a draft sitting on Christmas falls
  back to the previous scenario, not mid-drag). Songs and jobs already running finish
  normally. Saved Christmas stations, their songs and codes keep working (decision 4).
- **A Christmas Lux code opened after the cutoff still opens and plays** (owner's choice):
  it creates the Christmas station with the same sound. Create shows it locked with the
  "Set for Christmas" seal only; no hat or snow, and Christmas is not reachable by
  turning the wheel.

### 6. Create screen (approved mockup)

All sections stay where they are today; only their content changes while Christmas is
selected.

- **Scenario wheel (col 1):** red arc, centre "10/10 · XMAS / Christmas / Jazz · Pop ·
  Classical · 45%", XMAS label on the ring. The owner's Santa hat image (black velvet, grey fur
  brim, cream pompom, silver holly with garnet berries; `src/ui/assets/christmas/santa-hat.png`,
  512 px, soft drop shadow) sits on the top-left of the wheel only while Christmas is selected,
  clear of labels, needle and hit area. The scenario stays turnable so the listener can
  leave it.
- **Below the wheel:** With vocals / Instrumental only toggle stays live. "Describe it in
  words" shows locked: "Christmas has its own words". The quote card reads "Lights on the
  tree, cocoa in hand, everyone singing along." with "A FAMILY STATION · UNTIL 25 DECEMBER"
  (after the cutoff, a saved Christmas station shows only "A FAMILY STATION").
- **Sound DNA (col 2):** the dial and bars stay in place, dimmed (about 34% opacity) and
  not interactive. Over them, the seal: "SET FOR CHRISTMAS / The sound is ready / Warm swing, piano and
  bells for the whole family. Just tune in.", slightly rotated, styled after the owner's reference
  plaque (2026-12-06): brushed gunmetal plate, silver bezel, a thin garnet inner line, ivory text
  in today's weights (lighter than the reference), and a three-leaf silver holly with garnet
  berries on its top-right corner.
- **Energy and Tune in (col 3):** the energy dial is frozen at "100 BPM · 45%", "Cozy and
  bright". "Your station / Snow Globe", Tune in active.
- **Tune in skips the three tuning questions** (`index.html:1236`) and goes straight to the
  existing preparation path (`finishAsk`, `:1245`); guard stale tuning-game callbacks.
- **Snow:** a light canvas behind the window content while Christmas is selected in Create
  (about 110 small flakes and a few soft bokeh). Stops when Christmas is not selected,
  when the window is hidden or minimised, and fully under reduced motion.
- Disabled controls stay visible and say why (house rule). Keyboard focus never lands on
  a frozen control.

### 7. Santa DJ

- New DJ ids `santa` (man, speaker **Ryan**) and `mrs-claus` (woman, speaker **Serena**,
  or Vivian if she sounds warmer in the audition), declared in `prompts/djs/`. A `christmas`
  style in `prompts/styles/` with family `tone`, `themes` (snow, lights, cocoa, carols,
  family, kindness), `vocabulary` and an `avoid` list.
- **Host-specific voice instruction.** Today one `style.instruct` goes to every turn
  (`dj-desk.js:601`). Add a per-host instruct so Santa gets "warm, mellow, lower register,
  gentle smile, unhurried storyteller, no shouting, no exaggerated laughter" and Mrs. Claus
  gets her own warm one. Ordinary styles keep today's behaviour.
- **Default selection.** On a Christmas station, when the DJ is already on and the listener
  never picked a host or No DJ, the duo is Santa + Mrs. Claus. An explicit choice always
  wins. The edition never turns the DJ on.
- **Writer instructions (family).** The writer gets a Christmas brief: gentle, inclusive
  greetings; no promises of gifts, no "naughty list", no claims of watching the listener, no
  questions about name, age or address, no purchases or brands, nothing scary or adult, no
  instructions to go somewhere or do something, sparing "ho ho ho".
- **Guardrails on the output.** On top of today's `dj-duo.js` checks, a Christmas validator
  rejects lines that hit a deny list (the topics above plus a small profanity list). It also
  allows the seasonal proper names that today's capitalised-name rule would reject (Santa,
  Mrs. Claus, North Pole, Rudolph, Christmas). On rejection: one retry, then a reviewed
  Christmas fallback line from a small bank, or silence. Never generic text.
- **No headlines.** News insertion (`dj-desk.js:460`, `:485`, `:593`) is off on Christmas
  stations.
- **Cache.** Bump `LINE_VERSION` and include the persona and instruct in the key
  (`dj-desk.js:568`), so ordinary Ryan audio never plays as Santa.
- Portraits: Santa and Mrs. Claus are drawn in vector in the hat's style (black velvet,
  silver fur and holly, garnet accents, warm light) and shown to the owner in a mockup before they go into the app (owner's
  choice).
- UI: style inference at
  `index.html:919` consumes the server's style; previews (`dj-preview.js`) speak as Santa.
- After the cutoff Santa and Mrs. Claus remain the default hosts of saved Christmas
  stations, under the same rules (they are the station's character, not decoration).
- **Picker (my call).** Santa and Mrs. Claus appear only on Christmas stations, and only
  as a pair (Santa with Mrs. Claus). The ordinary hosts can still be picked on a Christmas
  station; whoever speaks there gets the Christmas style, the family brief, the validator
  and no headlines, because the family rule belongs to the station, not to the host.

### 8. What does not change

On air layout, the FM dial and its markers, the aura, the mini player, the menu-bar icon,
News, LVX stations, model setup and packaging.

## Testing

- `node:test` with the fake engine:
  - Scenario 9 appended. QR round trip with both instrumental values and the first seed.
    An unknown future index gives the "newer version" error.
  - DNA fixed across tune, prepare, steer, import and resume. Conflicting DNA rejected.
  - Christmas sung requests stay `cot=off` with `[instrumental]`; instrumental requests stay
    planned and muted. The recipe text is exact.
  - Replay isolation both ways, including liked songs and the own-station shortcut.
    Ordinary bucket keys unchanged.
  - Edition clock with an injected time: before, at and after cutoff, midnight while
    open, wake, timezone change, a later build with the edition off. Saved Christmas
    stations still tune after the cutoff.
  - DJ: Santa default only without an explicit choice. Per-host instruct reaches the
    engine. No headline on Christmas. Validator rejects deny-list lines and accepts the
    seasonal names. Cache key differs from ordinary Ryan.
- Browser: Create at normal size and at 1120×720 (no clipping, footer and Tune in visible).
  Hat clear of labels. Keyboard and focus. Reduced motion stops snow and twinkle. The
  console stays clean (an exception in `renderVals()` blanks the window).
- Listening: the recipe audition (section 2) and a Santa + Mrs. Claus break by ear.
- Packaged app: DMG on a fresh profile (`npm run fresh`) until a Christmas song plays and
  Santa speaks. Local DMG only; no push, tag or release until the owner says so.

## Left to the builder

- Exact module names and how the shared Christmas definition reaches the UI.
- The precise bucket prefix and the seasonal tick interval.
- Porting the mockup's hat, seal and snow into assets while matching the approved look.
- Wording of the reviewed fallback lines (owner reviews them).

## Answers from the builder check

- Create starts with XMAS off; switching it on or loading a Christmas station or code selects Christmas.
- A Christmas code after 26 December opens and plays, locked, seal only.
- Portraits drawn in vector, reviewed in a mockup first.
- Code is written by Codex and reviewed by the lead (DeepSeek may join later).

## Calls I made (owner, please check)

1. The edition starts the moment the new version is installed (no start date) and ends at
   local midnight between 25 and 26 December 2026.
2. The station name is fixed to "Snow Globe" (no custom name on Christmas).
3. Mrs. Claus uses the Serena voice unless Vivian sounds warmer in the audition.
4. On air gets no Christmas decoration in this version; the season lives in Create and in
   Santa's voice.
5. After 26 December Santa and Mrs. Claus stay as hosts of saved Christmas stations.
6. Version: this ships as the release after v0.2.3 (v0.2.4); the branch is rebased onto
   the v0.2.3 release commit before work starts.
7. Santa and Mrs. Claus appear only on Christmas stations, as a pair; ordinary hosts on a
   Christmas station follow the family rules.
8. The instrumental variant is named "Snow Globe Instrumental".

## Owner decisions after the audition (2026-12-06, evening)

These replace the earlier text where they differ.

- **Recipe.** The jazz-swing recipe is rejected. Christmas uses three recipes from the second
  audition, all approved ("each has its own Christmas character"), chosen per song by
  `seed % 3` so a Lux code stays reproducible:
  - A, 60s wall-of-sound Christmas pop, 140 BPM (sleigh bells, glockenspiel, tubular chimes,
    gospel piano, handclaps, big reverb drums, layered backing vocals, soulful female lead);
  - B, British 80s synth-pop Christmas song with a new-wave character, 108 BPM (warm analog
    pads, synth bells, drum machine, synth bass, sleigh bells, warm British male lead and
    explicit English lyrics; refined after the owner's second audition on 7 December);
  - C, classic Christmas pop with a retro Motown groove, 120 BPM (sleigh bells, glockenspiel,
    tubular chimes, gospel piano, handclaps, punchy drums, bass, choir backing vocals,
    warm soulful lead, explicit English lyrics, a big singalong chorus and big reverb).
  - 2026-12-07: recipe C made more Christmassy after the audition.
  Instrumental only uses the same three without the vocal words. The exact strings live in
  `src/ui/assets/christmas.js`. Displayed DNA: Pop 60, R&B 25, Jazz 15; energy 65; the BPM
  shown is 120 (the middle recipe); energy label "Festive and bright".
- **Seal copy.** "SET FOR CHRISTMAS / The sound is ready / Classic Christmas pop, bells and
  big choruses for the whole family. Just tune in."
- **DJ.** One new host only: Santa. Mrs. Claus is dropped. When the listener picks a duo,
  Santa's co-host is one of the existing hosts; nothing else is added. The family filter
  applies to every host on a Christmas station.
- **Portrait.** Santa's portrait is the owner's artwork (red hat, amber VU-meter visor,
  headphones), `src/ui/assets/dj/avatars/santa.png`, 256 px. No vector portraits.

## Owner decisions on the XMAS switch (2026-12-06, night)

These replace the earlier wheel-edge hat and Christmas as a tenth scenario on the wheel.

- **Christmas leaves the scenario wheel.** The wheel shows the nine scenarios only, in every season. QR scenario index 9 stays Christmas, so codes stay readable.
- **XMAS switch.** It sits at the top right of the Scenario box, inside the box, and is shown only while the season is active. It is the VOCALS power key in red: same size, shadow, press effect (`scale(.88)`) and `.25s` transition, with "XMAS" in white bold JetBrains Mono instead of the power icon. ON uses a red radial gradient whose highlight sits at the top edge, so the word stays readable. OFF is the same dark key as VOCALS off, with grey text. The caption under it reads only "XMAS", red when on and grey when off. It is a toggle button with `aria-pressed`.
- **Switching on** sets the Christmas sound and remembers the scenario that was selected. **Switching off** restores that scenario.
- **The wheel's centre while XMAS is on** shows only a snowflake drawn in fine strokes: six ivory arms with two pairs of branches each, a small red hexagon at the centre and a red light point at each tip. It shows no text, no needle and no hat. The Santa hat image is no longer used anywhere.
- **Red accents while XMAS is on.** In Create, every amber text and label turns red (`#e0574b`): the Create tab, "LVX" in the title, section headers, the VOCALS caption, the energy caption and TUNE IN. The Vocals, Describe and Tune in keys turn red as well. With XMAS off, everything is amber as before.
- Snow, the seal, the frozen DNA and Energy, and the battery rules are unchanged.
