import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { writeWav } from '../src/engine/wav.js';
import { Library } from '../src/radio/library.js';
import { RadioStation } from '../src/radio/station.js';
import { StationStore } from '../src/radio/stations.js';
import { canonicalChristmas, CHRISTMAS_TITLES } from '../src/ui/assets/christmas.js';
import { stationDjChoices } from '../src/ui/assets/dj-flow.js';
import { DjDesk, validateDjLine } from '../src/radio/dj/dj-desk.js';
import { coHostFor, validateDuo } from '../src/radio/dj/dj-duo.js';
import { familySafe } from '../src/radio/dj/family.js';
import { DJ_IDS, stationCoHostChoice, stationDj, styleFor } from '../src/radio/dj/dj-style.js';
import { buildDjWriterRequest, loadDjPrompts } from '../src/radio/dj/prompts.js';
import { previewPromptHash } from '../src/radio/dj/dj-preview.js';

const christmas = canonicalChristmas({ seed: 11 });
const pop = { mix: { Pop: 100 }, energy: 45, bpm: 100, dark: 20, melody: true, mood: '', seed: 11 };
const title = 'Paper Stars';
const turns = [
  { host: 'A', text: 'There is a little sparkle in our imaginary snowy village today, with room for every kind of smile and a very sleepy snowman.' },
  { host: 'B', text: `His scarf seems ready for a quiet evening too. Here comes ${title}, with a steady feeling and a little warmth for everyone.` },
];
const voiceWav = writeWav({ sampleRate: 24000, samples: [Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i / 13) * 0.1)] });
const freePort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

async function fixture(t, { config = christmas, djId = 'santa', coHostChoice, answer = JSON.stringify({ turns }), memory = 20, promptOverrides, fallbackOverrides } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'lvx-dj-christmas-'));
  let desk;
  t.after(async () => { await desk?.close(); await rm(root, { recursive: true, force: true }); });
  const log = join(root, 'writer-requests.jsonl');
  const writer = join(root, 'writer.mjs');
  await writeFile(writer, `import http from 'node:http';
import { appendFileSync } from 'node:fs';
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
http.createServer(async (req, res) => {
  if (req.url === '/health') { res.end('ok'); return; }
  let body = ''; for await (const chunk of req) body += chunk;
  appendFileSync(${JSON.stringify(log)}, body + '\\n');
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: ${JSON.stringify(answer)} } }] }));
}).listen(port, '127.0.0.1');
`);
  const context = {
    stationId: 'christmas-station', stationName: 'Snow Globe', djId, coHostChoice,
    lux: false, playing: true, busy: false, config, runwaySec: 300, songEstimateSec: 0,
    current: { id: 'current', title: 'A Little Light', status: 'ready' },
    next: { id: 'same-next-song', title, status: 'ready', generation: config }, playbackTrackId: 'current',
  };
  const station = {
    djContext: () => context, snapshot: () => ({ stationId: context.stationId, tracks: [] }),
    requestHold: (grant) => { queueMicrotask(() => grant(() => {})); return () => {}; },
  };
  const engine = { requests: [], async run(request, options) { this.requests.push({ request, options }); return { audio: voiceWav.toString('base64') }; }, async abort() {}, async stop() {} };
  const setup = { snapshot: async () => ({ ready: true, status: 'ready', directory: root }) };
  const previewsDir = join(root, 'no-previews'); await mkdir(previewsDir);
  const promptFolders = [new URL('../src/radio/dj/prompts/', import.meta.url).pathname];
  if (promptOverrides || fallbackOverrides) {
    const overrides = join(root, 'overrides'); await mkdir(join(overrides, 'djs'), { recursive: true });
    for (const dj of promptOverrides ?? []) await writeFile(join(overrides, 'djs', `${dj.id}.json`), JSON.stringify(dj));
    if (fallbackOverrides) {
      await mkdir(join(overrides, 'writer'));
      await writeFile(join(overrides, 'writer', 'fallback-templates.json'), JSON.stringify(fallbackOverrides));
    }
    promptFolders.push(overrides);
  }
  let headlineReads = 0;
  desk = new DjDesk({ dataDir: root, station, engine, modelSetup: setup, voiceSetup: setup, freeMemory: async () => memory * 1024 ** 3, promptFolders, previewsDir,
    headlines: () => { headlineReads += 1; return [{ id: 'light-news', source: 'BBC News', title: 'A village opens a new garden', language: 'en', serious: false }]; },
  });
  await desk.load();
  await desk.configure({ minSongs: 1, maxSongs: 1, runtime: { command: process.execPath, args: [writer], port: await freePort() } });
  const requests = async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const produce = async () => {
    await desk.configure({ enabled: true }); desk.consider(context);
    const until = Date.now() + 5000;
    while (desk.snapshot().last?.songId !== context.next.id || !['armed', 'refused'].includes(desk.snapshot().introduction?.state)) {
      assert.ok(Date.now() < until, `no Christmas break: ${JSON.stringify(desk.snapshot().last)}`);
      await delay(10);
    }
    return desk.snapshot().lastLine;
  };
  return { desk, engine, context, produce, requests, headlineReads: () => headlineReads };
}

