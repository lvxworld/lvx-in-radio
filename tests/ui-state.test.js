import * as LvxGeneration from '../src/ui/assets/generation-control.js';
import * as LvxChristmas from '../src/ui/assets/christmas.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const html = await readFile(new URL('../src/ui/index.html', import.meta.url), 'utf8');
const source = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

function radioView() {
  const requests = [];
  const context = vm.createContext({
    setTimeout, clearTimeout,
    React: { createRef: () => ({ current: null }) },
    DCLogic: class { props = {}; },
    window: { LvxGeneration, LvxChristmas, LvxRadio: { generateNow: async id => { requests.push(id); } } },
  });
  vm.runInContext(source + ';globalThis.component = new Component()', context);
  const component = context.component;
  component.state.engineReady = true;
  const session = {
    generationEnabled: true, currentId: 'playing',
    tracks: [
      { id: 'playing', title: 'On air', status: 'ready', generation: { mix: { Jazz: 100 } } },
      { id: 'next-song', title: 'Next song', status: 'queued', generation: { mix: { Jazz: 100 } } },
    ],
  };
  component.stationSession = () => session;
  return { component, session, requests, api: context.window.LvxRadio, renderer: context.window };
}

test('the queue text action generates its own song and disappears once requested', async () => {
  const { component, session, requests } = radioView();
  const view = component.renderVals();
  assert.equal(view.showGeneration, true);
  assert.equal(view.songPeek[0].canRequest, false);
  assert.equal(view.songPeek[1].canRequest, true);
  await view.songPeek[1].onGenerate();
  assert.deepEqual(requests, ['next-song']);
  session.tracks[1].requested = true;
  assert.equal(component.renderVals().songPeek[1].canRequest, false);
  assert.equal(component.renderVals().songPeek[1].statusLabel, 'WAITING');
});

test('LVX stations hide generation controls and the queue action', () => {
  const { component, session } = radioView();
  for (const live of [false, true]) {
    Object.assign(session, { lux: true, live });
    const view = component.renderVals();
    assert.equal(view.showGeneration, false);
    assert.equal(view.songPeek[1].canRequest, false);
  }
});

test('manual FM retuning from LVX to a personal station restores generation controls', async () => {
  const { component, session, api, requests } = radioView();
  delete component.stationSession;
  component.booted = true;
  component.setState = (patch, done) => {
    Object.assign(component.state, typeof patch === 'function' ? patch(component.state) : patch);
    done?.();
  };
  for (const method of ['initAudio', 'startMusic', 'stopMusic', 'startStaticBursts', 'stopStaticBursts', 'loadTrack', 'reportPlayback', 'toastMsg', 'refreshCode', 'tickSnd']) component[method] = () => {};
  const config = { mix: { Jazz: 100 }, energy: 25, bpm: 80, dark: 30, melody: true, mood: '', seed: 7 };
  const stations = [
    { id: 'lux-relax', k: 2, name: 'LVX Relax', lux: true, songCount: 1, config },
    { id: 'my-radio', k: 6, name: 'My radio', songCount: 1, config },
  ];
  let serial = 0;
  const snapshotFor = station => ({
    stationId: 'session-' + ++serial, station, stations,
    tracks: station.lux ? [session.tracks[0]] : session.tracks,
    generation: { enabled: !station.lux },
  });
  api.tune = async (_config, { stationId }) => component.applySnapshot(snapshotFor(stations.find(station => station.id === stationId)));
  component.applySnapshot(snapshotFor(stations[0]));
  Object.assign(component.state, { hasPlayed: true, screen: 'air' });
  assert.equal(component.renderVals().showGeneration, false);

  component.bandKey({ key: 'ArrowRight', preventDefault() {} });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(component.stationSession().stationRecordId, 'my-radio');
  assert.equal(component.renderVals().showGeneration, true);
  assert.equal(component.renderVals().genDisabled, false);
  const queueAction = component.renderVals().songPeek.find(song => song.canRequest);
  assert.ok(queueAction, 'the manual queue action returns on the personal station');
  await queueAction.onGenerate();
  assert.deepEqual(requests, ['next-song']);
});

