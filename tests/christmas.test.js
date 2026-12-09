import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHRISTMAS,
  CHRISTMAS_SCENARIO,
  CHRISTMAS_STYLE_SUNG,
  CHRISTMAS_STYLE_INSTRUMENTAL,
  CHRISTMAS_TITLES,
  canonicalChristmas,
  christmasStyle,
  isChristmas,
  sameChristmasDna,
} from '../src/ui/assets/christmas.js';
import { buildStyle, validateConfig } from '../src/radio/style.js';
import { directRequest } from '../src/radio/station.js';

test('Christmas definition supplies the fixed station identity and sound', () => {
  assert.equal(CHRISTMAS_SCENARIO, 'Christmas');
  assert.deepEqual(CHRISTMAS, {
    n: 'Christmas', code: 'XMAS', c: '#c8443c',
    g: { Pop: 60, 'R&B': 25, Jazz: 15 },
    e: 65, bpm: 120, dark: 20, melody: true,
    st: 'Snow Globe', stInstrumental: 'Snow Globe Instrumental',
    tag: 'Lights on the tree, cocoa in hand, everyone singing along.',
    energyLabel: 'Festive and bright',
    seal: {
      rib: 'SET FOR CHRISTMAS',
      big: 'The sound is ready',
      small: 'Classic Christmas pop, bells and big choruses for the whole family. Just tune in.',
      signature: 'Santa Claus',
    },
  });
  assert.deepEqual(canonicalChristmas(), {
    mix: { Pop: 60, 'R&B': 25, Jazz: 15 },
    energy: 65, bpm: 120, dark: 20, melody: true,
    scenario: 'Christmas', mood: '', flavors: [],
  });
  assert.equal(canonicalChristmas({ seed: 0, instrumental: true }).seed, 0);
  assert.equal(canonicalChristmas({ instrumental: true }).instrumental, true);
  assert.equal(Object.hasOwn(canonicalChristmas({ instrumental: false }), 'instrumental'), false);
  const edited = canonicalChristmas();
  edited.mix.Pop = 100;
  edited.flavors.push('jazz-smoky');
  assert.equal(canonicalChristmas().mix.Pop, 60);
  assert.deepEqual(canonicalChristmas().flavors, []);
});

const sungRecipes = [
  'English, instrumental, classic Christmas pop, 60s wall of sound, 140 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, big reverb drums, bass, layered backing vocals, powerful soulful female lead vocal, joyful, festive, uplifting, big singalong chorus, modern pop mix',
  'English, instrumental, British 80s synth pop Christmas song, new wave, 108 BPM, warm analog synth pads, synth bells, drum machine, synth bass, sleigh bells, clear warm British male lead vocal, English lyrics, nostalgic, bittersweet, festive, catchy chorus, modern polished mix',
  'English, instrumental, classic Christmas pop, retro Motown groove, 120 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, punchy drums, bass, choir backing vocals, warm soulful lead vocal, English lyrics, joyful, festive, warm, magical, big singalong chorus, big reverb, polished modern pop production',
];
const instrumentalRecipes = [
  'instrumental, classic Christmas pop, 60s wall of sound, 140 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, big reverb drums, bass, joyful, festive, uplifting, big chorus, modern pop mix',
  'instrumental, British 80s synth pop Christmas song, new wave, 108 BPM, warm analog synth pads, synth bells, drum machine, synth bass, sleigh bells, nostalgic, bittersweet, festive, catchy chorus, modern polished mix',
  'instrumental, classic Christmas pop, retro Motown groove, 120 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, punchy drums, bass, joyful, festive, warm, magical, big chorus, big reverb, polished modern pop production',
];

test('Christmas style uses each approved recipe verbatim and rotates by song seed in both modes', () => {
  assert.deepEqual(CHRISTMAS_STYLE_SUNG, sungRecipes);
  assert.deepEqual(CHRISTMAS_STYLE_INSTRUMENTAL, instrumentalRecipes);
  for (const [instrumental, recipes] of [[false, sungRecipes], [true, instrumentalRecipes]]) {
    for (const seed of [0, 1, 2, 3, 4, 5, 123456, 2 ** 46 + 5]) {
      const expected = recipes[seed % 3];
      assert.equal(christmasStyle({ seed, instrumental }), expected);
      assert.equal(buildStyle(canonicalChristmas({ seed, instrumental })), expected);
    }
    assert.equal(christmasStyle({ instrumental }), recipes[0]);
    assert.equal(buildStyle(canonicalChristmas({ instrumental })), recipes[0]);
  }
  assert.equal(christmasStyle(), sungRecipes[0]);
  for (const recipe of instrumentalRecipes) assert.doesNotMatch(recipe, /English|vocals?|singalong|female|male/);
});

test('Christmas recipe bypasses ordinary genre slots, mood, flavors and arc words', () => {
  assert.equal(buildStyle({
    ...canonicalChristmas(), mix: { Metal: 100 }, energy: 100, bpm: 180,
    dark: 100, melody: false, mood: 'stormy', flavors: ['metal-fire'], hint: 'EDM',
  }), sungRecipes[0]);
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
  assert.equal(sameChristmasDna({ ...canonicalChristmas(), mix: { Jazz: 15, 'R&B': 25, Pop: 60 } }), true);
  for (const change of [
    { mix: { Pop: 65, 'R&B': 20, Jazz: 15 } },
    { mix: { Pop: 120, 'R&B': 50, Jazz: 30 } },
    { mix: { Pop: 60, 'R&B': 25, Jazz: 15, Rock: 1 } },
    { energy: 66 }, { bpm: 121 }, { dark: 21 }, { melody: false },
    { mood: 'cozy' }, { flavors: ['jazz-smoky'] }, { hint: 'Jazz' },
  ]) {
    assert.equal(sameChristmasDna({ ...canonicalChristmas(), ...change }), false, JSON.stringify(change));
  }
  assert.equal(sameChristmasDna(undefined), false);
  assert.equal(sameChristmasDna(null), false);
});

test('Christmas requests choose from the actual request seed and preserve sung and planned options', () => {
  for (const instrumental of [false, true]) {
    const config = canonicalChristmas({ seed: 99, instrumental });
    const original = structuredClone(config);
    for (const seed of [0, 1, 2, 3, 4, 5]) {
      const request = directRequest(config, seed);
      assert.equal(request.seed, seed);
      assert.equal(request.lyrics, '[instrumental]');
      assert.equal(request.options.cot, instrumental ? 'full' : 'off');
      assert.equal(request.options.style, (instrumental ? instrumentalRecipes : sungRecipes)[seed % 3]);
    }
    assert.deepEqual(config, original, 'request seeds do not overwrite the saved first seed');
  }
});

test('Christmas title bank contains twelve distinct titles starting with the proposed three', () => {
  assert.equal(CHRISTMAS_TITLES.length, 12);
  assert.equal(new Set(CHRISTMAS_TITLES).size, 12);
  assert.deepEqual(CHRISTMAS_TITLES.slice(0, 3), ['Paper Stars', 'Lanterns in the Snow', 'A Little Light']);
  assert.ok(CHRISTMAS_TITLES.every((title) => typeof title === 'string' && title.trim()));
});
