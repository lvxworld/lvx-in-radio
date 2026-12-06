// Dev only: the Christmas recipe audition, once, on the real YuE2 engine (10-20 min of GPU).
// Usage: node scripts/christmas-audition.mjs   (writes .data/audition/xmas-<seed>-<mode>.wav)
// Sung seeds are 11, 22 and 33; seed 11 is rendered again with the planned, muted vocal line.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AudioCppEngine } from '../src/engine/audiocpp.js';
import { engineAvailability } from '../src/engine/availability.js';
import { wavDurationSeconds } from '../src/engine/wav.js';
import { loadConfig } from '../src/config.js';
import { scoreFromPlan } from '../src/radio/instrumental.js';
import { directRequest, wasTruncated } from '../src/radio/station.js';
import { canonicalChristmas } from '../src/ui/assets/christmas.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SUNGS = [11, 22, 33];
const INSTRUMENTAL = 11;
// The same retry budget as RadioStation#composeInstrumental.
const PLANNING_ATTEMPTS = 3;

const config = loadConfig();
const outDir = join(config.engine.dataDir, 'audition');

/** Plans a score, rests its vocal line and renders that, exactly as the station does. */
async function renderInstrumental(engine, target) {
  const request = directRequest(target, target.seed);
  let lastError;
  for (let attempt = 0; attempt < PLANNING_ATTEMPTS; attempt += 1) {
    const planning = { ...request, seed: target.seed + attempt, options: { ...request.options, stop_after: 'abc' } };
    const plan = await engine.run(planning);
    try {
      const abc = scoreFromPlan(plan);
      return await engine.run({ ...request, options: { ...request.options, abc } });
    } catch (error) {
      if (!/score/.test(error.message)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/** One job at a time: compose, then write the WAV and report it. */
async function audition(engine, target, mode) {
  const file = join(outDir, `xmas-${target.seed}-${mode}.wav`);
  const name = relative(process.cwd(), file);
  console.log(`${name}: composing (this takes minutes)…`);
  const startedAt = Date.now();
  const result = mode === 'instrumental' ? await renderInstrumental(engine, target) : await engine.run(directRequest(target, target.seed));
  const wav = Buffer.from(result.audio ?? '', 'base64');
  if (!wav.length) throw new Error(`${name}: the engine returned no audio`);
  const durationSec = wavDurationSeconds(wav);
  const truncated = wasTruncated(result);
  await writeFile(file, wav);
  console.log(`${name}: ${durationSec.toFixed(1)} s, ${truncated ? 'truncated' : 'not truncated'}, took ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  return { name, durationSec, truncated };
}

const availability = await engineAvailability(config.engine);
if (!availability.ready) {
  console.error(`The engine cannot run yet; missing: ${availability.missing.join(', ')}`);
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
console.log(`Christmas audition in ${relative(process.cwd(), outDir) || '.'} (recipe: ${canonicalChristmas().bpm} BPM, sung + instrumental)`);

const engine = new AudioCppEngine(config.engine);
const stopOnSignal = (signal) => {
  console.error(`\n${signal}: stopping the engine…`);
  void engine.stop().finally(() => process.exit(130));
};
process.once('SIGINT', stopOnSignal);
process.once('SIGTERM', stopOnSignal);

const rows = [];
try {
  for (const seed of SUNGS) rows.push(await audition(engine, canonicalChristmas({ seed }), 'sung'));
  rows.push(await audition(engine, canonicalChristmas({ seed: INSTRUMENTAL, instrumental: true }), 'instrumental'));
} finally {
  await engine.stop();
}

const width = Math.max('file'.length, ...rows.map((row) => row.name.length));
console.log(`\n${'file'.padEnd(width)}  ${'seconds'.padStart(8)}  truncated`);
for (const row of rows) console.log(`${row.name.padEnd(width)}  ${row.durationSec.toFixed(1).padStart(8)}  ${row.truncated ? 'yes' : 'no'}`);

if (rows.some((row) => row.truncated)) {
  console.error('\nAt least one file was truncated; the recipe needs another listen.');
  process.exitCode = 1;
}