test('the queue action stays hidden without a model or while generation is stopped', () => {
  const { component, session } = radioView();
  component.state.engineReady = false;
  assert.equal(component.renderVals().songPeek[1].canRequest, false);
  component.state.engineReady = true;
  session.generationEnabled = false;
  assert.equal(component.renderVals().showGeneration, true, 'a user station keeps its Resume control');
  assert.equal(component.renderVals().songPeek[1].canRequest, false);
});

test('selecting a scenario keeps the sound cue without a particle burst', () => {
  const { component } = radioView();
  const sounds = [];
  component.setState = patch => Object.assign(component.state, patch);
  component.toastMsg = () => {};
  component.blip = on => sounds.push(on);
  component.burstAt = () => assert.fail('scenario selection must not emit confetti');
  component.applyScenario(1);
  assert.equal(component.state.scen, 1);
  assert.deepEqual(sounds, [true]);
});

test('switching a Sound DNA style on keeps the sound cue without a particle burst', () => {
  const { component } = radioView();
  const sounds = [];
  component.setState = patch => Object.assign(component.state, patch);
  component.blip = on => sounds.push(on);
  component.burstAt = () => assert.fail('Sound DNA must not emit confetti');
  const jazz = component.GENRES.findIndex(genre => genre.n === 'Jazz');
  component.toggleGenre(jazz);
  assert.ok(component.state.sel.Jazz > 0);
  assert.deepEqual(sounds, [true]);
});

test('dragging a style to 100% removes the other styles instead of leaving them at 0', () => {
  const { component } = radioView();
  component.setState = patch => Object.assign(component.state, patch);
  component.state.sel = { Pop: 35, Rock: 35, Country: 30 };
  component.state.dnaSlots = ['Pop', 'Rock', 'Country', null, null];
  component.setMixPercent('Country', 100);
  assert.deepEqual({ ...component.state.sel }, { Country: 100 });
  assert.deepEqual({ ...component.mixPercents() }, { Country: 100 });
});

test('opening the compact player and restoring the radio preserves playback and the station', () => {
  const { component, session } = radioView();
  component.setState = patch => Object.assign(component.state, patch);
  component.state.playing = true;
  component.openMiniPlayer();
  assert.equal(component.state.miniPlayer, true);
  assert.equal(component.state.macHidden, true);
  assert.equal(component.state.macMenuOpen, true);
  assert.equal(component.state.playing, true);
  assert.equal(component.stationSession(), session);
  assert.equal(component.renderVals().miniFrameClass, 'tray-frame compact-frame');
  component.macShow();
  assert.equal(component.state.miniPlayer, false);
  assert.equal(component.state.macHidden, false);
  assert.equal(component.state.macMenuOpen, false);
  assert.equal(component.state.playing, true);
});

test('the desktop mini-player command delegates to the native window without changing playback', () => {
  const { component, renderer } = radioView();
  let opened = 0;
  renderer.LvxDesktop = { openMiniPlayer: () => opened++ };
  component.state.playing = true;
  component.openMiniPlayer();
  assert.equal(opened, 1);
  assert.equal(component.state.playing, true);
  assert.equal(component.state.macHidden, false);
});

test('mini-player audio levels are forwarded only while visible and at most 30 times per second', () => {
  const { component, renderer } = radioView();
  const messages = [];
  renderer.LvxDesktop = { updateVisuals: visuals => messages.push(visuals) };
  component.dialTime = () => 3;
  component.levels.fill(.5);
  component.syncMiniVisuals(1000);
  assert.equal(messages.length, 0, 'a hidden panel receives no animation work');
  component.miniVisualsActive = true;
  component.syncMiniVisuals(1000);
  component.syncMiniVisuals(1010);
  component.syncMiniVisuals(1040);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].levels.length, 60);
  assert.ok(messages[0].levels.every(level => level === .5));
  assert.equal(messages[0].time, 3);
  component.miniVisualsActive = false;
  component.syncMiniVisuals(1100);
  assert.equal(messages.length, 2);
});

