import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { UpdateCheck, RELEASES_URL, isNewer } from '../src/update-check.js';
import { createApp, listen } from '../src/server/app.js';

const releaseUrl = version => `https://github.com/lvxworld/lvx-in-radio/releases/tag/v${version}`;
const release = version => ({ tag_name: `v${version}`, html_url: releaseUrl(version) });
const reply = value => ({ ok: true, json: async () => value });

async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'lvx-update-'));
  const path = join(root, 'update.json');
  const update = new UpdateCheck({ current: '0.2.4', path, fetch: async () => reply(release('0.2.5')), ...options });
  t.after(async () => { update.close(); await rm(root, { recursive: true, force: true }); });
  await update.load();
  return { update, path };
}

test('newer release is available and the request uses the GitHub JSON header and abort signal', async t => {
  const { update } = await fixture(t, { fetch: async (url, options) => {
    assert.equal(url, RELEASES_URL);
    assert.equal(options.headers.Accept, 'application/vnd.github+json');
    assert.ok(options.signal instanceof AbortSignal);
    return reply(release('0.2.5'));
  } });
  await update.check();
  assert.deepEqual(update.snapshot(), { available: true, version: '0.2.5', current: '0.2.4', url: releaseUrl('0.2.5') });
});

test('same or older releases do not announce an update to a development build', async t => {
  for (const version of ['0.2.4', '0.2.3']) {
    const { update } = await fixture(t, { fetch: async () => reply(release(version)) });
    await update.check();
    assert.deepEqual(update.snapshot(), { available: false, current: '0.2.4' });
  }
});

test('versions compare each numeric component rather than strings', () => {
  assert.equal(isNewer('0.2.10', '0.2.9'), true);
  assert.equal(isNewer('0.10.0', '0.9.9'), true);
  assert.equal(isNewer('1.0.0', '0.99.99'), true);
  assert.equal(isNewer('0.2.4', '0.2.4'), false);
  assert.equal(isNewer('0.2.3', '0.2.4'), false);
  assert.equal(isNewer('0.3.0-beta', '0.2.4'), false);
});

test('odd releases and unsafe release links are ignored', async t => {
  for (const value of [
    { ...release('0.3.0'), tag_name: 'v0.3.0-beta' },
    { ...release('0.3.0'), tag_name: '0.3.0' },
    { ...release('0.3.0'), html_url: 'https://evil.example/x' },
    { ...release('0.3.0'), html_url: 'https://github.com/lvxworld/lvx-in-radio/releases/../../other' },
    {}, null,
  ]) {
    const { update } = await fixture(t, { fetch: async () => reply(value) });
    await assert.doesNotReject(update.check());
    assert.equal(update.snapshot().available, false);
  }
});

test('HTTP errors, bad JSON and offline failures silently preserve the last snapshot', async t => {
  let fetchRelease = async () => reply(release('0.2.5'));
  const { update } = await fixture(t, { fetch: (...args) => fetchRelease(...args) });
  await update.check();
  const before = update.snapshot();
  for (const failure of [
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError('bad JSON'); } }),
    async () => { throw new Error('offline'); },
  ]) {
    fetchRelease = failure;
    await assert.doesNotReject(update.check());
    assert.deepEqual(update.snapshot(), before);
  }
});

test('Later persists across restarts and only a newer version is announced again', async t => {
  const { update, path } = await fixture(t);
  await update.check(); await update.dismiss('0.2.5');
  assert.equal(update.snapshot().available, false);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { dismissed: '0.2.5' });
  let version = '0.2.5';
  const restarted = new UpdateCheck({ current: '0.2.4', path, fetch: async () => reply(release(version)) });
  t.after(() => restarted.close());
  await restarted.load(); await restarted.check();
  assert.equal(restarted.snapshot().available, false);
  version = '0.2.6'; await restarted.check();
  assert.equal(restarted.snapshot().available, true);
  await restarted.dismiss('0.2.6');
  version = '0.2.5'; await restarted.check();
  assert.equal(restarted.snapshot().available, false);
});

test('a corrupt or invalid state file counts as nothing dismissed', async t => {
  const { update, path } = await fixture(t);
  for (const state of ['{nope', '{"dismissed":5}', '{"dismissed":"bad"}', 'null']) {
    await writeFile(path, state);
    await assert.doesNotReject(update.load()); await update.check();
    assert.equal(update.snapshot().available, true);
  }
});

test('change fires only when the snapshot changes and snapshots cannot be mutated by callers', async t => {
  const { update } = await fixture(t);
  let changes = 0; update.on('change', () => changes++);
  await update.check(); await update.check();
  update.snapshot().available = false;
  assert.equal(update.snapshot().available, true);
  assert.equal(changes, 1);
  await update.dismiss('0.2.5'); await update.dismiss('0.2.5');
  assert.equal(changes, 2);
});

test('close aborts an in-flight check without throwing or changing the snapshot', async t => {
  let signal;
  const { update } = await fixture(t, { fetch: (_url, options) => new Promise((_resolve, reject) => {
    signal = options.signal; signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) });
  const checking = update.check(); update.close();
  assert.equal(signal.aborted, true);
  await assert.doesNotReject(checking);
  assert.equal(update.snapshot().available, false);
});

test('start checks immediately and periodically without keeping a process alive', async t => {
  let calls = 0;
  const { update } = await fixture(t, { intervalMs: 10, fetch: async () => { calls++; return reply(release('0.2.5')); } });
  update.start(); update.start();
  const until = Date.now() + 1000;
  while (calls < 3 && Date.now() < until) await delay(5);
  assert.ok(calls >= 3);
  update.close(); const stopped = calls; await delay(30); assert.equal(calls, stopped);
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
    import { UpdateCheck } from ${JSON.stringify(new URL('../src/update-check.js', import.meta.url).href)};
    new UpdateCheck({current:'0.2.4',path:'unused',fetch:async()=>({ok:false})}).start();
  `], { timeout: 2000 });
});

test('dismiss route hides the card and wakes SSE, and refuses a missing or invalid version', async t => {
  const { update } = await fixture(t); await update.check();
  const station = Object.assign(new EventEmitter(), { snapshot: () => ({ stations: [], tracks: [] }) });
  const server = createApp({ station, update, uiDir: '' });
  const address = await listen(server);
  const abort = new AbortController();
  t.after(() => { abort.abort(); server.closeAllConnections(); server.close(); });
  const events = await fetch(address + '/api/events', { signal: abort.signal });
  const reader = events.body.getReader(); let buffer = '';
  async function next() {
    while (!buffer.includes('\n\n')) buffer += new TextDecoder().decode((await reader.read()).value);
    const end = buffer.indexOf('\n\n'), event = buffer.slice(0, end); buffer = buffer.slice(end + 2);
    return JSON.parse(event.slice('data: '.length));
  }
  assert.equal((await next()).update.available, true);
  const post = body => fetch(address + '/api/update/dismiss', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await post({ version: '0.2.5' })).status, 204);
  assert.equal(update.snapshot().available, false);
  assert.equal((await next()).update.available, false);
  for (const body of [{}, { version: 5 }, null, { version: 'bad' }]) assert.equal((await post(body)).status, 400);
});

test('overlapping Later choices cannot replace a newer dismissed version with an older one', async t => {
  const { update, path } = await fixture(t);
  await Promise.all([update.dismiss('0.2.6'), update.dismiss('0.2.5')]);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), { dismissed: '0.2.6' });
  await update.check();
  assert.equal(update.snapshot().available, false);
});