test('Christmas gets Santa by default, pairs him with an existing host, preserves No DJ, and leaves DJs off', async t => {
  const f = await fixture(t);
  const prompts = await loadDjPrompts();
  assert.equal(styleFor(christmas), 'christmas');
  assert.ok(DJ_IDS.includes('santa'));
  assert.deepEqual(stationDj({ config: christmas }), { dj: 'santa', djChosen: false });
  const auto = f.desk.coHost('santa', 'christmas');
  const partner = prompts.djs.find(dj => dj.id === auto.coHost);
  assert.equal(auto.coHostChosen, false);
  assert.equal(partner.gender, 'woman');
  assert.equal(partner.onlyFor, undefined, 'Santa pairs with an existing host');
  assert.deepEqual(f.desk.coHost('santa', 'christmas', 'vivian'), { coHost: 'vivian', coHostChosen: true });
  assert.deepEqual(stationDj({ config: christmas, dj: { id: null } }), { dj: null, djChosen: true });
  assert.equal(f.desk.snapshot().enabled, false);
  assert.equal(f.engine.requests.length, 0);
});

test('an onlyFor host is never an automatic co-host outside its own style', async () => {
  const { djs } = await loadDjPrompts();
  for (const dj of djs) {
    for (const style of ['pop', 'relax', 'rock', 'edm', 'generic']) {
      assert.ok(!coHostFor(djs, dj, style)?.onlyFor, `${dj.id} on ${style}`);
    }
  }
  const santa = djs.find(dj => dj.id === 'santa');
  const coHost = coHostFor(djs, santa, 'christmas');
  assert.ok(coHost && coHost.id !== 'santa' && !coHost.onlyFor);
});

test('a saved station naming a host that no longer exists still tunes to the default', () => {
  assert.deepEqual(stationDj({ config: christmas, dj: { id: 'host-that-is-gone' } }), { dj: 'santa', djChosen: false });
  assert.equal(stationCoHostChoice({ config: christmas, coHost: { id: 'host-that-is-gone' } }), undefined);
});

test('Christmas writer brief includes every family rule in solo and duo requests', async t => {
  const prompts = await loadDjPrompts();
  const style = prompts.styles.find(style => style.id === 'christmas');
  assert.equal(style.family, true);
  assert.deepEqual(style.moodWords, ['cozy', 'joyful', 'gentle', 'bright']);
  const request = buildDjWriterRequest(prompts, { config: christmas, next: { title, generation: christmas }, style }, { randomInt: () => 0 });
  for (const rule of style.familyRules) assert.ok(request.prompt.includes(rule));
  const f = await fixture(t);
  await f.produce();
  const sent = (await f.requests())[0].messages.map(message => message.content).join('\n');
  for (const rule of style.familyRules) assert.ok(sent.includes(rule));
});

test('family filter rejects restricted topics as words and phrases without substring false positives', () => {
  for (const text of [
    'The naughty list is ready.', 'The NAUGHTY-LIST is ready.', "I'm watching you.", 'I’m watching you.',
    'What is your name?', 'How old are you?', 'Tell me your address.', 'You will get gifts.',
    'Buy a toy.', 'A Nike scarf.', 'The Disney parade.', 'An Amazon purchase.', 'Coca-Cola is here.',
    'A scary monster.', 'A bloody fight.', 'Some beer.', 'Sex and drugs.', 'What the fuck.', 'Go to the shop.',
  ]) assert.equal(familySafe(text), false, text);
  for (const text of ['A little shell glows in the light.', 'A bright snowy village full of kindness.', 'We can share an imaginary smile.']) assert.equal(familySafe(text), true, text);
  assert.equal(familySafe(null), false);
});

