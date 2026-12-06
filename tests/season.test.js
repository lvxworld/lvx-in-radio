import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { EngineAbortedError } from '../src/engine/audiocpp.js';
import { Library } from '../src/radio/library.js';
import { RadioStation } from '../src/radio/station.js';
import { StationStore } from '../src/radio/stations.js';
import { CHRISTMAS_EDITION, christmasEnd, Season } from '../src/radio/season.js';
import { canonicalChristmas } from '../src/ui/assets/christmas.js';

const fixedNow = (date) => () => date;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Engine double whose generation never finishes; the season tests only start it. */
class PendingEngine {
  requests = [];
  run(request) {
    this.requests.push(request);
    return new Promise((resolve, reject) => { this.reject = reject; });
  }
  async abort() {
    this.reject?.(new EngineAbortedError());
  }
  async stop() {}
}

test('the edition is active through 25 December and inactive from local midnight 26 December', () => {
  assert.equal(new Season().snapshot().christmas.active, CHRISTMAS_EDITION, 'today follows the build switch');
  assert.equal(CHRISTMAS_EDITION, true);

  const active = [
    new Date(2026, 11, 6, 20, 5),
    new Date(2026, 11, 25, 0, 0),
    new Date(2026, 11, 25, 23, 59, 59, 999),
  ];
  for (const date of active) {
    assert.equal(new Season({ now: fixedNow(date) }).snapshot().christmas.active, true, date.toISOString());
  }

  const inactive = [
    new Date(2026, 11, 26, 0, 0, 0, 0),
    new Date(2026, 11, 26, 12, 0),
    new Date(2027, 11, 25, 23, 59),
    new Date(2027, 11, 6),
  ];
  for (const date of inactive) {
    assert.equal(new Season({ now: fixedNow(date) }).snapshot().christmas.active, false, date.toISOString());
  }
});

test('the snapshot carries the pinned end of the edition', () => {
  assert.equal(christmasEnd().getTime(), new Date(2026, 11, 26).getTime());
  const snapshot = new Season({ now: fixedNow(new Date(2026, 11, 6)) }).snapshot();
  assert.deepEqual(snapshot, { christmas: { active: true, endsAt: christmasEnd().toISOString() } });
  // A plain object, not a live view: the snapshot stays the caller's.
  snapshot.christmas.active = false;
  assert.equal(new Season({ now: fixedNow(new Date(2026, 11, 6)) }).snapshot().christmas.active, true);
});

test('a build with the edition switched off is inactive on any day', () => {
  for (const date of [new Date(2026, 11, 6), new Date(2026, 11, 24), new Date(2027, 0, 1)]) {
    assert.equal(new Season({ now: fixedNow(date), enabled: false }).snapshot().christmas.active, false);
  }
});

test('crossing the cutoff mid-run flips the snapshot once and stops the clock', async () => {
  let current = new Date(2026, 11, 25, 23, 59, 55);
  const season = new Season({ now: () => current, tickMs: 10 });
  season.start();
  let changes = 0;
  season.on('change', () => { changes += 1; });

  await delay(40);
  assert.equal(season.snapshot().christmas.active, true);
  assert.equal(changes, 0, 'a tick that finds no change is quiet');

  const changed = once(season, 'change');
  current = new Date(2026, 11, 26, 0, 0, 1);
  await changed;
  assert.equal(season.snapshot().christmas.active, false);

  // The timer is gone with the edition: turning the clock back changes nothing.
  current = new Date(2026, 11, 25, 23, 0);
  await delay(80);
  assert.equal(changes, 1);
  assert.equal(season.snapshot().christmas.active, false);
  season.close();
});

test('an inactive edition starts no timer and close is idempotent', async () => {
  const season = new Season({ now: fixedNow(new Date(2026, 11, 26, 0, 0, 1)), tickMs: 10 });
  assert.equal(season.start(), season);
  await delay(40);
  assert.equal(season.snapshot().christmas.active, false);
  season.close();
  season.close();
});

let root;
let engine;
let station;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'lvx-season-'));
  engine = new PendingEngine();
  const library = new Library(root);
  await library.load();
  station = new RadioStation({ engine, library, stations: new StationStore(join(root, 'stations.json')) });
});

afterEach(async () => {
  await station.close();
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

test('a saved Christmas station still tunes after the cutoff', async () => {
  await station.tune(canonicalChristmas({ seed: 5 }));
  const saved = station.snapshot().station;
  assert.equal(station.snapshot().station.name, 'Snow Globe');

  // The station never asks the season: reopened in December 2027 the saved sound works.
  const after = new Season({ now: fixedNow(new Date(2027, 11, 6)) });
  assert.equal(after.snapshot().christmas.active, false);

  await station.tune(canonicalChristmas({ seed: 1 }), { fromLibrary: true, stationId: saved.id });
  assert.equal(station.snapshot().station.id, saved.id);
  assert.deepEqual(station.snapshot().station.config, canonicalChristmas({ seed: 1 }));
  assert.equal(station.snapshot().station.name, 'Snow Globe');
});
