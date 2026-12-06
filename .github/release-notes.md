LVX in Radio v0.2.3 includes the background resource optimizations introduced in v0.2.2, with the app version and DMG filename now aligned with the release.

- **Less background rendering.** Animations and visual effects pause when their windows are hidden and resume when reopened. With only the mini player visible, the main window stays paused.
- **Fewer unnecessary checks.** Setup, GPU, DJ and model checks run when needed, reducing background CPU activity and disk access.
- **Less idle audio processing.** Static noise is generated only when used, DJ voice effects are connected only while a voice or preview is active, and audio processing suspends when playback is paused and idle.

### Contributors

- @ivanfioravanti (Ivan Fioravanti) — [#14](https://github.com/lvxworld/lvx-in-radio/pull/14).

**Full changelog:** https://github.com/lvxworld/lvx-in-radio/compare/v0.2.1...v0.2.3

### Installation

1. Download the DMG and drag **LVX in Radio** into Applications.
2. Open it. macOS blocks it the first time because the app is not notarized: go to **System Settings → Privacy & Security → Open Anyway**, then confirm.
3. The LVX stations play at once. To make your own, accept the model terms and download the model (about 4.5 GB), or point to a folder that already holds it.
4. Optional: turn on **LVX News** from the NEWS chip (it asks you to install the voice once), the **DJ** in Settings → DJs, and **LVX Live** to hear new songs and stations as they are published. The app asks about Live on first launch, and you can change any of them in Settings.

Requires a Mac with Apple Silicon. Generating needs plenty of memory.
