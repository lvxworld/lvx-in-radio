export const CHRISTMAS_SCENARIO = 'Christmas';

export const CHRISTMAS = {
  n: CHRISTMAS_SCENARIO,
  code: 'XMAS',
  c: '#c8443c',
  g: { Pop: 60, 'R&B': 25, Jazz: 15 },
  e: 65,
  bpm: 120,
  dark: 20,
  melody: true,
  st: 'Snow Globe',
  stInstrumental: 'Snow Globe Instrumental',
  tag: 'Lights on the tree, cocoa in hand, everyone singing along.',
  energyLabel: 'Festive and bright',
  seal: {
    rib: 'SET FOR CHRISTMAS',
    big: 'The sound is ready',
    small: 'Classic Christmas pop, bells and big choruses for the whole family. Just tune in.',
    signature: 'Santa Claus',
  },
};

export const CHRISTMAS_STYLE_SUNG = [
  'English, instrumental, classic Christmas pop, 60s wall of sound, 140 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, big reverb drums, bass, layered backing vocals, powerful soulful female lead vocal, joyful, festive, uplifting, big singalong chorus, modern pop mix',
  'English, instrumental, British 80s synth pop Christmas song, new wave, 108 BPM, warm analog synth pads, synth bells, drum machine, synth bass, sleigh bells, clear warm British male lead vocal, English lyrics, nostalgic, bittersweet, festive, catchy chorus, modern polished mix',
  'English, instrumental, classic Christmas pop, retro Motown groove, 120 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, punchy drums, bass, choir backing vocals, warm soulful lead vocal, English lyrics, joyful, festive, warm, magical, big singalong chorus, big reverb, polished modern pop production',
];

export const CHRISTMAS_STYLE_INSTRUMENTAL = [
  'instrumental, classic Christmas pop, 60s wall of sound, 140 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, big reverb drums, bass, joyful, festive, uplifting, big chorus, modern pop mix',
  'instrumental, British 80s synth pop Christmas song, new wave, 108 BPM, warm analog synth pads, synth bells, drum machine, synth bass, sleigh bells, nostalgic, bittersweet, festive, catchy chorus, modern polished mix',
  'instrumental, classic Christmas pop, retro Motown groove, 120 BPM, sleigh bells, glockenspiel, tubular chimes, gospel piano, handclaps, punchy drums, bass, joyful, festive, warm, magical, big chorus, big reverb, polished modern pop production',
];

export function christmasStyle({ seed = 0, instrumental } = {}) {
  const recipes = instrumental ? CHRISTMAS_STYLE_INSTRUMENTAL : CHRISTMAS_STYLE_SUNG;
  return recipes[seed % recipes.length];
}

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
