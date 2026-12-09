import { canonicalChristmas, isChristmas, sameChristmasDna } from '../ui/assets/christmas.js';
import { assertInstrumental } from './style.js';

/** Enforces the fixed recipe while retaining the listener's seed and vocal mode. */
export function lockChristmas(config) {
  if (!isChristmas(config)) return config;
  if (!sameChristmasDna(config)) throw new TypeError('Christmas has a fixed sound');
  // Checked before canonicalizing, which would turn any truthy value into the sung default.
  assertInstrumental(config.instrumental);
  return canonicalChristmas({ seed: config.seed, instrumental: config.instrumental });
}
