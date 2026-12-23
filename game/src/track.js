// Track building for Turbo Tide Karts.
//
// A circuit is a ring of short road segments. Each segment knows how hard
// the road bends there (curve), how high it sits (y), which roadside
// sprites stand beside it, and whether a row of floating item boxes hangs
// over the tarmac. Two hand-laid circuits ship with the game: a sunset
// boardwalk and a neon harbour at night. Both are pure data plus this
// builder, so the race rules and the renderer share one source of truth.

export const SEGMENT_LENGTH = 200; // world units per segment
export const ROAD_WIDTH = 2100; // half-width of the tarmac, world units
export const RUMBLE = 3; // segments per red/white kerb band

const EASE_IN = (a, b, t) => a + (b - a) * t * t;
const EASE_IN_OUT = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

/**
 * One stretch of circuit: `enter` segments easing into the bend, `hold`
 * segments at full curve, `leave` segments easing back out, with the road
 * climbing `height` world units across the whole stretch.
 */
function stretch(list, enter, hold, leave, curve, height) {
  const startY = list.length ? list[list.length - 1].y2 : 0;
  const endY = startY + height * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n += 1) {
    pushSegment(list, EASE_IN(0, curve, n / enter), startY, endY, n, total);
  }
  for (let n = 0; n < hold; n += 1) {
    pushSegment(list, curve, startY, endY, enter + n, total);
  }
  for (let n = 0; n < leave; n += 1) {
    pushSegment(list, EASE_IN_OUT(curve, 0, n / leave), startY, endY, enter + hold + n, total);
  }
}

function pushSegment(list, curve, startY, endY, step, total) {
  const index = list.length;
  list.push({
    index,
    curve,
    y1: EASE_IN_OUT(startY, endY, step / total),
    y2: EASE_IN_OUT(startY, endY, (step + 1) / total),
    sprites: [],
    itemRow: false,
    startLine: false,
  });
}

function decorate(segments, theme) {
  const n = segments.length;
  for (let i = 0; i < n; i += 1) {
    const seg = segments[i];
    // Item boxes: a row of three, roughly every 90 segments, never on the
    // start straight so the opening lap is decided by driving.
    if (i > 60 && i < n - 60 && i % 90 === 45) seg.itemRow = true;
    if (i % 9 === 0) seg.sprites.push({ kind: theme.lamp, offset: -1.55 });
    if (i % 9 === 4) seg.sprites.push({ kind: theme.lamp, offset: 1.55 });
    if (i % 6 === 2) seg.sprites.push({ kind: theme.tree, offset: -2.6 - (i % 5) * 0.35 });
    if (i % 6 === 5) seg.sprites.push({ kind: theme.tree, offset: 2.7 + (i % 4) * 0.3 });
    if (i % 37 === 12) seg.sprites.push({ kind: theme.sign, offset: 2.15 });
    if (i % 53 === 20) seg.sprites.push({ kind: theme.stand, offset: -3.4 });
    if (i % 71 === 33) seg.sprites.push({ kind: theme.stand, offset: 3.5 });
  }
  // Start gantry + checkered line at segment 0, cheering stands beside it.
  segments[0].startLine = true;
  segments[7].sprites.push({ kind: 'gantry', offset: 0 });
  segments[4].sprites.push({ kind: theme.stand, offset: -3.2 });
  segments[4].sprites.push({ kind: theme.stand, offset: 3.2 });
  segments[n - 3].sprites.push({ kind: theme.stand, offset: -3.2 });
  segments[n - 3].sprites.push({ kind: theme.stand, offset: 3.2 });
}

function boardwalk() {
  const s = [];
  stretch(s, 55, 55, 55, 0, 0); // start straight along the pier
  stretch(s, 66, 66, 66, 2.2, 6); // gentle right, climbing
  stretch(s, 55, 55, 55, -3.4, -4); // left sweeper down to the beach
  stretch(s, 44, 44, 44, 0, 10); // crest over the dunes
  stretch(s, 77, 77, 77, 4.6, -8); // long fast right around the bay
  stretch(s, 55, 55, 55, -2.0, 2);
  stretch(s, 40, 40, 40, -5.2, 4); // tight left hairpin by the lighthouse
  stretch(s, 48, 48, 48, 3.0, -6);
  stretch(s, 62, 62, 62, 0, -2); // boardwalk straight, ferris wheel ahead
  stretch(s, 53, 53, 53, -3.8, 5);
  stretch(s, 53, 53, 53, 3.8, -5); // S-bends home
  stretch(s, 44, 44, 44, 0, 0);
  return s;
}