test('friendly Christmas DJ lines pass without triggering instruction or brand false positives', () => {
  for (const text of [
    'Here we go, a cozy one for the whole family.',
    'Turn the lights down low and let the snow fall.',
    'Santa, put the kettle on, this one is lovely.',
    'Let us go gently into the next song, Paper Stars.',
    'Apple pie and cocoa weather, everyone.',
    'What a present this melody is.',
    'Take a little warmth from this imaginary snowy scene.',
    'Put on a smile for our little radio corner.',
    'Turn up the cozy feeling, or turn off the imaginary alarm clock.',
    'Turn on a little festive sparkle in this story.',
    'Tell me, is our imaginary snowman wearing two scarves?',
    'Tell us a cozy Christmas story, Santa.',
    'Our imaginary snowman minds a tiny clock shop.',
    'You need to hear how gently this little melody glows.',
  ]) assert.equal(familySafe(text), true, text);
});

test('family filter still rejects concrete directions and requests to go somewhere', () => {
  for (const text of [
    'Go to the village.', 'Go outside now.', 'Head to the door.', 'Come over this evening.',
    'Visit this page.', 'Click this link.', 'Download a file.', 'Subscribe today.',
    'Sign up now.', 'Meet me at the corner.', 'Meet us in the square.',
  ]) assert.equal(familySafe(text), false, text);
});

test('the shared seasonal host list matches catalog restrictions without repeating host ids', async () => {
  const { CHRISTMAS_DJ_IDS } = await import('../src/radio/dj/dj-style.js');
  const { djs } = await loadDjPrompts();
  assert.deepEqual(CHRISTMAS_DJ_IDS?.toSorted(), djs.filter(dj => dj.onlyFor?.includes('christmas')).map(dj => dj.id).sort());
  assert.ok(CHRISTMAS_DJ_IDS.every(id => DJ_IDS.includes(id)));
});

test('seasonal proper names are allowed mid-sentence only when supplied to duo validation', async () => {
  const prompts = await loadDjPrompts();
  const hosts = ['ryan', 'serena'].map(id => prompts.djs.find(dj => dj.id === id));
  const parsed = turns.map((turn, host) => ({ host, text: turn.text.replace('our imaginary snowy village', 'the imaginary North Pole with Santa') }));
  const check = { hosts, title, stationName: 'Snow Globe', genres: ['Jazz'] };
  assert.equal(validateDuo(parsed, check), false);
  assert.equal(validateDuo(parsed, { ...check, names: prompts.styles.find(style => style.id === 'christmas').names }), true);
});

test('Santa and his co-host voice turns use their own instructions, with no headline insertion', async t => {
  const f = await fixture(t);
  const line = await f.produce();
  const prompts = await loadDjPrompts();
  const style = prompts.styles.find(style => style.id === 'christmas');
  const coHost = f.desk.coHost('santa', 'christmas').coHost;
  assert.equal(line.source, 'llm');
  assert.deepEqual(line.turns.map(turn => turn.djId), ['santa', coHost]);
  assert.equal(f.headlineReads(), 0);
  for (const [i, id] of ['santa', coHost].entries()) {
    const dj = prompts.djs.find(dj => dj.id === id);
    assert.equal(f.engine.requests[i].request.options.instruct, dj.instruct ?? style.instruct);
    assert.equal(f.engine.requests[i].request.options.speaker, dj.speaker);
    assert.equal(f.engine.requests[i].options.model, 'qwen3tts');
  }
});

test('ordinary Ryan still uses the station style instruction', async t => {
  const f = await fixture(t, { config: pop, djId: 'ryan', coHostChoice: 'serena' });
  await f.produce();
  const prompts = await loadDjPrompts();
  assert.equal(f.engine.requests[0].request.options.instruct, prompts.styles.find(style => style.id === 'pop').instruct);
});

for (const djId of ['santa', 'ryan']) {
  for (const topic of ['naughty list', "I'm watching you", 'nike']) {
    test(`${djId} on Christmas rejects "${topic}" twice and uses only the Christmas fallback bank`, async t => {
      const unsafe = turns.map(turn => ({ ...turn, text: turn.text.replace('little sparkle', topic) }));
      const f = await fixture(t, { djId, coHostChoice: djId === 'ryan' ? 'serena' : undefined, answer: JSON.stringify({ turns: unsafe }) });
      const line = await f.produce();
      assert.equal(line.source, 'template');
      assert.equal((await f.requests()).length, 2);
      assert.equal(familySafe(line.text), true);
      assert.equal(f.headlineReads(), 0);
      const prompts = await loadDjPrompts();
      const bank = prompts.fallback.christmas.map(template => (djId === 'santa' ? 'Ho ho ho! ' : '') + template.replaceAll('{title}', title).replaceAll('{mood}', 'steady'));
      assert.ok(bank.includes(line.text));
    });
  }
}