test('sharing On air uses its saved words and first seed even after editing Create', () => {
  const { component, session } = radioView();
  session.stationRecordId = 'my-station';
  const config = { mix: { Jazz: 100 }, energy: 25, bpm: 80, dark: 30, melody: true, mood: 'Piano, pioggia e città di notte', seed: 99 };
  Object.assign(component.state, { screen: 'air', describe: true, prompt: 'An unrelated Create draft', savedStations: [{ id: 'my-station', config, firstSeed: 7 }] });
  assert.deepEqual(JSON.parse(JSON.stringify(component.codeConfig())), { ...config, seed: 7 });
  assert.equal(component.shareVals().shareParams.find(row => row.label === 'WORDS').value, config.mood);
  component.state.screen = 'create';
  assert.equal(component.codeConfig().mood, 'An unrelated Create draft');
});

test('opening a shared station restores Describe it in words and its enabled state', () => {
  const { component } = radioView();
  component.setState = (patch, done) => { Object.assign(component.state, patch); done?.(); };
  component.toastMsg = () => {};
  component.applyCode({ mix: { Jazz: 100 }, energy: 25, bpm: 80, dark: 30, melody: true, scenario: 'Relax', mood: 'Rain ~ café 🌙', seed: 7 });
  assert.equal(component.state.prompt, 'Rain ~ café 🌙');
  assert.equal(component.state.describe, true);
  assert.equal(component.state.sharedSeed, 7);
  assert.equal(component.state.screen, 'create');
});

test('mini-player generation state follows the current station and toggles the existing API', async () => {
  const { component, session, api } = radioView();
  const changes = [];
  api.setGeneration = async enabled => { changes.push(enabled); };
  component.toastMsg = () => {};
  assert.equal(component.trayStateNow().generationAvailable, true);
  assert.equal(component.trayStateNow().generationEnabled, true);
  component.toggleGeneration();
  session.generationEnabled = false;
  assert.equal(component.trayStateNow().generationEnabled, false);
  component.toggleGeneration();
  assert.deepEqual(changes, [false, true]);
  session.lux = true;
  assert.equal(component.trayStateNow().generationAvailable, false);
  component.toggleGeneration();
  session.lux = false;
  component.state.engineReady = false;
  assert.equal(component.trayStateNow().generationAvailable, false);
  component.toggleGeneration();
  assert.deepEqual(changes, [false, true]);
});

const plain = value => JSON.parse(JSON.stringify(value));

function christmasView() {
  const view = radioView();
  const c = view.component;
  c.setState = (patch, done) => { Object.assign(c.state, typeof patch === 'function' ? patch(c.state) : patch); done?.(); };
  for (const method of ['toastMsg', 'initAudio', 'tickSnd', 'blip', 'syncNews', 'syncDj', 'signalChime', 'refreshCode']) c[method] = () => {};
  Object.assign(c.state, { setupRequired: false, setupOpen: false, screen: 'create', season: { christmas: { active: true } } });
  c.booted = true;
  c.stationSeed = 7;
  return view;
}

function seasonSnapshot(active) {
  return { stations: [], tracks: [], stationId: null, season: { christmas: { active, endsAt: '2026-12-26T00:00:00.000Z' } } };
}

test('Christmas scenario resets all fixed controls while keeping the vocal choice', () => {
  for (const instrumental of [false, true]) {
    const { component: c } = christmasView();
    Object.assign(c.state, { instrumental, describe: true, prompt: 'Other words', dark: 90, voice: false, flavors: ['metal-fire'], hint: 'Rock', bpmShift: 12, stationLabel: 'Other name', custom: true });
    c.applyScenario(9);
    assert.equal(c.state.scen, 9); assert.equal(c.state.curS, 9);
    assert.deepEqual(plain(c.state.sel), { Pop: 60, 'R&B': 25, Jazz: 15 });
    assert.equal(c.state.energy, 65); assert.equal(c.bpm(), 120);
    assert.equal(c.state.dark, 20); assert.equal(c.state.voice, true);
    assert.deepEqual(plain(c.state.flavors), []); assert.equal(c.state.hint, undefined);
    assert.equal(c.state.describe, false); assert.equal(c.state.custom, false);
    assert.equal(c.state.instrumental, instrumental); assert.equal(c.state.stationLabel, '');
    assert.equal(c.state.prompt, LvxChristmas.CHRISTMAS.tag);
    assert.equal(c.baseName(), instrumental ? LvxChristmas.CHRISTMAS.stInstrumental : LvxChristmas.CHRISTMAS.st);
  }
});

