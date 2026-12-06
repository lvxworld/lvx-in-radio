import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import vm from 'node:vm';

import * as LvxGeneration from '../src/ui/assets/generation-control.js';
import { DjTalkOver } from '../src/ui/assets/dj-audio.js';
import { DjDesk } from '../src/radio/dj/dj-desk.js';
import { Library } from '../src/radio/library.js';
import { RadioStation } from '../src/radio/station.js';
import { StationStore } from '../src/radio/stations.js';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../src/ui/index.html', import.meta.url), 'utf8');
const source = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

function mountedRadioView() {
  const intervals = new Map();
  const timeouts = new Map();
  const rafs = new Map();
  let nextId = 1;
  const gpuCalls = [];
  const setupCalls = [];
  const visualsSent = [];
  let setStateCalls = 0;

  const fakeSetInterval = (fn, ms) => { const id = nextId++; intervals.set(id, { fn, ms }); return id; };
  const fakeClearInterval = (id) => { intervals.delete(id); };
  const fakeSetTimeout = (fn, ms) => { const id = nextId++; timeouts.set(id, { fn, ms }); return id; };
  const fakeClearTimeout = (id) => { timeouts.delete(id); };
  const fakeRaf = (fn) => { const id = nextId++; rafs.set(id, fn); return id; };
  const fakeCancelRaf = (id) => { rafs.delete(id); };

  const dataset = {};
  const docListeners = new Map();
  const document = {
    hidden: false,
    documentElement: { dataset },
    addEventListener: (name, fn) => { docListeners.set(name, fn); },
    removeEventListener: (name) => { docListeners.delete(name); },
    querySelector: () => null,
  };

  let visibleCallback = null;
  let visualsCallback = null;
  const winListeners = new Map();
  const window = {
    LvxGeneration,
    LvxSongDelete: { SongDeleteDialog: class { destroy() {} } },
    LvxLiveSettings: class {
      dialog = { open: false };
      page = 'menu';
      updateModel() {}
      destroy() {}
    },
    LvxDesktop: {
      onWindowVisible: (cb) => { visibleCallback = cb; return () => { visibleCallback = null; }; },
      onVisualsActive: (cb) => { visualsCallback = cb; return () => { visualsCallback = null; }; },
      onTogglePlay: () => () => {},
      onToggleGeneration: () => () => {},
      onGenerationHover: () => () => {},
      updatePlayback: () => {},
      updateVisuals: (v) => visualsSent.push(v),
    },
    LvxRadio: {
      subscribe: () => () => {},
      engineStatus: async () => ({ ready: true }),
      setupStatus: async () => { setupCalls.push(1); return { ready: true, status: 'ready' }; },
      gpuPercent: async () => { gpuCalls.push(1); return 12; },
      playback: async () => {},
    },
    addEventListener: (name, fn) => { winListeners.set(name, fn); },
    removeEventListener: (name) => { winListeners.delete(name); },
    matchMedia: () => ({ matches: false }),
  };

  const context = vm.createContext({
    document,
    window,
    performance: { now: () => 1000 },
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    requestAnimationFrame: fakeRaf,
    cancelAnimationFrame: fakeCancelRaf,
    React: { createRef: () => ({ current: null }) },
    DCLogic: class {
      props = {};
      setState(patch, cb) {
        setStateCalls += 1;
        if (patch) Object.assign(this.state, typeof patch === 'function' ? patch(this.state) : patch);
        cb?.();
        this.componentDidUpdate?.();
      }
    },
  });

  vm.runInContext(source + ';globalThis.component = new Component()', context);
  const component = context.component;
  const session = {
    id: 'sess-1',
    stationRecordId: 'st-1',
    generationEnabled: false,
    currentId: 'song-1',
    tracks: [{ id: 'song-1', title: 'Calm Track', status: 'ready', durationSec: 180, truncated: false, generation: { mix: { Jazz: 100 } } }],
  };
  component.stationSession = () => session;
  component.state.screen = 'air';
  component.state.playing = true;
  component.state.engineReady = true;
  component.state.setupRequired = false;
  component.state.setup = { ready: true, status: 'ready' };

  const pausedCalls = [];
  component.aura = { setPaused: (p) => pausedCalls.push(['aura', p]), destroy() {} };
  component.dustCode = { setPaused: (p) => pausedCalls.push(['dust', p]), destroy() {} };
  component.game = { setPaused: (p) => pausedCalls.push(['game', p]), destroy() {} };

  component.componentDidMount();
  return {
    component, session, intervals, timeouts, rafs, dataset, pausedCalls, gpuCalls, setupCalls, visualsSent,
    get setStateCalls() { return setStateCalls; },
    resetSetStateCalls() { setStateCalls = 0; },
    emitWindowVisible: (v) => visibleCallback(v),
    emitMiniVisuals: (v) => visualsCallback(v),
  };
}

