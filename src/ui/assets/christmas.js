export const CHRISTMAS_SCENARIO = 'Christmas';

export const CHRISTMAS = {
  n: CHRISTMAS_SCENARIO,
  code: 'XMAS',
  c: '#c8443c',
  g: { Jazz: 45, Pop: 35, Classical: 20 },
  e: 45,
  bpm: 100,
  dark: 20,
  melody: true,
  st: 'Snow Globe',
  stInstrumental: 'Snow Globe Instrumental',
  tag: 'Lights on the tree, cocoa in hand, everyone singing along.',
  energyLabel: 'Cozy and bright',
  seal: {
    rib: 'SET FOR CHRISTMAS',
    big: 'The sound is ready',
    small: 'Warm swing, piano and bells for the whole family. Just tune in.',
  },
};

export const CHRISTMAS_STYLE_SUNG = 'English, instrumental, Christmas swing pop, 100 BPM, piano, warm upright bass, brushed drums, gentle strings, light sleigh bells, clear gentle lead vocal, joyful, cozy, playful, memorable melodic lead, gentle uplifting build, resolved outro, warm live band mix';
export const CHRISTMAS_STYLE_INSTRUMENTAL = 'instrumental, Christmas swing pop, 100 BPM, piano, warm upright bass, brushed drums, gentle strings, light sleigh bells, joyful, cozy, playful, memorable instrumental melody, gentle uplifting build, resolved outro, warm live band mix';

export function isChristmas(config) {
  return config?.scenario === CHRISTMAS_SCENARIO;
}

export function canonicalChristmas({ seed, instrumental } = {}) {
  return {
    mix: { ...CHRISTMAS.g },
    energy: CHRISTMAS.e,
    bpm: CHRISTMAS.bpm,
    dark: CHRISTMAS.dark,
    melody: CHRISTMAS.melody,
    scenario: CHRISTMAS_SCENARIO,
    mood: '',
    flavors: [],
    ...(instrumental ? { instrumental: true } : {}),
    ...(seed !== undefined ? { seed } : {}),
  };
}

/** Seed and vocal mode are listener choices; all sound controls stay fixed. */
export function sameChristmasDna(config) {
  if (!config) return false;
  const canonical = canonicalChristmas();
  return Object.keys(config.mix ?? {}).length === Object.keys(canonical.mix).length
    && Object.entries(canonical.mix).every(([genre, weight]) => config.mix?.[genre] === weight)
    && ['energy', 'bpm', 'dark', 'melody', 'mood'].every((key) => config[key] === canonical[key])
    && Array.isArray(config.flavors) && config.flavors.length === 0
    && (config.hint === undefined || config.hint === '');
}

// Titles are picked by song count, so append only: changing one renames a saved song.
export const CHRISTMAS_TITLES = [
  'Paper Stars',
  'Lanterns in the Snow',
  'A Little Light',
  'Cocoa by the Window',
  'The Kindest Wish',
  'Mittens by the Fire',
  'A Ribbon of Red',
  'Footprints in Fresh Snow',
  'The Little Fir Tree',
  'Bells Across the Square',
  'A Warm Place for Everyone',
  'Together in the Glow',
];