test('solo Christmas writer output is filtered before voicing and retries only once', async t => {
  const unsafe = `There is a naughty list in our imaginary snowy village today, with room for every kind of smile and a sleepy snowman. His scarf seems ready for a quiet evening. Here comes ${title}, with a steady feeling for everyone.`;
  const f = await fixture(t, { djId: 'ryan', coHostChoice: null, answer: unsafe });
  const line = await f.produce();
  assert.equal(line.source, 'template');
  assert.equal((await f.requests()).length, 2);
  assert.ok(f.engine.requests.every(({ request }) => familySafe(request.text)));
});

test('Christmas fallback bank has eight distinct family-safe valid lines', async () => {
  const prompts = await loadDjPrompts();
  assert.equal(prompts.fallback.christmas.length, 8);
  assert.equal(new Set(prompts.fallback.christmas).size, 8);
  for (const template of prompts.fallback.christmas) {
    assert.match(template, /\{title\}/); assert.match(template, /\{mood\}/);
    for (const songTitle of CHRISTMAS_TITLES) {
      const line = template.replaceAll('{title}', songTitle).replaceAll('{mood}', 'cozy');
      assert.equal(validateDjLine(line, songTitle), true, line);
      assert.equal(familySafe(line), true, line);
    }
  }
});

test('missing or unsafe Christmas fallback banks stay silent rather than using generic text', async t => {
  const prompts = await loadDjPrompts();
  for (const christmasBank of [undefined, prompts.fallback.christmas.map(line => 'Buy a toy. ' + line)]) {
    const f = await fixture(t, { memory: 11, fallbackOverrides: { generic: prompts.fallback.generic, ...(christmasBank ? { christmas: christmasBank } : {}) } });
    assert.equal(await f.produce(), null);
    assert.equal(f.engine.requests.length, 0);
    assert.equal(f.desk.snapshot().introduction.state, 'refused');
  }
});

test('Christmas cache separates Santa from Ryan and includes the host voice instruction', async t => {
  const santa = await fixture(t, { memory: 11 });
  const santaLine = await santa.produce();
  const ryan = await fixture(t, { memory: 11, djId: 'ryan', coHostChoice: 'serena' });
  assert.notEqual((await ryan.produce()).audioId, santaLine.audioId);
  const prompts = await loadDjPrompts();
  const dj = prompts.djs.find(dj => dj.id === 'santa');
  const changed = await fixture(t, { memory: 11, promptOverrides: [{ ...dj, instruct: dj.instruct + ' Keep a gentle pace.' }] });
  assert.notEqual((await changed.produce()).audioId, santaLine.audioId);
  const style = prompts.styles.find(style => style.id === 'christmas');
  assert.notEqual(previewPromptHash({ dj, style }), previewPromptHash({ dj: { ...dj, instruct: dj.instruct + ' Different.' }, style }));
});

test('seasonal live previews without a bundled clip use each host instruction', async t => {
  const f = await fixture(t);
  const prompts = await loadDjPrompts();
  const seasonal = prompts.djs.filter(dj => dj.onlyFor?.includes('christmas')).map(dj => dj.id);
  assert.deepEqual(seasonal, ['santa']);
  for (const id of seasonal) {
    await f.desk.preview({ djId: id, style: 'christmas' });
    const until = Date.now() + 2000;
    while (f.desk.snapshot().preview?.status !== 'ready') {
      assert.ok(Date.now() < until, JSON.stringify(f.desk.snapshot().preview));
      await delay(5);
    }
    const dj = prompts.djs.find(dj => dj.id === id);
    assert.equal(f.engine.requests.at(-1).request.options.instruct, dj.instruct);
  }
  assert.equal((await f.requests()).length, 0, 'voice previews never start the writer');
});