test('Christmas ignores DNA, energy, word, name and tuning edits while vocals remain live', () => {
  const { component: c } = christmasView(); c.applyScenario(9);
  const before = plain(c.generationSnapshot());
  const view = c.renderVals();
  c.toggleGenre(0); c.setMixPercent('Jazz', 100); c.setEnergy(99);
  c.wheelDown({}); c.enDown({});
  c.macKnobKey('genre', { key: 'ArrowRight', preventDefault() {} });
  c.macKnobKey('energy', { key: 'ArrowUp', preventDefault() {} });
  view.onEnergy({ target: { value: 99 } }); view.onPrompt({ target: { value: 'Leaked words' } });
  view.onStationLabel({ target: { value: 'Leaked name' } }); view.toggleWords();
  c.onGameAnswer({ type: 'color', delta: 20 });
  assert.deepEqual(plain(c.generationSnapshot()), before);
  assert.equal(c.state.describe, false); assert.equal(c.state.stationLabel, '');
  assert.ok(c.dnaPanelRows().every(row => row.disabled));
  assert.equal(c.wDown, undefined); assert.equal(c.eDown, undefined);
  c.toggleVocals();
  assert.equal(c.state.instrumental, true);
  assert.equal(c.baseName(), LvxChristmas.CHRISTMAS.stInstrumental);
  c.applyScenario(1); c.setEnergy(60); c.toggleGenre(0);
  assert.equal(c.state.energy, 60); assert.ok(c.state.sel.Pop > 0);
});

test('Christmas generation and station identity always come from the shared canonical definition', () => {
  const { component: c } = christmasView(); c.applyScenario(9);
  for (const instrumental of [false, true]) {
    Object.assign(c.state, { instrumental, sel: { Metal: 100 }, energy: 99, dark: 99, voice: false, describe: true, prompt: 'Leaked words', flavors: ['metal-fire'], hint: 'Rock', stationLabel: 'Leaked name' });
    assert.deepEqual(plain(c.generationSnapshot()), LvxChristmas.canonicalChristmas({ seed: 7, instrumental }));
    assert.deepEqual(plain(c.stationIdentity()), { name: instrumental ? LvxChristmas.CHRISTMAS.stInstrumental : LvxChristmas.CHRISTMAS.st, quote: LvxChristmas.CHRISTMAS.tag });
  }
});

test('Tune in on Christmas prepares directly without opening questions or resetting the recipe', () => {
  const { component: c, api } = christmasView(); c.applyScenario(9);
  const prepared = []; api.prepare = async (config, identity) => { prepared.push({ config: plain(config), identity: plain(identity) }); };
  c.state.sharedSeed = 123;
  c.accendi();
  assert.equal(prepared.length, 1); assert.equal(c.state.screen, 'air');
  assert.deepEqual(prepared[0].config, LvxChristmas.canonicalChristmas({ seed: 123 }));
  assert.equal(c.askBackup, undefined);
});

test('saved Christmas stations and codes restore after cutoff with their mode and seed intact', () => {
  const { component: c } = christmasView(); c.state.season.christmas.active = false;
  const config = LvxChristmas.canonicalChristmas({ seed: 123, instrumental: true });
  c.restoreSettings(config);
  assert.equal(c.state.scen, 9); assert.equal(c.isXmas(), true); assert.equal(c.xmasFestive(), false);
  assert.equal(c.bpm(), 120); assert.equal(c.state.describe, false);
  c.applyCode(config);
  assert.equal(c.state.scen, 9); assert.equal(c.state.sharedSeed, 123);
  assert.deepEqual(plain(c.generationSnapshot()), config);
  assert.doesNotThrow(() => c.renderVals());
});