test('Menu-only mode without regeneration stops animation frames, 1 Hz UI ticks, GPU polling and setup polling', async () => {
  const view = mountedRadioView();
  await Promise.resolve();
  await Promise.resolve();
  // Visible and playing: rAF and clock are active; setup polling stopped once ready.
  assert.equal(view.rafs.size, 1, 'visible window runs animation frames');
  assert.ok(view.component.clockI, 'visible playing window runs 1 Hz clock');
  assert.ok(!view.component.setupTimer, 'ready setup does not start 1 Hz setup polling');

  // Hover GPU while visible, then hide into Menu-only mode.
  view.component.gpuWatch();
  assert.ok(view.component.gpuTimer, 'hovering while visible starts GPU poll');
  view.resetSetStateCalls();

  view.emitWindowVisible(false);
  assert.equal(view.dataset.windowHidden, 'true');
  assert.equal(view.rafs.size, 0, 'hidden window stops requestAnimationFrame completely');
  assert.ok(!view.component.miniTimer, 'no mini timer runs when mini panel is closed');
  assert.ok(!view.component.clockI, 'non-truncated Menu-only playback stops 1 Hz clock');
  assert.ok(!view.component.gpuTimer, 'hiding window clears GPU hover and stops ioreg polling');
  assert.ok(!view.component.setupTimer, 'hidden window runs no setup polling');
  assert.ok(!view.component.djTimer, 'DJ timer sleeps when DJ is off');
  assert.deepEqual(view.pausedCalls, [['aura', true], ['dust', true], ['game', true]]);
  assert.equal(view.intervals.size, 0, 'Menu-only mode without regeneration has zero active intervals');

  // Opening the mini panel while main window stays hidden only enables 30 Hz spectrum forwarding.
  view.emitMiniVisuals(true);
  assert.equal(view.rafs.size, 0, 'main window rAF remains stopped while only mini panel is visible');
  assert.ok(view.component.miniTimer, 'mini panel activates lightweight 30 Hz level forwarder');
  view.emitMiniVisuals(false);
  assert.equal(view.component.miniTimer, null, 'closing mini panel stops level forwarder immediately');
  assert.equal(view.intervals.size, 0, 'back to zero active intervals in Menu-only mode');

  // Reopening the main window resumes rAF, aura, and refreshes UI immediately.
  view.resetSetStateCalls();
  view.emitWindowVisible(true);
  assert.equal(view.dataset.windowHidden, undefined);
  assert.equal(view.rafs.size, 1, 'reopening main window restarts rAF');
  assert.ok(view.component.clockI, 'reopening while playing restarts 1 Hz clock');
  assert.ok(view.setStateCalls > 0, 'reopening runs immediate tick to refresh UI');
  assert.deepEqual(view.pausedCalls.slice(-3), [['aura', false], ['dust', false], ['game', false]]);

  view.component.componentWillUnmount();
});

