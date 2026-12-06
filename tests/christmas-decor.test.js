import assert from 'node:assert/strict';
import test from 'node:test';

import { hollySvg, snowflakeSvg, startSnow } from '../src/ui/assets/christmas-decor.js';

/** A DOM just big enough for the decor module, with frames counted by hand. */
function fakeDom({ hidden = false, reducedMotion = false, width = 900, height = 600 } = {}) {
  const frames = new Map();
  const listeners = new Map();
  const drawn = [];
  const arcs = [];
  let nextId = 1;
  let disconnects = 0;
  let resizeObserver = null;

  const context = {
    clearRect: () => drawn.push(1),
    setTransform() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    beginPath() {},
    arc: (x) => arcs.push(x),
    fill() {},
    fillStyle: '',
  };
  const canvas = {
    clientWidth: width,
    clientHeight: height,
    width: 0,
    height: 0,
    getContext: () => context,
  };

  const document = {
    hidden,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
  };

  globalThis.document = document;
  globalThis.devicePixelRatio = 2;
  globalThis.matchMedia = () => ({ matches: reducedMotion });
  globalThis.requestAnimationFrame = (fn) => {
    const id = nextId++;
    frames.set(id, fn);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.ResizeObserver = class {
    constructor(callback) {
      resizeObserver = callback;
    }
    observe() {}
    disconnect() {
      disconnects += 1;
    }
  };

  let clock = 0;
  return {
    canvas,
    frames,
    drawn,
    arcs,
    get disconnects() {
      return disconnects;
    },
    hide(value) {
      document.hidden = value;
      listeners.get('visibilitychange')?.();
    },
    resize(nextWidth, nextHeight) {
      canvas.clientWidth = nextWidth;
      canvas.clientHeight = nextHeight;
      resizeObserver?.();
    },
    /** Runs every pending frame once, so tests can count what the loop asks for. */
    flush() {
      const pending = [...frames];
      frames.clear();
      for (const fn of pending.map(([, request]) => request)) {
        clock += 1000;
        fn(clock);
      }
      return pending.length;
    },
  };
}

test('snow requests no frame while hidden, paused or destroyed, and resumes when visible again', () => {
  const dom = fakeDom();
  const snow = startSnow(dom.canvas);
  assert.equal(dom.frames.size, 1, 'visible canvas starts its loop');

  dom.hide(true);
  assert.equal(dom.frames.size, 0, 'hidden document requests no frames');

  dom.hide(false);
  assert.equal(dom.frames.size, 1, 'becoming visible resumes the loop');

  snow.setPaused(true);
  assert.equal(dom.frames.size, 0, 'paused snow requests no frames');

  dom.hide(false);
  assert.equal(dom.frames.size, 0, 'a visibility change does not restart paused snow');

  snow.setPaused(false);
  assert.equal(dom.frames.size, 1, 'unpausing resumes the loop');

  snow.destroy();
  assert.equal(dom.frames.size, 0, 'destroy cancels the pending frame');
  assert.equal(dom.disconnects, 1, 'destroy disconnects the resize observer');

  dom.hide(true);
  dom.hide(false);
  assert.equal(dom.frames.size, 0, 'no frames after destroy');
});

test('reduced motion draws one still frame and then requests none', () => {
  const dom = fakeDom({ reducedMotion: true });
  const snow = startSnow(dom.canvas);
  assert.equal(dom.frames.size, 1);

  dom.flush();
  assert.equal(dom.drawn.length, 1, 'one still frame is drawn');
  assert.equal(dom.frames.size, 0, 'no frame is requested after the still frame');

  dom.hide(true);
  dom.hide(false);
  assert.equal(dom.frames.size, 0, 'visibility changes do not restart a reduced-motion snow');
  snow.destroy();
});

test('snow caps the frame rate at 30 fps', () => {
  const dom = fakeDom();
  startSnow(dom.canvas);
  const next = () => {
    const [id, request] = [...dom.frames][0];
    dom.frames.delete(id);
    return request;
  };

  next()(10);
  assert.equal(dom.drawn.length, 1, 'the first frame paints at once');
  next()(20);
  assert.equal(dom.drawn.length, 1, 'a frame inside the 33 ms budget only reschedules');
  assert.equal(dom.frames.size, 1);
  next()(50);
  assert.equal(dom.drawn.length, 2, 'the next frame after the budget paints');
});

test('snowflakeSvg has six ivory arms, two branch pairs per arm and six glowing red tips', () => {
  const dom = fakeDom();
  const svg = snowflakeSvg();
  assert.match(svg, /^<svg [^>]*viewBox="0 0 320 320"/);
  assert.equal((svg.match(/<line /g) || []).length, 30);
  assert.equal((svg.match(/stroke="#f3ead9"/g) || []).length, 30);
  assert.equal((svg.match(/<circle /g) || []).length, 6);
  assert.equal((svg.match(/drop-shadow/g) || []).length, 6);
  assert.match(svg, /<polygon [^>]*stroke="#e0574b"/);
  assert.doesNotMatch(svg, /<text|<animate|<image/);
  assert.equal(dom.frames.size, 0, 'the snowflake schedules no animation');
});

test('snow spreads across a canvas that had no size when it started', () => {
  const dom = fakeDom({ width: 0, height: 0 });
  const snow = startSnow(dom.canvas);
  assert.equal(dom.frames.size, 1, 'a zero-sized canvas still starts its loop');

  dom.flush();
  assert.ok(dom.arcs.length > 0, 'the first frame draws on the zero-sized canvas');

  dom.arcs.length = 0;
  dom.resize(800, 600);
  dom.flush();
  const flakeX = dom.arcs.slice(7);
  assert.equal(flakeX.length, 110, 'every flake is painted after the resize');
  assert.ok(Math.max(...flakeX) - Math.min(...flakeX) > 480, 'flakes spread across the width instead of a stripe');
  assert.ok(flakeX.some((x) => x > 400) && flakeX.some((x) => x < 400), 'flakes fall on both halves');

  snow.destroy();
});

test('hollySvg is one self-contained svg with prefixed gradient ids', () => {
  const svg = hollySvg();
  assert.match(svg, /^<svg [^>]*viewBox="0 0 64 44"/);
  assert.match(svg, /id="xmas-berry"/);
  assert.match(svg, /id="xmas-leaf"/);
  assert.match(svg, /url\(#xmas-leaf\)/);
  assert.doesNotMatch(svg, /<use/);
});
