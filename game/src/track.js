// Papaya Bay circuit: a closed loop of road segments (curve + hill per segment),
// roadside decor, item crates, boost pads and the minimap outline. Pure data, no DOM.

export const SEG_LEN = 200;          // world units per segment
export const RUMBLE = 3;             // segments per colour band
export const ROAD_W = 2150;          // half-width of the asphalt
export const LANES = 3;
export const CAM_H = 1180;
export const CAM_DEPTH = 0.84;       // 1 / tan(fov/2)
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const DRAW_DIST = 110;        // segments drawn ahead
export const FOG_DENSITY = 4.2;
export const MAX_SPEED = SEG_LEN * 62;   // 12 400 u/s
export const TOTAL_LAPS = 3;

const CURVE = { none: 0, easy: 2, medium: 4, hard: 6 };
const HILL = { none: 0, low: 22, med: 46, high: 74 };
const LEN = { short: 26, med: 44, long: 66 };

// Deterministic RNG so every visit (and every screenshot) builds the same bay.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],
    crates: [],        // item crates sitting on the asphalt: {offset, taken, respawn}
    pads: [],          // boost pads: {offset}
    peels: [],         // dropped papaya peels: {offset, owner}
    karts: [],         // racers currently in this segment (rebuilt each frame)
    fog: 0,
    clip: 0,
    looped: false,
    color: Math.floor(n / RUMBLE) % 2,
  });
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}

const straight = (s, n = LEN.med) => addRoad(s, n, n, n, CURVE.none, HILL.none);
const hill = (s, n, h) => addRoad(s, n, n, n, CURVE.none, h);
const curve = (s, n, c, h = HILL.none) => addRoad(s, n, n, n, c, h);
const sCurves = (s) => {
  addRoad(s, LEN.med, LEN.med, LEN.med, -CURVE.easy, HILL.none);
  addRoad(s, LEN.med, LEN.med, LEN.med, CURVE.medium, HILL.med);
  addRoad(s, LEN.med, LEN.med, LEN.med, CURVE.easy, -HILL.low);
  addRoad(s, LEN.med, LEN.med, LEN.med, -CURVE.medium, HILL.med);
  addRoad(s, LEN.med, LEN.med, LEN.med, -CURVE.easy, -HILL.med);
};

function addSprite(segments, n, kind, offset, scale = 1) {
  const seg = segments[((n % segments.length) + segments.length) % segments.length];
  seg.sprites.push({ kind, offset, scale });
}

// The lap, section by section: start straight past the grandstand, a climb to the
// lighthouse bend, S-curves through the palm grove, a fast downhill to the beach,
// then the long final sweeper back under the finish arch.
export function buildTrack(seed = 7) {
  const rng = makeRng(seed);
  const segments = [];
  straight(segments, LEN.long);                    // start / finish straight
  curve(segments, LEN.med, CURVE.easy, HILL.low);  // turn 1, gentle climb
  hill(segments, LEN.med, HILL.med);               // up to the headland
  curve(segments, LEN.long, -CURVE.medium, HILL.low); // lighthouse bend (left)
  straight(segments, LEN.short);
  sCurves(segments);                               // palm-grove esses
  curve(segments, LEN.med, CURVE.hard, -HILL.med); // the hairpin drop
  hill(segments, LEN.long, -HILL.high);            // beach plunge
  curve(segments, LEN.long, -CURVE.easy, HILL.none); // along the shore
  straight(segments, LEN.med);
  curve(segments, LEN.long, CURVE.medium, HILL.med); // final sweeper, climbing
  hill(segments, LEN.short, -HILL.low);
  // Flatten back to the start height so the loop joins seamlessly.
  const total = segments.length;
  const drop = lastY(segments);
  for (let n = 0; n < total; n++) {
    const t = n / total;
    segments[n].p1.world.y -= drop * t;
    segments[n].p2.world.y -= drop * ((n + 1) / total);
  }
  const trackLength = total * SEG_LEN;

  // Roadside dressing. Palms and bushes everywhere, torches and signs on bends,
  // grandstand + flags + balloons around the start, a lighthouse on the headland.
  for (let n = 8; n < total; n += 2) {
    const side = n % 4 === 0 ? 1 : -1;
    const roll = rng();
    if (roll < 0.52) addSprite(segments, n, 'palm', side * (2.1 + rng() * 2.6), 0.9 + rng() * 0.7);
    else if (roll < 0.74) addSprite(segments, n, 'bush', side * (1.7 + rng() * 1.6), 0.8 + rng() * 0.6);
    else if (roll < 0.84) addSprite(segments, n, 'rock', side * (2.4 + rng() * 2.2), 0.7 + rng() * 0.8);
    else if (roll < 0.92) addSprite(segments, n, 'torch', side * 1.45, 1);
    else addSprite(segments, n, 'umbrella', side * (2.6 + rng() * 2), 1);
  }
  for (let n = 0; n < total; n += 46) {            // chevron boards warn of bends
    if (Math.abs(segments[n].curve) > 2.4) {
      addSprite(segments, n, segments[n].curve > 0 ? 'signR' : 'signL', segments[n].curve > 0 ? -1.7 : 1.7, 1);
    }
  }
  for (let n = -16; n < 30; n += 7) {              // start straight furniture
    addSprite(segments, n, 'flag', -1.85, 0.85);
    addSprite(segments, n + 3, 'flag', 1.85, 0.85);
  }
  addSprite(segments, 8, 'grandstand', -3.9, 1.15);
  addSprite(segments, 20, 'grandstand', 3.9, 1.15);
  addSprite(segments, -8, 'grandstand', 3.9, 1.15);
  addSprite(segments, 30, 'balloon', -4.5, 1.6);
  addSprite(segments, 210, 'balloon', 4.8, 1.8);
  addSprite(segments, 430, 'balloon', -5, 1.5);
  addSprite(segments, 150, 'lighthouse', -5.2, 2.2);
  addSprite(segments, 96, 'board', 2.6, 1.1);      // "PAPAYA BAY" billboard
  addSprite(segments, 330, 'board', -2.6, 1.1);

  // Item crates in rows of three across the road, boost pads on the straights.
  const crateRows = [70, 150, 235, 320, 405, 490, 560];
  for (const n of crateRows) {
    if (n >= total) continue;
    for (const offset of [-0.55, 0, 0.55]) segments[n].crates.push({ offset, taken: false, respawn: 0 });
  }
  for (const n of [44, 196, 372, 520]) {
    if (n + 2 >= total) continue;
    for (let k = 0; k < 3; k++) segments[n + k].pads.push({ offset: k === 1 ? 0 : (k === 0 ? -0.5 : 0.5) });
  }

  // Minimap outline: walk the centre line, turning with each segment's curve.
  const points = [];
  let x = 0, y = 0, heading = -Math.PI / 2;
  for (let n = 0; n < total; n++) {
    heading += segments[n].curve * 0.0038;
    x += Math.cos(heading) * 2.2;
    y += Math.sin(heading) * 2.2;
    if (n % 3 === 0) points.push({ x, y, seg: n });
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const map = { points, minX, maxX, minY, maxY };

  return { segments, trackLength, map };
}

export function findSegment(segments, z) {
  const n = segments.length;
  return segments[Math.floor(z / SEG_LEN) % n];
}

export const wrapZ = (z, trackLength) => ((z % trackLength) + trackLength) % trackLength;
