import { canonicalChristmas, isChristmas, sameChristmasDna } from '../ui/assets/christmas.js';

/** Enforces the fixed recipe while retaining the listener's seed and vocal mode. */
export function lockChristmas(config) {
  if (!isChristmas(config)) return config;
  if (!sameChristmasDna(config)) throw new TypeError('Christmas has a fixed sound');
  if (config.instrumental !== undefined && typeof config.instrumental !== 'boolean') {
    throw new TypeError('Instrumental must be on or off');
  }
  return canonicalChristmas({ seed: config.seed, instrumental: config.instrumental });
}