test('a tampered Christmas code is refused before canonical draft generation can hide the edited DNA', () => {
  const { component: c } = christmasView();
  assert.throws(() => c.applyCode({ ...LvxChristmas.canonicalChristmas({ seed: 7 }), mix: { Pop: 100 } }), /Christmas has a fixed sound/);
  assert.equal(c.state.scen, 0);
});

test('season snapshots preserve the nine-scenario dial and an existing ordinary scenario', () => {
  const { component: c } = christmasView(); c.state.season.christmas.active = false;
  c.applyScenario(8); assert.equal(c.curScIdx(), 8);
  c.applySnapshot(seasonSnapshot(true)); assert.equal(c.state.scen, 8); assert.equal(c.curScIdx(), 8);
  c.applySnapshot(seasonSnapshot(false)); assert.equal(c.state.scen, 8); assert.equal(c.curScIdx(), 8);
});

test('the server cutoff restores the previous draft scenario and preserves on-air playback', () => {
  const { component: c, session } = christmasView();
  c.applyScenario(1); c.applyScenario(9);
  c.state.playing = true; c.state.hasPlayed = true;
  c.applySnapshot(seasonSnapshot(false));
  assert.equal(c.state.season.christmas.active, false);
  assert.equal(c.state.scen, 1); assert.equal(c.state.playing, true); assert.equal(c.stationSession(), session);
  assert.equal(c.selectableScenarios().length, 9);
  assert.doesNotThrow(() => c.renderVals());
});

test('cutoff waits for a draft pointer drag to end before leaving Christmas', () => {
  for (const [field, release] of [['sDown', 'scUp'], ['wDown', 'wheelUp'], ['eDown', 'enUp']]) {
    const { component: c } = christmasView(); c.applyScenario(2); c.applyScenario(9); c[field] = true;
    c.applySnapshot(seasonSnapshot(false));
    assert.equal(c.state.scen, 9, field); assert.equal(c.xmasFestive(), false);
    c[release]();
    assert.equal(c.state.scen, 2, field); assert.equal(c.selectableScenarios().length, 9);
  }
});

test('cutoff while On air does not change a saved Christmas station or its generation config', () => {
  const { component: c } = christmasView(); c.applyScenario(9); c.state.screen = 'air';
  const before = plain(c.generationSnapshot()); c.applySnapshot(seasonSnapshot(false));
  assert.equal(c.state.scen, 9); assert.deepEqual(plain(c.generationSnapshot()), before);
});

test('Create starts in season with XMAS off and preserves the selected ordinary scenario on later visits', () => {
  const { component: c } = christmasView(); c.state.screen = 'air';
  c.applySnapshot(seasonSnapshot(true));
  c.renderVals().toCreate();
  assert.equal(c.state.scen, 0);
  assert.equal(c.isXmas(), false);
  assert.equal(c.renderVals().xmasSwitchVisible, true);
  assert.equal(c.renderVals().xmasSwitchClass, 'off');
  c.applyScenario(1); c.state.screen = 'air'; c.renderVals().toCreate();
  assert.equal(c.state.scen, 1);
  assert.equal(christmasView().component.isXmas(), false);
});

test('a late season snapshot keeps XMAS off while loaded Christmas station and code state stay on', () => {
  const { component: c } = christmasView();
  delete c.state.season; c.renderVals().toCreate();
  c.applySnapshot(seasonSnapshot(true));
  assert.equal(c.state.scen, 0);
  assert.equal(c.isXmas(), false);
  for (const load of ['restoreSettings', 'applyCode']) {
    const config = LvxChristmas.canonicalChristmas({ seed: 123, instrumental: true });
    c[load](config); const before = plain(c.generationSnapshot());
    c.state.screen = 'air'; c.renderVals().toCreate();
    c.syncChristmasCreate();
    assert.equal(c.isXmas(), true, load);
    assert.deepEqual(plain(c.generationSnapshot()), before);
    assert.equal(c.state.instrumental, true);
  }
});

