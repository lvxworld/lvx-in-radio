/**
 * Christmas decorations for Create: the owner's Santa hat on the scenario dial,
 * the seal's silver holly, and a light snow canvas behind the window.
 */

const NS = 'http://www.w3.org/2000/svg';
const HAT_SRC = new URL('./christmas/santa-hat.png', import.meta.url).href;
const FLAKES = 110;
const BOKEH = 7;
const FRAME_MS = 1000 / 30;
const TAU = Math.PI * 2;

/** One hat image, centred on (x, y). A second call replaces the first. */
export function mountSantaHat(svg, { x, y, width, rotate = 0 }) {
  unmountSantaHat(svg);
  const half = width / 2;
  const image = document.createElementNS(NS, 'image');
  image.setAttribute('href', HAT_SRC);
  image.setAttribute('x', -half);
  image.setAttribute('y', -half);
  image.setAttribute('width', width);
  image.setAttribute('height', width);
  image.setAttribute('transform', `translate(${x} ${y}) rotate(${rotate})`);
  image.setAttribute('style', 'filter:drop-shadow(0 6px 9px rgba(0,0,0,.65))');
  image.setAttribute('data-xmas-hat', '');
  svg.appendChild(image);
}

export function unmountSantaHat(svg) {
  for (const hat of svg.querySelectorAll('[data-xmas-hat]')) hat.remove();
}

/** The seal's three-leaf silver holly, gradients included so it stands alone. */
export function hollySvg() {
  return `<svg class="holly" viewBox="0 0 64 44" aria-hidden="true">
<defs>
<radialGradient id="xmas-berry" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#e86a72"/><stop offset=".45" stop-color="#a3121f"/><stop offset="1" stop-color="#4a060c"/></radialGradient>
<linearGradient id="xmas-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8e8e92"/><stop offset=".45" stop-color="#4a4a4f"/><stop offset="1" stop-color="#232326"/></linearGradient>
</defs>
<path d="M31 24 C 30 16, 33 8, 40 1 C 40 5, 43 7, 47 7 C 45 10, 46 13, 49 15 C 45 16, 43 18, 43 22 C 39 21, 35 22, 31 24 Z" fill="url(#xmas-leaf)" stroke="#d6d6d8" stroke-width=".9" stroke-linejoin="round"/>
<path d="M32 23 C 36 16, 40 9, 45 4" stroke="#e2e2e4" stroke-opacity=".55" stroke-width=".9" fill="none"/>
<path d="M30 26 C 22 14, 10 12, 2 16 C 6 18, 6 22, 3 25 C 8 25, 10 28, 9 32 C 14 29, 18 31, 20 34 C 22 30, 27 29, 30 26 Z" fill="url(#xmas-leaf)" stroke="#d6d6d8" stroke-width=".9" stroke-linejoin="round"/>
<path d="M30 26 C 18 24, 9 21, 3 17" stroke="#e2e2e4" stroke-opacity=".55" stroke-width=".9" fill="none"/>
<path d="M32 25 C 40 12, 52 9, 62 12 C 58 15, 59 19, 62 22 C 57 23, 55 26, 57 30 C 52 28, 48 30, 46 33 C 44 29, 37 28, 32 25 Z" fill="url(#xmas-leaf)" stroke="#d6d6d8" stroke-width=".9" stroke-linejoin="round"/>
<path d="M32 25 C 44 21, 53 17, 61 13" stroke="#e2e2e4" stroke-opacity=".55" stroke-width=".9" fill="none"/>
<circle cx="28" cy="29" r="5" fill="url(#xmas-berry)"/><circle cx="35" cy="31" r="5" fill="url(#xmas-berry)"/><circle cx="31" cy="23.5" r="4.6" fill="url(#xmas-berry)"/>
<circle cx="26.6" cy="27.4" r="1.2" fill="#fff" opacity=".8"/><circle cx="33.6" cy="29.4" r="1.2" fill="#fff" opacity=".8"/><circle cx="29.8" cy="22" r="1.1" fill="#fff" opacity=".8"/>
</svg>`;
}

/**
 * Light snow on a canvas behind the window. Frames run only while the document is
 * visible and the caller keeps it unpaused; reduced motion draws one still frame.
 */
export function startSnow(canvas, { reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
  const context = canvas.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let width = 0;
  let height = 0;

  /* A canvas that starts hidden has no size yet: spread the snow once it has one. */
  function spread() {
    for (const dot of [...flakes, ...bokeh]) {
      dot.x = Math.random() * width;
      dot.y = Math.random() * height;
    }
  }

  function fit() {
    const wasEmpty = width === 0 || height === 0;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (wasEmpty && width > 0 && height > 0) spread();
  }

  const flakes = Array.from({ length: FLAKES }, () => {
    const depth = Math.random();
    return {
      x: 0,
      y: 0,
      depth,
      radius: 0.6 + depth * 2.2,
      speed: 0.12 + depth * 0.55,
      phase: Math.random() * TAU,
      alpha: 0.18 + depth * 0.5,
    };
  });
  const bokeh = Array.from({ length: BOKEH }, () => ({
    x: 0,
    y: 0,
    radius: 5 + Math.random() * 7,
    speed: 0.08 + Math.random() * 0.12,
    phase: Math.random() * TAU,
  }));
  fit();

  let frame = 0;
  let paused = false;
  let destroyed = false;
  let staticDone = false;
  let lastDraw = -Infinity;

  const paint = (now) => {
    context.clearRect(0, 0, width, height);
    for (const dot of bokeh) {
      dot.y += dot.speed;
      dot.x += Math.sin(now / 3000 + dot.phase) * 0.15;
      if (dot.y > height + 20) {
        dot.y = -20;
        dot.x = Math.random() * width;
      }
      const glow = context.createRadialGradient(dot.x, dot.y, 0, dot.x, dot.y, dot.radius);
      glow.addColorStop(0, 'rgba(255,246,232,.10)');
      glow.addColorStop(1, 'rgba(255,246,232,0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(dot.x, dot.y, dot.radius, 0, TAU);
      context.fill();
    }
    for (const flake of flakes) {
      flake.y += flake.speed;
      flake.x += Math.sin(now / 1800 + flake.phase) * 0.25 * flake.depth;
      if (flake.y > height + 4) {
        flake.y = -4;
        flake.x = Math.random() * width;
      }
      context.fillStyle = `rgba(255,248,236,${flake.alpha})`;
      context.beginPath();
      context.arc(flake.x, flake.y, flake.radius, 0, TAU);
      context.fill();
    }
  };

  const draw = (now) => {
    frame = 0;
    if (destroyed || paused || document.hidden || staticDone) return;
    if (now - lastDraw < FRAME_MS) {
      frame = requestAnimationFrame(draw);
      return;
    }
    lastDraw = now;
    paint(now);
    if (reducedMotion) {
      staticDone = true;
      return;
    }
    frame = requestAnimationFrame(draw);
  };

  const syncLoop = () => {
    const active = !destroyed && !paused && !document.hidden && !staticDone;
    if (!active) {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      return;
    }
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const resizeObserver = new ResizeObserver(() => {
    fit();
    lastDraw = -Infinity;
    if (reducedMotion) paint(performance.now());
    else syncLoop();
  });
  resizeObserver.observe(canvas);
  document.addEventListener('visibilitychange', syncLoop);
  syncLoop();

  return {
    setPaused(value) {
      paused = value === true;
      syncLoop();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      frame = 0;
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', syncLoop);
    },
  };
}