test('Menu-only mode keeps truncated-song fade-out alive without triggering hidden React re-renders', () => {
  const view = mountedRadioView();
  view.session.tracks[0].truncated = true;
  let fadeTarget = null;
  view.component.player = { currentTime: 176 };
  view.component.ctx = { currentTime: 10, close() {} };
  view.component.staticG = { gain: { setTargetAtTime() {} } };
  view.component.master = { gain: { setTargetAtTime: (val) => { fadeTarget = val; } } };

  view.emitWindowVisible(false);
  assert.ok(view.component.clockI, 'truncated song keeps fade-out timer active while playing hidden');
  view.resetSetStateCalls();
  view.component.tick();
  assert.equal(view.setStateCalls, 0, 'hidden tick must not re-render hidden React DOM');
  assert.ok(fadeTarget !== null && fadeTarget < view.component.vol(), 'truncated fade-out still ramps master gain down');

  // Pausing removes even the truncated clock.
  view.component.setState({ playing: false });
  assert.equal(view.component.clockI, null, 'paused hidden window stops even the truncated clock');
  view.component.componentWillUnmount();
});

test('AudioContext suspends while paused and static noise source is created lazily only when needed', async () => {
  const view = mountedRadioView();
  let suspendCount = 0;
  let resumeCount = 0;
  let bufferSourcesStarted = 0;
  let bufferSourcesStopped = 0;
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param() });

  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 8000;
    createGain = node;
    createAnalyser = () => ({ ...node(), fftSize: 256, smoothingTimeConstant: 0.8, frequencyBinCount: 128, getByteFrequencyData() {} });
    createBuffer = (_ch, len) => ({ getChannelData: () => new Float32Array(len) });
    createBiquadFilter = () => ({ ...node(), type: 'bandpass' });
    createBufferSource = () => ({
      ...node(),
      loop: false,
      start() { bufferSourcesStarted += 1; },
      stop() { bufferSourcesStopped += 1; },
    });
    createMediaElementSource = node;
    suspend = async () => { this.state = 'suspended'; suspendCount += 1; };
    resume = async () => { this.state = 'running'; resumeCount += 1; };
    close = async () => {};
  }

  class FakeAudio {
    currentTime = 0;
    addEventListener() {}
    play = async () => {};
    pause() {}
  }

  // Inject fake Web Audio into the component's VM context.
  view.component.ctx = null;
  const ctx = new FakeAudioContext();
  view.component.ctx = ctx;
  view.component.master = ctx.createGain();
  view.component.analyser = ctx.createAnalyser();
  view.component.noise = ctx.createBuffer(1, 16000, 8000);
  view.component.staticFilter = ctx.createBiquadFilter();
  view.component.staticG = ctx.createGain();
  view.component.staticSrc = null;
  view.component.player = new FakeAudio();

  assert.equal(bufferSourcesStarted, 0, 'no looping white-noise source starts while idle');

  view.component.setStatic(0.15, 0.01);
  assert.equal(bufferSourcesStarted, 1, 'static noise starts on demand when static > 0');
  assert.ok(view.component.staticSrc);

  view.component.setStatic(0, 0.01);
  // Run scheduled static-stop timeout.
  for (const { fn } of [...view.timeouts.values()]) fn();
  assert.equal(bufferSourcesStopped, 1, 'static noise stops and disconnects once faded to 0');
  assert.equal(view.component.staticSrc, null);

  // Stopping playback suspends AudioContext when paused and idle.
  view.component.state.playing = false;
  view.component.stopMusic();
  for (const { fn } of [...view.timeouts.values()]) fn();
  assert.equal(suspendCount, 1, 'AudioContext suspends after playback pauses');
  assert.equal(ctx.state, 'suspended');

  // Resuming playback wakes AudioContext.
  view.component.state.playing = true;
  view.component.startMusic();
  assert.equal(resumeCount, 1, 'AudioContext resumes when playback starts');
  assert.equal(ctx.state, 'running');

  view.component.componentWillUnmount();
});

