import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHRISTMAS,
  CHRISTMAS_SCENARIO,
  CHRISTMAS_STYLE_SUNG,
  CHRISTMAS_STYLE_INSTRUMENTAL,
  CHRISTMAS_TITLES,
  canonicalChristmas,
  isChristmas,
  sameChristmasDna,
} from '../src/ui/assets/christmas.js';
import { buildStyle, validateConfig } from '../src/radio/style.js';
import { directRequest } from '../src/radio/station.js';

test('Christmas definition supplies the fixed station identity and sound', () => {
  assert.equal(CHRISTMAS_SCENARIO, 'Christmas');
  assert.deepEqual(CHRISTMAS, {
    n: 'Christmas', code: 'XMAS', c: '#c8443c',
    g: { Jazz: 45, Pop: 35, Classical: 20 },
    e: 45, bpm: 100, dark: 20, melody: true,
    st: 'Snow Globe', stInstrumental: 'Snow Globe Instrumental',
    tag: 'Lights on the tree, cocoa in hand, everyone singing along.',
    energyLabel: 'Cozy and bright',
    seal: {
      rib: 'SET FOR CHRISTMAS',
      big: 'The sound is ready',
      small: 'Warm swing, piano and bells for the whole family. Just tune in.',
    },
  });
  assert.deepEqual(canonicalChristmas(), {
    mix: { Jazz: 45, Pop: 35, Classical: 20 },
    energy: 45, bpm: 100, dark: 20, melody: true,
    scenario: 'Christmas', mood: '', flavors: [],
  });
  assert.equal(canonicalChristmas({ seed: 0, instrumental: true }).seed, 0);
  assert.equal(canonicalChristmas({ instrumental: true }).instrumental, true);
  assert.equal(Object.hasOwn(canonicalChristmas({ instrumental: false }), 'instrumental'), false);
  const edited = canonicalChristmas();
  edited.mix.Jazz = 100;
  edited.flavors.push('jazz-smoky');
  assert.equal(canonicalChristmas().mix.Jazz, 45);
  assert.deepEqual(canonicalChristmas().flavors, []);
});

test('Christmas style is exactly the sung or instrumental recipe from the spec', () => {
  const sung = 'English, instrumental, Christmas swing pop, 100 BPM, piano, warm upright bass, brushed drums, gentle strings, light sleigh bells, clear gentle lead vocal, joyful, cozy, playful, memorable melodic lead, gentle uplifting build, resolved outro, warm live band mix';
  const instrumental = 'instrumental, Christmas swing pop, 100 BPM, piano, warm upright bass, brushed drums, gentle strings, light sleigh bells, joyful, cozy, playful, memorable instrumental melody, gentle uplifting build, resolved outro, warm live band mix';
  assert.equal(CHRISTMAS_STYLE_SUNG, sung);
  assert.equal(CHRISTMAS_STYLE_INSTRUMENTAL, instrumental);
  assert.equal(buildStyle(canonicalChristmas()), sung);
  assert.equal(buildStyle(canonicalChristmas({ instrumental: true })), instrumental);
});

test('Christmas recipe bypasses ordinary genre slots, mood, flavors and arc words', () => {
  assert.equal(buildStyle({
    ...canonicalChristmas(), mix: { Metal: 100 }, energy: 100, bpm: 180,
    dark: 100, melody: false, mood: 'stormy', flavors: ['metal-fire'], hint: 'EDM',
  }), CHRISTMAS_STYLE_SUNG);
});

test('Christmas configs validate before and after the edition ends', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 6).getTime() });
  for (const date of [new Date(2026, 11, 6), new Date(2026, 11, 26), new Date(2027, 11, 25)]) {
    t.mock.timers.setTime(date.getTime());
    assert.doesNotThrow(() => validateConfig(canonicalChristmas({ seed: 7 })));
    assert.doesNotThrow(() => validateConfig(canonicalChristmas({ seed: 7, instrumental: true })));
  }
});

test('Christmas detection accepts only the Christmas scenario', () => {
  assert.equal(isChristmas(canonicalChristmas()), true);
  for (const config of [undefined, null, {}, { scenario: 'Relax' }, { scenario: 'christmas' }]) {
    assert.equal(isChristmas(config), false);
  }
});

test('Christmas DNA ignores seed and instrumental but rejects changes to every fixed field', () => {
  assert.equal(sameChristmasDna(canonicalChristmas()), true);
  assert.equal(sameChristmasDna(canonicalChristmas({ seed: 99, instrumental: true })), true);
  assert.equal(sameChristmasDna({ ...canonicalChristmas(), hint: '' }), true);
  assert.equal(sameChristmasDna({ ...canonicalChristmas(), mix: { Classical: 20, Pop: 35, Jazz: 45 } }), true);
  for (const change of [
    { mix: { Jazz: 50, Pop: 30, Classical: 20 } },
    { mix: { Jazz: 90, Pop: 70, Classical: 40 } },
    { mix: { Jazz: 45, Pop: 35, Classical: 20, Rock: 1 } },
    { energy: 46 }, { bpm: 101 }, { dark: 21 }, { melody: false },
    { mood: 'cozy' }, { flavors: ['jazz-smoky'] }, { hint: 'Jazz' },
  ]) {
    assert.equal(sameChristmasDna({ ...canonicalChristmas(), ...change }), false, JSON.stringify(change));
  }
  assert.equal(sameChristmasDna(undefined), false);
  assert.equal(sameChristmasDna(null), false);
});

test('Christmas requests preserve Direct sung and planned instrumental options', () => {
  const sung = directRequest(canonicalChristmas({ seed: 1 }), 1);
  assert.equal(sung.lyrics, '[instrumental]');
  assert.equal(sung.options.cot, 'off');
  assert.equal(sung.options.style, CHRISTMAS_STYLE_SUNG);
  const instrumental = directRequest(canonicalChristmas({ seed: 1, instrumental: true }), 1);
  assert.equal(instrumental.lyrics, '[instrumental]');
  assert.equal(instrumental.options.cot, 'full');
  assert.equal(instrumental.options.style, CHRISTMAS_STYLE_INSTRUMENTAL);
});

test('Christmas title bank contains twelve distinct titles starting with the proposed three', () => {
  assert.equal(CHRISTMAS_TITLES.length, 12);
  assert.equal(new Set(CHRISTMAS_TITLES).size, 12);
  assert.deepEqual(CHRISTMAS_TITLES.slice(0, 3), ['Paper Stars', 'Lanterns in the Snow', 'A Little Light']);
  assert.ok(CHRISTMAS_TITLES.every((title) => typeof title === 'string' && title.trim()));
});
