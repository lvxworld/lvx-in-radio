import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';
import { startRadio } from '../src/start.js';
import { AudioCppEngine } from '../src/engine/audiocpp.js';
import { christmasEnd } from '../src/radio/season.js';

const STUB_ENGINE = { run() { throw new Error('No inference expected'); }, async abort() {}, async stop() {} };

test('startRadio wraps the shared engine and closes the wrapper without launching the real engine', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lvx-start-radio-'));
  const config = loadConfig({ LVX_UPDATE_URL: 'http://127.0.0.1:1/latest', LVX_DATA_DIR: root, LVX_PORT: '0', LVX_NEWS_VOICE_DIR: join(root, 'voice') }, { modelDir: join(root, 'models'), engineBinary: join(root, 'missing'), modelSpecs: root, luxDir: join(root, 'lux') });
  let stopped = 0, wrapped = 0;
  const radio = await startRadio(config, { wrapEngine(real) {
    assert.ok(real instanceof AudioCppEngine); wrapped++;
    return { run() { throw new Error('No inference expected'); }, async abort() {}, async stop() { stopped++; } };
  } });
  t.after(async () => { await radio.close(); await rm(root, { recursive: true, force: true }); });
  assert.equal(wrapped, 1);
  const response = await fetch(`${radio.address}/api/dj/catalog`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).djs.length, 7);
  await radio.close();
  assert.ok(stopped > 0);
});

/** Starts the radio with the local date pinned, and closes it before the environment is restored. */
async function startAt(t, iso) {
  const root = await mkdtemp(join(tmpdir(), 'lvx-start-radio-'));
  const previous = process.env.LVX_NOW;
  process.env.LVX_NOW = iso;
  try {
    const config = loadConfig({ LVX_UPDATE_URL: 'http://127.0.0.1:1/latest', LVX_DATA_DIR: root, LVX_PORT: '0', LVX_NEWS_VOICE_DIR: join(root, 'voice') }, { modelDir: join(root, 'models'), engineBinary: join(root, 'missing'), modelSpecs: root, luxDir: join(root, 'lux') });
    const radio = await startRadio(config, { wrapEngine: () => STUB_ENGINE });
    t.after(async () => {
      await radio.close();
      if (previous === undefined) delete process.env.LVX_NOW;
      else process.env.LVX_NOW = previous;
      await rm(root, { recursive: true, force: true });
    });
    return radio;
  } catch (error) {
    if (previous === undefined) delete process.env.LVX_NOW;
    else process.env.LVX_NOW = previous;
    throw error;
  }
}

/** Resolves with the first SSE payload, then hangs up. */
function firstEvent(address) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error); else resolve(value);
    };
    const request = http.get(`${address}/api/events`, (response) => {
      let buffer = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        buffer += chunk;
        const line = buffer.split('\n').find((value) => value.startsWith('data: '));
        if (!line) return;
        finish(null, JSON.parse(line.slice('data: '.length)));
        response.destroy();
      });
      response.on('error', () => finish(new Error('The event stream closed before its first event')));
    });
    request.on('error', () => finish(new Error('The event stream could not be read')));
    request.setTimeout(5000, () => { request.destroy(); finish(new Error('No event arrived')); });
  });
}

for (const [label, local, active] of [
  ['inside the edition window', new Date(2026, 11, 6, 20, 0), true],
  ['after the cutoff', new Date(2026, 11, 26, 0, 0, 1), false],
]) {
  test(`the event stream opens with the edition clock on the snapshot ${label}`, async t => {
    const radio = await startAt(t, local.toISOString());
    const payload = await firstEvent(radio.address);
    assert.equal(payload.season.christmas.active, active);
    assert.equal(payload.season.christmas.endsAt, christmasEnd().toISOString());
    assert.ok(Array.isArray(payload.stations), 'the station snapshot keeps its place on the payload');
  });
}

test('startup checks the configured local release URL and publishes the package version on SSE', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lvx-start-update-'));
  let requests = 0;
  const releases = http.createServer((_request, response) => {
    requests++; response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ tag_name: 'v99.0.0', html_url: 'https://github.com/lvxworld/lvx-in-radio/releases/tag/v99.0.0' }));
  });
  await new Promise(resolve => releases.listen(0, '127.0.0.1', resolve));
  t.after(() => { releases.closeAllConnections(); releases.close(); });
  const url = `http://127.0.0.1:${releases.address().port}/latest`;
  const config = loadConfig({ LVX_DATA_DIR: root, LVX_PORT: '0', LVX_UPDATE_URL: url, LVX_NEWS_VOICE_DIR: join(root, 'voice') }, { modelDir: join(root, 'models'), engineBinary: join(root, 'missing'), modelSpecs: root, luxDir: join(root, 'lux') });
  assert.deepEqual(config.update, { path: join(root, 'update.json'), url });
  const radio = await startRadio(config, { wrapEngine: () => STUB_ENGINE });
  t.after(async () => { await radio.close(); await rm(root, { recursive: true, force: true }); });
  let payload;
  const until = Date.now() + 2000;
  do { payload = await firstEvent(radio.address); } while (!payload.update?.available && Date.now() < until);
  assert.equal(payload.update.available, true);
  assert.equal(payload.update.version, '99.0.0');
  assert.equal(payload.update.current, (await (await fetch(radio.address + '/api/engine')).json()).version);
  assert.equal(requests, 1);
});