test('the wheel always has nine scenarios and the seasonal switch restores the previous scenario', () => {
  const { component: c } = christmasView();
  c.applyScenario(8);
  assert.equal(c.selectableScenarios().length, 9);
  assert.equal(c.renderVals().xmasSwitchVisible, true);
  c.renderVals().toggleChristmas();
  assert.equal(c.isXmas(), true);
  assert.equal(c.previousScenario, 8);
  assert.equal(c.selectableScenarios().length, 9);
  assert.equal(c.renderVals().xmasSwitchClass, 'on');
  assert.equal(c.renderVals().xmasControlTabIndex, -1);
  assert.match(c.renderVals().macFooter, /^9 SCENARIOS/);
  c.macKnobKey('scenario', { key: 'ArrowRight', preventDefault() {} });
  c.scDown({});
  assert.equal(c.isXmas(), true, 'the resting wheel cannot leave Christmas');
  assert.equal(c.sDown, undefined);
  c.renderVals().toggleChristmas();
  assert.equal(c.state.scen, 8);
  assert.equal(c.curScIdx(), 8);
  assert.equal(c.renderVals().xmasSwitchClass, 'off');
  assert.equal(c.renderVals().scCode, '09/09 · ODYSSEY');
  c.macKnobKey('scenario', { key: 'ArrowRight', preventDefault() {} });
  assert.equal(c.state.scen, 0);
  c.macKnobKey('scenario', { key: 'ArrowLeft', preventDefault() {} });
  assert.equal(c.state.scen, 8);
  c.state.season.christmas.active = false;
  assert.equal(c.renderVals().xmasSwitchVisible, false);
  c.toggleChristmas(); assert.equal(c.state.scen, 8);
  assert.equal(c.selectableScenarios().length, 9);
});

test('after the season a saved Christmas draft still shows the switch, and the switch leaves Christmas', () => {
  const { component: c } = christmasView();
  c.applyScenario(1); c.applyScenario(9);
  c.state.screen = 'air'; // the cutoff keeps a saved Christmas station on air
  c.applySnapshot(seasonSnapshot(false));
  assert.equal(c.isXmas(), true);
  assert.equal(c.renderVals().xmasSwitchVisible, true, 'the listener is not stuck on Christmas');
  c.state.screen = 'create';
  c.renderVals().toggleChristmas();
  assert.equal(c.state.scen, 1); assert.equal(c.isXmas(), false);
  assert.equal(c.state.season.christmas.active, false);
  assert.equal(c.renderVals().xmasSwitchVisible, false);
  c.renderVals().toggleChristmas();
  assert.equal(c.state.scen, 1, 'an inactive season cannot switch Christmas on');
});

test('Christmas accents apply only to Create and the switch is safe before the season arrives', () => {
  const { component: c } = christmasView();
  const ordinary = c.renderVals();
  assert.doesNotMatch(ordinary.macWindowClass, /xmas-on/);
  c.toggleChristmas();
  assert.match(c.renderVals().macWindowClass, /xmas-on/);
  c.state.screen = 'air';
  assert.doesNotMatch(c.renderVals().macWindowClass, /xmas-on/);
  c.toggleChristmas();
  delete c.state.season;
  assert.equal(c.renderVals().xmasSwitchVisible, false);
  assert.doesNotThrow(() => c.toggleChristmas());
  assert.equal(c.isXmas(), false);
});

test('Christmas DJ inference uses the saved config and keeps renderVals safe before season arrives', () => {
  const { component: c } = christmasView(); delete c.state.season;
  assert.equal(c.djStyleFor({ config: LvxChristmas.canonicalChristmas() }), 'christmas');
  assert.doesNotThrow(() => c.renderVals());
  c.restoreSettings(LvxChristmas.canonicalChristmas()); assert.doesNotThrow(() => c.renderVals());
});