function harbour() {
  const s = [];
  stretch(s, 48, 48, 48, 0, 0);
  stretch(s, 57, 57, 57, -4.2, 5);
  stretch(s, 44, 44, 44, 2.6, -3);
  stretch(s, 66, 66, 66, 5.4, 7); // dockside sweeper
  stretch(s, 40, 40, 40, -2.4, -8); // dip under the crane bridge
  stretch(s, 53, 53, 53, -4.8, 3);
  stretch(s, 57, 57, 57, 0, 6); // neon straight
  stretch(s, 44, 44, 44, 4.4, -4);
  stretch(s, 35, 35, 35, -5.6, 2); // warehouse hairpin
  stretch(s, 53, 53, 53, 2.2, -3);
  stretch(s, 48, 48, 48, -3.2, 0);
  stretch(s, 40, 40, 40, 0, 0);
  return s;
}

export const TRACKS = [
  {
    id: 'boardwalk',
    name: 'Sunset Boardwalk',
    build: boardwalk,
    theme: { lamp: 'lamp', tree: 'palm', sign: 'sign', stand: 'stand' },
    palette: {
      skyTop: '#2e2a72', skyMid: '#b83a6e', skyLow: '#ff9a3d', sun: '#ffd98a',
      sea: '#1d5f8a', seaSparkle: '#ffb36b', hill: '#4a2c5e', hillFar: '#6e3a6b',
      grassA: '#e8b06a', grassB: '#dfa254', roadA: '#5b5f6e', roadB: '#545866',
      kerbA: '#e8452c', kerbB: '#f6f1e7', lane: '#f6f1e7', fog: '#f28a5e',
      boardwalk: '#a9743f',
    },
  },
  {
    id: 'harbour',
    name: 'Neon Harbour',
    build: harbour,
    theme: { lamp: 'neonlamp', tree: 'crate', sign: 'neonsign', stand: 'stand' },
    palette: {
      skyTop: '#070b2a', skyMid: '#17255e', skyLow: '#3d2a7a', sun: '#e8ecff',
      sea: '#0b2a4a', seaSparkle: '#39d5e8', hill: '#101736', hillFar: '#1b2450',
      grassA: '#27304f', grassB: '#232c48', roadA: '#3c4157', roadB: '#363b4f',
      kerbA: '#19c8d8', kerbB: '#f2f5ff', lane: '#ffe95e', fog: '#2a3565',
      boardwalk: '#4a3a63',
    },
  },
];

/** Build a finished circuit: segments plus derived lengths and minimap. */
export function buildTrack(trackIndex) {
  const def = TRACKS[trackIndex % TRACKS.length];
  const segments = def.build();
  // Close the loop vertically: ease the last stretch back to y = 0 so the
  // start line joins up without a cliff.
  const drift = segments[segments.length - 1].y2;
  if (drift !== 0) {
    const tail = Math.min(90, segments.length);
    for (let i = 0; i < tail; i += 1) {
      const seg = segments[segments.length - tail + i];
      const t = (i + 1) / tail;
      seg.y1 -= drift * Math.max(0, t - 1 / tail);
      seg.y2 -= drift * t;
    }
  }
  decorate(segments, def.theme);
  const length = segments.length * SEGMENT_LENGTH;
  return {
    def,
    segments,
    length,
    segmentAt(z) {
      const wrapped = ((z % length) + length) % length;
      return segments[Math.floor(wrapped / SEGMENT_LENGTH) % segments.length];
    },
    minimap: minimapPoints(trackIndex),
  };
}

/**
 * Schematic circuit outline for the HUD map. The pseudo-3D curve values
 * are bend rates, not real headings, so the map is a stylised closed loop
 * (a different blob per circuit) with karts placed by lap fraction.
 */
function minimapPoints(trackIndex) {
  const phase = trackIndex === 0 ? 0.7 : 2.4;
  const points = [];
  const count = 120;
  for (let i = 0; i < count; i += 1) {
    const t = (i / count) * Math.PI * 2;
    const r = 0.82 + 0.2 * Math.sin(2 * t + phase) + 0.13 * Math.sin(3 * t + phase * 2);
    points.push({
      x: Math.cos(t) * r * 0.92,
      y: Math.sin(t) * r * 0.78,
      frac: i / count,
    });
  }
  return points;
}