test('picker and server exclude seasonal hosts on ordinary stations, including co-host choices', async t => {
  const prompts = await loadDjPrompts();
  for (const style of ['pop', 'generic']) {
    assert.ok(stationDjChoices(prompts.djs, style).every(dj => dj.id !== 'santa'));
  }
  for (const id of ['santa', 'ryan']) assert.ok(stationDjChoices(prompts.djs, 'christmas').some(dj => dj.id === id));
  const root = await mkdtemp(join(tmpdir(), 'lvx-dj-guard-'));
  const library = new Library(join(root, 'library')); await library.load();
  const stations = new StationStore(join(root, 'stations.json'));
  const ordinary = await stations.open(pop, {});
  const xmas = await stations.open(christmas, {});
  const radio = new RadioStation({ stations, library, engine: { async stop() {} } });
  t.after(async () => { await radio.close(); await rm(root, { recursive: true, force: true }); });
  for (const role of ['dj', 'coHost']) {
    await assert.rejects(radio.setDj(ordinary.id, 'santa', role), { name: 'RangeError', message: 'This host is only on Christmas stations' });
  }
  await radio.setDj(xmas.id, 'santa');
  assert.equal(stationDj(stations.get(xmas.id)).dj, 'santa');
  await radio.setDj(xmas.id, 'serena', 'coHost');
  assert.deepEqual(stations.get(xmas.id).coHost, { id: 'serena' });
  await radio.setDj(xmas.id, null);
  assert.equal(stationDj(stations.get(xmas.id)).dj, null);
});

test('Santa uses the approved deep uncle_fu voice and exact audition instruction', async () => {
  const { djs } = await loadDjPrompts();
  const santa = djs.find(dj => dj.id === 'santa');
  assert.equal(santa.speaker, 'uncle_fu');
  assert.equal(santa.instruct, "Speak as Santa Claus: a deep, warm, rich old man's voice, low and slightly husky, jolly and kind, with a big hearty belly laugh on 'Ho ho ho'. Unhurried, cosy storytelling by the fireplace, smiling, close to the microphone, American English.");
});

for (const mode of ['solo writer', 'duo writer', 'Santa co-host', 'template']) {
  test(`${mode}: Santa greets on breaks 1, 4 and 7, never consecutively, including cached replays`, async t => {
    const coHost = mode === 'Santa co-host';
    const prefixed = turns.map((turn, i) => ({ ...turn, text: (i === (coHost ? 1 : 0) ? 'Ho ho ho! Ho ho! ' : '') + turn.text }));
    const f = await fixture(t, {
      ...(mode === 'template' ? { memory: 11 } : {}),
      ...(mode === 'solo writer' ? { coHostChoice: null, answer: 'Ho ho ho! Ho ho! ' + turns.map(turn => turn.text).join(' ') } : { answer: JSON.stringify({ turns: prefixed }) }),
      ...(coHost ? { djId: 'serena', coHostChoice: 'santa' } : {}),
    });
    const greeted = [];
    for (let i = 0; i < 9; i += 1) {
      // Changing station proves the cadence is not reset when tuning elsewhere.
      f.context.stationId = 'christmas-' + i % 2;
      f.context.current = { ...f.context.current, id: 'playing-' + i };
      f.context.playbackTrackId = f.context.current.id;
      const line = await f.produce();
      assert.equal(line.source, mode === 'template' ? 'template' : 'llm');
      const santa = line.turns.find(turn => turn.djId === 'santa');
      assert.ok(santa);
      greeted.push(santa.text.startsWith('Ho ho ho! '));
      assert.equal((santa.text.match(/ho ho/gi) || []).length, i % 3 === 0 ? 1 : 0, 'no writer-supplied or doubled greeting');
      for (const other of line.turns.filter(turn => turn.djId !== 'santa')) assert.doesNotMatch(other.text, /^ho ho/i);
    }
    assert.deepEqual(greeted, [true, false, false, true, false, false, true, false, false]);
    assert.ok(f.engine.requests.length < 9, 'the cadence also works when audio is reused from cache');
    for (const { request } of f.engine.requests) assert.equal(familySafe(request.text), true);
  });
}

test('other DJs never receive Santa greetings on Christmas', async t => {
  const f = await fixture(t, { djId: 'ryan', coHostChoice: 'serena' });
  for (let i = 0; i < 6; i += 1) {
    f.context.current = { ...f.context.current, id: 'playing-' + i };
    f.context.playbackTrackId = f.context.current.id;
    const line = await f.produce();
    assert.ok(line.turns.every(turn => !/^ho ho/i.test(turn.text)));
  }
});