test('Christmas decor bindings use shared seal and quote copy and keep saved stations sealed after cutoff', () => {
  const { component: c } = christmasView(); c.applyScenario(9);
  const view = c.renderVals();
  assert.equal(view.isChristmas, true); assert.equal(view.notChristmas, false);
  assert.equal(view.xmasFrozenClass, 'xmas-frozen'); assert.equal(view.xmasControlTabIndex, -1);
  assert.equal(view.xmasSealRib, LvxChristmas.CHRISTMAS.seal.rib);
  assert.equal(view.xmasSealBig, LvxChristmas.CHRISTMAS.seal.big);
  assert.equal(view.xmasSealSmall, LvxChristmas.CHRISTMAS.seal.small);
  assert.equal(view.xmasSealSignature, LvxChristmas.CHRISTMAS.seal.signature);
  assert.equal(view.xmasSealSignature, 'Santa Claus');
  assert.equal(view.xmasQuote, LvxChristmas.CHRISTMAS.tag);
  assert.equal(view.xmasQuoteFooter, 'A FAMILY STATION · UNTIL 25 DECEMBER');
  assert.equal(view.xmasSnowHidden, false);
  c.state.season.christmas.active = false;
  const saved = c.renderVals();
  assert.equal(saved.isChristmas, true); assert.equal(saved.xmasFrozenClass, 'xmas-frozen');
  assert.equal(saved.xmasQuoteFooter, 'A FAMILY STATION'); assert.equal(saved.xmasSnowHidden, true);
  c.applyScenario(1);
  assert.equal(c.renderVals().xmasFrozenClass, ''); assert.equal(c.renderVals().xmasControlTabIndex, 0);
});

test('Create snow follows screen, native visibility and menu-only state and is destroyed on leaving Christmas', () => {
  const { component: c, renderer } = christmasView();
  const pauses = [];
  let starts = 0, destroys = 0;
  renderer.LvxChristmasDecor = {
    startSnow: () => { starts++; return { setPaused: value => pauses.push(value), destroy: () => destroys++ }; },
    hollySvg: () => '<svg class="holly"></svg>',
  };
  const holly = { innerHTML: '' }, flake = { innerHTML: '' };
  renderer.LvxChristmasDecor.snowflakeSvg = () => '<svg class="snowflake"></svg>';
  c.christmasSnowRef.current = {}; c.christmasFlakeRef.current = flake; c.christmasHollyRef.current = holly;
  c.applyScenario(9); c.syncChristmasDecor();
  assert.equal(c.renderVals().curName, 'Pop', 'the frozen dial shows the fixed leading genre without easing through other styles');
  assert.equal(starts, 1); assert.equal(pauses.at(-1), false);
  assert.equal(flake.innerHTML, '<svg class="snowflake"></svg>');
  assert.equal(holly.innerHTML, '<svg class="holly"></svg>');
  c.syncChristmasDecor(); assert.equal(starts, 1);
  c.tick = () => {};
  c.setWindowVisible(false); assert.equal(pauses.at(-1), true);
  c.setWindowVisible(true); assert.equal(pauses.at(-1), false);
  c.state.macHidden = true; c.syncChristmasDecor(); assert.equal(pauses.at(-1), true);
  c.state.macHidden = false; c.state.miniPlayer = true; c.syncChristmasDecor(); assert.equal(pauses.at(-1), true);
  c.state.miniPlayer = false; c.state.screen = 'air'; c.syncChristmasDecor(); assert.equal(pauses.at(-1), true);
  c.state.screen = 'create'; c.syncChristmasDecor(); assert.equal(pauses.at(-1), false);
  c.state.season.christmas.active = false; c.syncChristmasDecor();
  assert.equal(pauses.at(-1), true);
  c.applyScenario(1); c.syncChristmasDecor(); assert.equal(destroys, 1);
  c.syncChristmasDecor(); assert.equal(destroys, 1);
});

