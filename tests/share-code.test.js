import assert from 'node:assert/strict';
import test from 'node:test';
import { SCENARIOS, encodeCode, decodeCode, encodeShareCode, decodeShareCode } from '../src/ui/assets/lvx-code.js';
import { canonicalChristmas } from '../src/ui/assets/christmas.js';

const config = { mix: { 'R&B': 40, 'Hip-hop': 35, 'Lo-fi': 25 }, energy: 42, bpm: 91, dark: 70, melody: false, scenario: 'Road trip', flavors: ['neon', 'raw'], hint: 'Jazz', seed: 2 ** 46 + 5, mood: 'rain ~ on glass' };

test('short shared codes keep their existing format and old images remain readable', async () => {
  assert.equal(await encodeShareCode(config), encodeCode(config));
  assert.deepEqual(await decodeShareCode(encodeCode(config)), config);
});

test('long shared descriptions preserve Unicode, separators, voices and all settings', async () => {
  for (const instrumental of [false, true]) {
    const shared = { ...config, mood: 'Città di notte 🌙 ~ pioggia, un piano e voci lontane. '.repeat(20).slice(0, 1000), ...(instrumental ? { instrumental: true } : {}) };
    const text = await encodeShareCode(shared);
    assert.ok(text.startsWith('LVX2~'));
    assert.ok(text.length < 500, 'the compressed description fits a QR with high error correction');
    assert.deepEqual(await decodeShareCode(text), shared);
  }
});

test('damaged and oversized compressed shared codes are refused', async () => {
  await assert.rejects(decodeShareCode('LVX2~broken'), /Not a Lux code/);
  const oversized = await encodeShareCode({ ...config, mood: 'a'.repeat(30000) });
  await assert.rejects(decodeShareCode(oversized), /Not a Lux code/);
});

test('Christmas is appended at index 9 and the first nine scenario codes stay unchanged', () => {
  const existing = ['Have fun', 'Relax', 'Concentrate', 'Workout', 'Party', 'Road trip', 'Sleep', 'Romance', 'Get lost'];
  assert.deepEqual(SCENARIOS.slice(0, 9), existing);
  assert.equal(SCENARIOS[9], 'Christmas');
  for (const [index, scenario] of existing.entries()) {
    const text = `LVX1~Pop100~50~100~20~1~${index}~~~1~`;
    assert.equal(decodeCode(text).scenario, scenario);
    assert.equal(encodeCode({ mix: { Pop: 100 }, energy: 50, bpm: 100, dark: 20, melody: true, scenario, seed: 1 }), text);
  }
});

test('Christmas shared codes preserve scenario, first seed and both vocal modes', async () => {
  for (const instrumental of [false, true]) {
    const christmas = canonicalChristmas({ seed: 123456, instrumental });
    const text = await encodeShareCode(christmas);
    assert.equal(text.split('~')[6], '9');
    assert.deepEqual(await decodeShareCode(text), { ...christmas, hint: undefined });
  }
});

test('future scenario indices ask for a newer version while malformed indices remain invalid', async () => {
  for (const index of [10, 11, 999]) {
    const text = `LVX1~Pop100~50~100~20~1~${index}~~~1~`;
    assert.throws(() => decodeCode(text), { message: 'This code needs a newer LVX in Radio' });
    await assert.rejects(decodeShareCode(text), { message: 'This code needs a newer LVX in Radio' });
  }
  for (const index of ['-1', '9.5', 'ten', 'Infinity']) {
    assert.throws(() => decodeCode(`LVX1~Pop100~50~100~20~1~${index}~~~1~`), { message: 'Not a Lux code' });
  }
});

test('compressed codes preserve the newer-version error for a future scenario', async () => {
  const plain = 'LVX1~Pop100~50~100~20~1~10~~~1~';
  const stream = new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const text = 'LVX2~' + btoa(String.fromCharCode(...bytes));
  await assert.rejects(decodeShareCode(text), { message: 'This code needs a newer LVX in Radio' });
});