test('DjTalkOver disconnects its EQ and convolver voice output while idle and connects it while speaking', async () => {
  const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } });
  const connections = new Map();
  const makeNode = (name) => {
    const n = {
      name,
      connect(target) { connections.set(name, (connections.get(name) || 0) + 1); return target; },
      disconnect() { connections.set(name, Math.max(0, (connections.get(name) || 0) - 1)); },
      frequency: param(), gain: param(), Q: param(), threshold: param(), ratio: param(), attack: param(), release: param(), knee: param(),
    };
    return n;
  };
  let gainCount = 0;
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    createGain: () => makeNode(`gain-${++gainCount}`),
    createBiquadFilter: () => makeNode('filter'),
    createDynamicsCompressor: () => makeNode('comp'),
    createConvolver: () => makeNode('convolver'),
    createMediaElementSource: () => makeNode('source'),
    createBuffer: () => ({ copyToChannel() {} }),
  };
  const elements = [];
  const createAudio = () => {
    const el = { paused: true, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, removeAttribute() {} };
    elements.push(el);
    return el;
  };

  const destination = makeNode('destination');
  let idleFired = 0;
  const dj = new DjTalkOver({ ctx, destination, createAudio, options: { tailSec: 0 } });
  dj.onIdle = () => { idleFired += 1; };

  assert.equal(dj.voiceConnected, false, 'voice/reverb chain starts disconnected from destination');
  assert.equal(connections.get(dj.dry.name) || 0, 0);
  assert.equal(connections.get(dj.wet.name) || 0, 0);

  dj.preview({ clip: { id: 'sample', url: '/dj-audio/sample' } });
  assert.equal(dj.voiceConnected, true, 'voice/reverb chain connects when preview starts');
  assert.equal(connections.get(dj.dry.name), 1);
  assert.equal(connections.get(dj.wet.name), 1);

  elements[0].onended();
  assert.equal(dj.voiceConnected, false, 'voice/reverb chain disconnects once voice finishes');
  assert.equal(connections.get(dj.dry.name), 0);
  assert.equal(connections.get(dj.wet.name), 0);
  assert.equal(idleFired, 1, 'onIdle notifies caller so paused AudioContext can suspend');
});

test('DjDesk uses change events from EventEmitter model setups instead of 500 ms disk polling', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lvx-dj-power-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  class EmitterSetup extends EventEmitter {
    ready = false;
    reads = 0;
    async snapshot() {
      this.reads += 1;
      return { ready: this.ready, status: this.ready ? 'ready' : 'idle', directory: root };
    }
  }

  const model = new EmitterSetup();
  const voice = new EmitterSetup();
  const desk = new DjDesk({
    dataDir: root,
    station: {},
    engine: { isWarm: () => false },
    modelSetup: model,
    voiceSetup: voice,
  });
  await desk.load();
  t.after(() => desk.close());

  const readsAfterLoad = model.reads;
  await delay(650);
  assert.equal(model.reads, readsAfterLoad, 'no 500 ms polling runs when model setups emit change events');

  let changed = 0;
  desk.on('change', () => { changed += 1; });
  model.ready = true;
  voice.ready = true;
  model.emit('change');
  await delay(25);
  assert.equal(changed, 1, 'DjDesk updates immediately when a model setup emits change');
  assert.equal((await desk.settings()).ready, true);
});

test('RadioStation stops periodic model checks and ticks when generation is off and the engine is stopped', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'lvx-station-power-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const library = new Library(join(root, 'library'));
  await library.load();
  const stations = new StationStore(join(root, 'stations.json'));
  await stations.load();

  let availabilityChecks = 0;
  let stopCalls = 0;
  let running = false;
  const engine = {
    isRunning: () => running,
    async stop() { running = false; stopCalls += 1; },
    async abort() { running = false; },
    async run() { throw new Error('should not run'); },
  };

  const station = new RadioStation({
    engine,
    library,
    stations,
    availability: async () => { availabilityChecks += 1; return { ready: true, missing: [] }; },
    tickMs: 15,
    idleUnloadMs: 10,
  });
  t.after(() => station.close());

  const config = { mix: { Jazz: 100 }, energy: 30, bpm: 84, dark: 30, melody: true, mood: '', seed: 1 };
  await station.tune(config, { fromLibrary: true, paused: true });
  await station.setGenerationEnabled(false);
  const checksAfterStop = availabilityChecks;
  const stopsAfterStop = stopCalls;

  await delay(100);
  assert.equal(availabilityChecks, checksAfterStop, 'no periodic availability checks run while not regenerating');
  assert.equal(stopCalls, stopsAfterStop, 'already-stopped engine is not repeatedly stopped on idle ticks');
});