test('the mini generation dial receives the same action, hints and progress as On air', () => {
  const { component, session } = radioView();
  component.state.gpu = 42;
  component.trackProgress = () => 37;
  session.tracks.push({ id:'composing', status:'generating', generation:{mix:{Jazz:100}} });
  const view = component.renderVals(), mini = component.trayStateNow().generation;
  assert.equal(mini.action,view.generationAction);
  assert.equal(mini.caption,view.generationCaption);
  assert.equal(mini.tip,view.genTip);
  assert.equal(mini.progress,37);
  assert.equal(mini.active,true);
  assert.equal(mini.gpu,view.gpuLabel);
  component.state.engineReady = false;
  assert.equal(component.trayStateNow().generation.visible,true,'a personal station keeps the same disabled control when its model is missing');
  assert.equal(component.trayStateNow().generation.disabled,true);
  assert.equal(component.trayStateNow().generation.tip,component.renderVals().genTip);
  session.lux = true;
  assert.equal(component.trayStateNow().generation.visible,false);
});

test('the off XMAS key breathes only opacity around a fixed shadow and stays static with reduced motion', async () => {
  const css = await readFile(new URL('../src/ui/assets/christmas.css', import.meta.url), 'utf8');
  assert.match(css, /\.xmas-btn\.off \.xmas-key::after\s*\{[^}]*box-shadow:\s*0 0 14px 4px rgba\(255,120,104,\.7\), 0 0 0 1px rgba\(255,120,104,\.45\)/);
  assert.match(css, /animation:\s*xmas-key-breathe 2\.8s ease-in-out infinite alternate/);
  const frames = css.match(/@keyframes xmas-key-breathe\s*\{\s*from\s*\{([^}]*)\}\s*to\s*\{([^}]*)\}/);
  assert.ok(frames);
  assert.equal(frames[1].trim(), 'opacity:.2;');
  assert.equal(frames[2].trim(), 'opacity:.95;');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.xmas-btn\.off \.xmas-key::after\s*\{[^}]*animation:none;[^}]*opacity:\.45;/);
});

test('the update notice follows SSE on On air and Create and Later dismisses exactly that version', async () => {
  const { component: c, api } = christmasView();
  const calls = [];
  api.post = async (path, body) => { calls.push({ path, body }); return null; };
  const update = { available: true, version: '0.2.9', current: '0.2.4', url: 'https://github.com/lvxworld/lvx-in-radio/releases/tag/v0.2.9' };
  c.applySnapshot({ stations: [], tracks: [], stationId: null, update });
  for (const screen of ['air', 'create']) {
    c.state.screen = screen;
    const view = c.renderVals();
    assert.equal(view.updateOpen, true);
    assert.equal(view.updateVersion, update.version);
    assert.equal(view.updateCurrent, update.current);
    assert.equal(view.updateUrl, update.url);
  }
  await c.renderVals().updateLater();
  assert.deepEqual(plain(calls), [{ path: '/api/update/dismiss', body: { version: '0.2.9' } }]);
  assert.equal(c.renderVals().updateOpen, false);
});

test('update dismissal errors are silent and a late dismissal cannot hide a newer notice', async () => {
  const { component: c, api } = christmasView();
  c.state.update = { available: true, version: '0.2.9', current: '0.2.4', url: 'https://github.com/lvxworld/lvx-in-radio/releases/tag/v0.2.9' };
  let toasts = 0; c.toastMsg = () => toasts++;
  api.post = async () => { throw new Error('offline'); };
  await assert.doesNotReject(c.renderVals().updateLater());
  assert.equal(toasts, 0); assert.equal(c.renderVals().updateOpen, true);
  let finish;
  api.post = () => new Promise(resolve => { finish = resolve; });
  const dismiss = c.renderVals().updateLater();
  c.applySnapshot({ stations: [], tracks: [], stationId: null, update: { ...c.state.update, version: '0.2.10' } });
  finish(null); await dismiss;
  assert.equal(c.renderVals().updateOpen, true); assert.equal(c.renderVals().updateVersion, '0.2.10');
});

test('the radio client accepts a successful HTTP 204 without trying to parse an empty JSON body', async () => {
  const client = await readFile(new URL('../src/ui/assets/radio-client.js', import.meta.url), 'utf8');
  const context = vm.createContext({ window: {}, fetch: async () => ({ ok: true, status: 204, json: () => { throw new Error('empty body'); } }) });
  vm.runInContext(client, context);
  assert.equal(await context.window.LvxRadio.post('/api/update/dismiss', { version: '0.2.9' }), null);
});
