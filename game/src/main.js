// Papaya Bay Grand Prix — an original tropical kart racer.
// Pseudo-3D segmented road, 8 racers (you + 7 AI), item crates, drift mini-turbos,
// boost pads, papaya peels, coconut lobs, bubble shields, 3 laps, minimap,
// standings, countdown lights, podium finish. Keyboard + mouse, fully offline.
//
// ?shot=grid|race|boost|finish&seed=N stages a deterministic scene (the real
// simulation, autopiloted) and sets window.__shotReady for screenshots.
import {
  SEG_LEN, RUMBLE, ROAD_W, CAM_H, CAM_DEPTH, PLAYER_Z, DRAW_DIST, FOG_DENSITY,
  MAX_SPEED, TOTAL_LAPS, buildTrack, findSegment, wrapZ, makeRng,
} from './track.js';
import { RACERS, ITEMS, drawKart, drawSprite, drawCrate, drawItemIcon } from './art.js';
import { createAudio } from './audio.js';

const W = 1280;
const H = 720;
const STEP = 1 / 60;
const CENTRIFUGAL = 0.32;
const ITEM_KEYS = Object.keys(ITEMS);

const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const SEED = Number.isInteger(seedParam) ? seedParam : 20261222;
let rng = makeRng(SEED);

const track = buildTrack(7);
const segments = track.segments;
const TRACK_LEN = track.trackLength;

// ---------------------------------------------------------------- state
let screen = 'menu';            // menu | countdown | race | paused | finish
let showHelp = false;
let muted = false;
let playerColor = 0;
const PLAYER_PAINTS = [
  { body: '#ff7a1a', dark: '#c24e00', helmet: '#ffd23e' },
  { body: '#e53935', dark: '#8e1414', helmet: '#ffffff' },
  { body: '#1e88e5', dark: '#0d47a1', helmet: '#ffd23e' },
  { body: '#43a047', dark: '#1b5e20', helmet: '#ffecb3' },
  { body: '#8e24aa', dark: '#4a148c', helmet: '#80deea' },
  { body: '#fdd835', dark: '#c17900', helmet: '#263238' },
];

let racers = [];
let projectiles = [];           // coconut lobs in flight {dist, offset, owner}
let peels = [];                 // dropped peels {mod, offset, born}
let particles = [];             // screen-space sparks / confetti
let raceTime = 0;
let countdownT = 0;
let countdownShown = 4;
let message = '';
let messageT = 0;
let skyOffset = 0;
let hillOffset = 0;
let shake = 0;
let bestLap = null;
let lapStart = 0;
let lastLapSeen = 1;
let finishOrder = [];
let demoMode = true;

function makeRacer(index) {
  const row = Math.floor(index / 2);
  const col = index % 2;
  // Player starts at the back of the grid (slot 8); rivals staggered ahead.
  const slot = index === 0 ? 7 : index - 1;
  const slotRow = Math.floor(slot / 2);
  return {
    index,
    art: { ...RACERS[index] },
    isPlayer: index === 0,
    dist: -500 - slotRow * 1300 - (index === 0 ? 420 : 0),
    offset: (slot % 2 === 0 ? -0.48 : 0.48),
    speed: 0,
    skill: index === 0 ? 1 : 0.905 + rng() * 0.075,
    lane: (col === 0 ? -0.45 : 0.45),
    laneTimer: rng() * 4,
    item: null,
    itemTimer: 2 + rng() * 5,
    boostT: 0,
    shieldT: 0,
    spinT: 0,
    spinAngle: 0,
    driftDir: 0,
    driftCharge: 0,
    lean: 0,
    finished: false,
    finishTime: 0,
    lastPeelHit: -9,
    bumpCooldown: 0,
    row,
  };
}

function resetRace(demo = false) {
  rng = makeRng(SEED);
  racers = RACERS.map((_, i) => makeRacer(i));
  Object.assign(racers[0].art, PLAYER_PAINTS[playerColor]);
  projectiles = [];
  peels = [];
  particles = [];
  raceTime = 0;
  message = '';
  messageT = 0;
  bestLap = null;
  lapStart = 0;
  lastLapSeen = 1;
  finishOrder = [];
  demoMode = demo;
  for (const seg of segments) {
    for (const crate of seg.crates) { crate.taken = false; crate.respawn = 0; }
    seg.peels.length = 0;
  }
  if (demo) {
    // Menu backdrop: the whole field already racing past the grandstand.
    for (const r of racers) { r.dist += 26000 + rng() * 5000; r.speed = MAX_SPEED * 0.82; }
  }
}

const player = () => racers[0];
const lapOf = (r) => Math.min(TOTAL_LAPS, Math.max(1, Math.floor(r.dist / TRACK_LEN) + 1));
const progress = (r) => r.dist;

function standings() {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return progress(b) - progress(a);
  });
}
const placeOf = (r) => standings().indexOf(r) + 1;
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showMessage(text, dur = 2.2) { message = text; messageT = dur; }

// ---------------------------------------------------------------- items
function grantItem(r) {
  const place = placeOf(r);
  const roll = rng();
  // Trailing racers draw stronger items, leaders draw defensive ones.
  if (place >= 6) r.item = roll < 0.55 ? 'chili' : roll < 0.8 ? 'coconut' : 'bubble';
  else if (place >= 3) r.item = roll < 0.34 ? 'chili' : roll < 0.62 ? 'coconut' : roll < 0.84 ? 'bubble' : 'peel';
  else r.item = roll < 0.2 ? 'chili' : roll < 0.45 ? 'coconut' : roll < 0.7 ? 'bubble' : 'peel';
  if (r.isPlayer && !demoMode) {
    showMessage(ITEMS[r.item].label + '!');
    audio.pickup();
    announce(`Picked up ${ITEMS[r.item].label}. Press E or click to use it.`);
  }
}

function useItem(r) {
  if (!r.item || r.spinT > 0) return;
  const kind = r.item;
  r.item = null;
  if (kind === 'chili') {
    r.boostT = Math.max(r.boostT, 2.4);
    if (r.isPlayer) { audio.boost(); showMessage('TURBO CHILI!'); }
  } else if (kind === 'bubble') {
    r.shieldT = 9;
    if (r.isPlayer) { audio.shield(); showMessage('BUBBLE SHIELD UP!'); }
  } else if (kind === 'coconut') {
    projectiles.push({ dist: r.dist + 700, offset: r.offset, owner: r.index, speed: MAX_SPEED * 1.55 });
    if (r.isPlayer) { audio.throwItem(); showMessage('COCONUT AWAY!'); }
  } else if (kind === 'peel') {
    const mod = wrapZ(r.dist - 800, TRACK_LEN);
    peels.push({ mod, offset: r.offset, born: raceTime });
    if (peels.length > 14) peels.shift();
    if (r.isPlayer) { audio.throwItem(); showMessage('PEEL DROPPED!'); }
  }
}

function hitRacer(victim, cause) {
  if (victim.finished || victim.spinT > 0) return;
  if (victim.shieldT > 0) {
    victim.shieldT = 0;
    if (victim.isPlayer && !demoMode) { showMessage('SHIELD SAVED YOU!'); audio.shield(); }
    return;
  }
  victim.spinT = 1.15;
  victim.boostT = 0;
  victim.driftCharge = 0;
  victim.driftDir = 0;
  if (victim.isPlayer && !demoMode) {
    shake = 0.55;
    showMessage(cause === 'peel' ? 'SLIPPED ON A PEEL!' : 'COCONUT HIT!');
    if (cause === 'peel') audio.slip(); else audio.crash();
    announce('You spun out!');
  }
}

// ---------------------------------------------------------------- simulation
function curveAhead(dist, segmentsAhead = 14) {
  const seg = findSegment(segments, wrapZ(dist, TRACK_LEN) + segmentsAhead * SEG_LEN);
  return seg.curve;
}

function updateAI(r, dt) {
  const p = player();
  let target = MAX_SPEED * r.skill;
  const bend = Math.abs(curveAhead(r.dist, 12));
  target *= 1 - Math.min(0.30, bend * 0.036);            // brake for bends
  if (!r.isPlayer) {                                     // gentle rubber-banding
    const gap = p.dist - r.dist;
    target *= 1 + Math.max(-0.05, Math.min(0.09, gap / 150000));
  }
  if (r.boostT > 0) target = MAX_SPEED * 1.42;
  if (r.spinT > 0) target = MAX_SPEED * 0.12;
  const accel = r.speed < target ? MAX_SPEED * 0.30 : MAX_SPEED * 0.85;
  r.speed += Math.max(-accel * dt, Math.min(accel * dt, target - r.speed));

  // Steering: wander between lanes, lean to the inside of bends, dodge peels/karts.
  r.laneTimer -= dt;
  if (r.laneTimer <= 0) {
    r.laneTimer = 2.2 + rng() * 3.4;
    r.lane = -0.68 + rng() * 1.36;
  }
  let want = r.lane - curveAhead(r.dist, 16) * 0.055;
  for (const peel of peels) {
    const ahead = wrapZ(peel.mod - wrapZ(r.dist, TRACK_LEN), TRACK_LEN);
    if (ahead > 0 && ahead < 2600 && Math.abs(peel.offset - r.offset) < 0.4) {
      want = peel.offset + (r.offset <= peel.offset ? -0.75 : 0.75);
    }
  }
  for (const other of racers) {
    if (other === r) continue;
    const gap = other.dist - r.dist;
    if (gap > 0 && gap < 1500 && Math.abs(other.offset - r.offset) < 0.42) {
      want = other.offset + (r.offset <= other.offset ? -0.8 : 0.8);
      if (gap < 620 && r.speed > other.speed) r.speed = other.speed * 0.99;
    }
  }
  want = Math.max(-0.88, Math.min(0.88, want));
  const steerRate = 1.15 * dt * (0.35 + r.speed / MAX_SPEED);
  r.lean = Math.max(-1, Math.min(1, (want - r.offset) * 2.4));
  r.offset += Math.max(-steerRate, Math.min(steerRate, want - r.offset));

  if (r.item) {
    r.itemTimer -= dt;
    if (r.itemTimer <= 0) { useItem(r); r.itemTimer = 3 + rng() * 5; }
  }
}

function updatePlayer(dt, input) {
  const r = player();
  const speedRatio = r.speed / MAX_SPEED;
  const offroad = Math.abs(r.offset) > 1.02;
  let top = MAX_SPEED * (r.boostT > 0 ? 1.45 : 1);
  if (offroad && r.boostT <= 0) top = MAX_SPEED * 0.44;
  if (r.spinT > 0) top = MAX_SPEED * 0.1;

  if (input.accel && r.spinT <= 0) r.speed += MAX_SPEED * 0.34 * dt * (1 - speedRatio * 0.55);
  else r.speed -= MAX_SPEED * 0.16 * dt;
  if (input.brake) r.speed -= MAX_SPEED * 0.95 * dt;
  if (offroad) r.speed -= MAX_SPEED * 0.55 * dt;
  r.speed = Math.max(0, Math.min(top, r.speed));

  const dx = dt * 2.05 * Math.min(1, speedRatio + 0.12);
  const seg = findSegment(segments, wrapZ(r.dist + PLAYER_Z, TRACK_LEN));

  // Drift: hold Shift/Space while steering to charge a mini-turbo.
  const wantDrift = input.drift && input.steer !== 0 && speedRatio > 0.42 && r.spinT <= 0;
  if (wantDrift && r.driftDir === 0) { r.driftDir = Math.sign(input.steer); r.driftCharge = 0; }
  if (r.driftDir !== 0) {
    if (!input.drift || speedRatio < 0.3) {
      if (r.driftCharge > 0.55) {
        r.boostT = Math.max(r.boostT, r.driftCharge > 1.25 ? 1.9 : 1.1);
        if (!demoMode) { audio.boost(); showMessage(r.driftCharge > 1.25 ? 'SUPER MINI-TURBO!' : 'MINI-TURBO!'); }
      }
      r.driftDir = 0;
      r.driftCharge = 0;
    } else {
      r.driftCharge += dt * (input.steer === r.driftDir ? 1.25 : 0.75);
      spawnSparks(r.driftCharge);
    }
  }
  const steerPower = r.driftDir !== 0 ? 1.5 : 1;
  if (r.spinT <= 0) r.offset += input.steer * dx * steerPower;
  r.offset -= dx * speedRatio * seg.curve * CENTRIFUGAL;
  r.offset = Math.max(-2.35, Math.min(2.35, r.offset));
  r.lean += ((r.driftDir !== 0 ? r.driftDir : input.steer) - r.lean) * Math.min(1, dt * 9);
  if (offroad && speedRatio > 0.2) shake = Math.max(shake, 0.16);
  if (input.useItem) useItem(r);
}

function spawnSparks(charge) {
  const color = charge > 1.25 ? '#ff7043' : charge > 0.55 ? '#29b6f6' : '#fff59d';
  for (let i = 0; i < 3; i++) {
    particles.push({
      x: W / 2 + (Math.random() < 0.5 ? -128 : 128) + (Math.random() - 0.5) * 30,
      y: H - 26,
      vx: (Math.random() - 0.5) * 320,
      vy: -60 - Math.random() * 190,
      life: 0.42, maxLife: 0.42, size: 3 + Math.random() * 4, color, grav: 620,
    });
  }
}

function spawnConfetti(n = 130) {
  const colors = ['#ff5252', '#ffd23e', '#26c96a', '#29b6f6', '#ff5d8f', '#ab47bc'];
  for (let i = 0; i < n; i++) {
    particles.push({
      x: Math.random() * W, y: -20 - Math.random() * 260,
      vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 170,
      life: 3.6, maxLife: 3.6, size: 5 + Math.random() * 6,
      color: colors[i % colors.length], grav: 26, rect: true,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 9,
    });
  }
}

function checkPickups(r) {
  const seg = findSegment(segments, wrapZ(r.dist, TRACK_LEN));
  for (const crate of seg.crates) {
    if (!crate.taken && Math.abs(crate.offset - r.offset) < 0.34 && !r.item) {
      crate.taken = true;
      crate.respawn = 9;
      grantItem(r);
      r.itemTimer = 2.5 + rng() * 4;
    }
  }
  for (const pad of seg.pads) {
    if (Math.abs(pad.offset - r.offset) < 0.4 && r.boostT < 0.7) {
      r.boostT = 0.95;
      if (r.isPlayer && !demoMode) { audio.boost(); showMessage('BOOST PAD!'); }
    }
  }
  if (raceTime - r.lastPeelHit > 2.5) {
    for (const peel of peels) {
      const diff = Math.abs(wrapZ(r.dist, TRACK_LEN) - peel.mod);
      const wrapped = Math.min(diff, TRACK_LEN - diff);
      if (wrapped < 330 && Math.abs(peel.offset - r.offset) < 0.34 && raceTime - peel.born > 0.8) {
        r.lastPeelHit = raceTime;
        hitRacer(r, 'peel');
        break;
      }
    }
  }
}

function updateRace(dt, input) {
  raceTime += dt;
  if (messageT > 0) messageT -= dt;
  shake = Math.max(0, shake - dt * 1.6);

  for (const seg of segments) {
    for (const crate of seg.crates) {
      if (crate.taken) {
        crate.respawn -= dt;
        if (crate.respawn <= 0) crate.taken = false;
      }
    }
  }

  for (const r of racers) {
    r.boostT = Math.max(0, r.boostT - dt);
    r.shieldT = Math.max(0, r.shieldT - dt);
    r.bumpCooldown = Math.max(0, r.bumpCooldown - dt);
    if (r.spinT > 0) {
      r.spinT -= dt;
      r.spinAngle += dt * 11;
      if (r.spinT <= 0) r.spinAngle = 0;
    }
    if (r.finished) {
      r.speed += (MAX_SPEED * 0.55 - r.speed) * dt;
      updateAI(r, dt);
    } else if (r.isPlayer && !demoMode) {
      updatePlayer(dt, input);
    } else {
      updateAI(r, dt);
    }
    r.dist += r.speed * dt;
    checkPickups(r);
    if (!r.finished && r.dist >= TOTAL_LAPS * TRACK_LEN) {
      r.finished = true;
      r.finishTime = raceTime;
      finishOrder.push(r);
      if (r.isPlayer && !demoMode) finishRace();
    }
  }

  // Kart-to-kart bumps.
  for (let i = 0; i < racers.length; i++) {
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i], b = racers[j];
      const gap = Math.abs(a.dist - b.dist);
      if (gap < 430 && Math.abs(a.offset - b.offset) < 0.4) {
        const push = (a.offset <= b.offset ? -1 : 1) * dt * 1.7;
        a.offset = Math.max(-1.6, Math.min(1.6, a.offset + push));
        b.offset = Math.max(-1.6, Math.min(1.6, b.offset - push));
        const slower = Math.min(a.speed, b.speed);
        if (a.speed > slower) a.speed = slower + (a.speed - slower) * 0.55;
        if (b.speed > slower) b.speed = slower + (b.speed - slower) * 0.55;
        if ((a.isPlayer || b.isPlayer) && player().bumpCooldown <= 0 && !demoMode) {
          player().bumpCooldown = 0.5;
          shake = Math.max(shake, 0.22);
          audio.crash();
        }
      }
    }
  }

  // Coconut projectiles hunt the next kart ahead of their owner.
  for (const proj of projectiles) {
    proj.dist += proj.speed * dt;
    let target = null;
    for (const r of racers) {
      if (r.index === proj.owner || r.finished) continue;
      const gap = r.dist - proj.dist;
      if (gap > -200 && gap < 9000 && (!target || gap < target.dist - proj.dist)) target = r;
    }
    if (target) {
      proj.offset += Math.max(-dt * 1.5, Math.min(dt * 1.5, target.offset - proj.offset));
      if (Math.abs(target.dist - proj.dist) < 460 && Math.abs(target.offset - proj.offset) < 0.42) {
        hitRacer(target, 'coconut');
        proj.dist = Infinity;
      }
    }
  }
  projectiles = projectiles.filter((p) => isFinite(p.dist) && p.dist - player().dist < 60000);

  // Player lap bookkeeping.
  const lap = lapOf(player());
  if (lap !== lastLapSeen && !demoMode) {
    const lapTime = raceTime - lapStart;
    if (lastLapSeen >= 1 && player().dist > 0) {
      if (bestLap === null || lapTime < bestLap) bestLap = lapTime;
    }
    lapStart = raceTime;
    lastLapSeen = lap;
    if (lap === TOTAL_LAPS) { showMessage('FINAL LAP!', 2.6); audio.lap(true); }
    else if (lap > 1) { showMessage(`LAP ${lap}!`); audio.lap(false); }
    announce(`Lap ${lap} of ${TOTAL_LAPS}. Position ${placeOf(player())} of 8.`);
  }

  // Parallax + particles.
  const pSeg = findSegment(segments, wrapZ(player().dist, TRACK_LEN));
  const ratio = player().speed / MAX_SPEED;
  skyOffset += pSeg.curve * ratio * dt * 6;
  hillOffset += pSeg.curve * ratio * dt * 22;
  updateParticles(dt);
  audio.engine(ratio, screen === 'race' && !demoMode);
}

function updateParticles(dt) {
  for (const pt of particles) {
    pt.life -= dt;
    pt.vy += (pt.grav || 0) * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.rot !== undefined) pt.rot += pt.vr * dt;
  }
  particles = particles.filter((pt) => pt.life > 0 && pt.y < H + 40);
}

function finishRace() {
  screen = 'finish';
  audio.fanfare();
  spawnConfetti(150);
  const place = placeOf(player());
  announce(`Finished ${ordinal(place)} of 8 in ${fmtTime(player().finishTime)}.`);
}

// Autopilot used for the menu demo and the deterministic screenshot scenes:
// steers to the inside of the next bend, drifts hard corners, fires items.
function autopilotInput() {
  const r = player();
  const bend = curveAhead(r.dist, 18);
  let want = -bend * 0.085;
  for (const other of racers) {
    if (other.isPlayer) continue;
    const gap = other.dist - r.dist;
    if (gap > 0 && gap < 2100 && Math.abs(other.offset - r.offset) < 0.45) {
      want = other.offset + (r.offset <= other.offset ? -0.82 : 0.82);
    }
  }
  for (const peel of peels) {
    const ahead = wrapZ(peel.mod - wrapZ(r.dist, TRACK_LEN), TRACK_LEN);
    if (ahead > 0 && ahead < 3000 && Math.abs(peel.offset - r.offset) < 0.42) {
      want = peel.offset + (r.offset <= peel.offset ? -0.8 : 0.8);
    }
  }
  want = Math.max(-0.85, Math.min(0.85, want));
  const steer = Math.abs(want - r.offset) < 0.05 ? 0 : Math.sign(want - r.offset);
  return {
    steer,
    accel: true,
    brake: Math.abs(bend) > 5.4 && r.speed > MAX_SPEED * 0.93,
    drift: Math.abs(bend) > 3.1 && steer !== 0,
    useItem: !!r.item && rng() < 0.012,
  };
}

// ---------------------------------------------------------------- rendering
function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}

function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

const COLORS = [
  { road: '#4a4f5a', grass: '#37a866', sand: '#f2d492', rumble: '#e53935', lane: '#ffffff' },
  { road: '#454a55', grass: '#2f9a5c', sand: '#ecca82', rumble: '#ffffff', lane: null },
];

function drawSegment(seg) {
  const c = COLORS[seg.color];
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  // ground: sand apron near the road, grass beyond, sea-blue far band baked into sky
  ctx.fillStyle = c.grass;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  polygon(p1.x - p1.w * 1.55, p1.y, p1.x + p1.w * 1.55, p1.y, p2.x + p2.w * 1.55, p2.y, p2.x - p2.w * 1.55, p2.y, c.sand);
  const r1 = p1.w / 7, r2 = p2.w / 7;
  polygon(p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, c.rumble);
  polygon(p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, c.rumble);
  polygon(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, c.road);
  if (c.lane) {
    const lw1 = Math.max(1, p1.w / 42), lw2 = Math.max(1, p2.w / 42);
    for (const laneX of [-1 / 3, 1 / 3]) {
      polygon(
        p1.x + laneX * 2 * p1.w - lw1, p1.y, p1.x + laneX * 2 * p1.w + lw1, p1.y,
        p2.x + laneX * 2 * p2.w + lw2, p2.y, p2.x + laneX * 2 * p2.w - lw2, p2.y, c.lane);
    }
  }
  // start / finish checker strip
  if (seg.index < 2) {
    const cols = 8;
    for (let i = 0; i < cols; i++) {
      const t1 = -1 + (i * 2) / cols, t2 = -1 + ((i + 1) * 2) / cols;
      polygon(p1.x + t1 * p1.w, p1.y, p1.x + t2 * p1.w, p1.y, p2.x + t2 * p2.w, p2.y, p2.x + t1 * p2.w, p2.y,
        (i + seg.index) % 2 ? '#263238' : '#ffffff');
    }
  }
  // boost pads: glowing chevrons
  for (const pad of seg.pads) {
    const cx1 = p1.x + pad.offset * p1.w, cx2 = p2.x + pad.offset * p2.w;
    const w1 = p1.w * 0.34, w2 = p2.w * 0.34;
    polygon(cx1 - w1, p1.y, cx1 + w1, p1.y, cx2 + w2, p2.y, cx2 - w2, p2.y, '#00b0ff');
    polygon(cx1 - w1 * 0.55, p1.y, cx1, (p1.y + p2.y) / 2, cx1 + w1 * 0.55, p1.y, cx1, p1.y, '#b3e5fc');
  }
}

function drawSky(time) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, '#2e7fc2');
  grad.addColorStop(0.45, '#7ec8e3');
  grad.addColorStop(0.78, '#fde9c8');
  grad.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // sun with halo
  const sunX = W * 0.78 - (skyOffset % 60), sunY = 118;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 130);
  halo.addColorStop(0, 'rgba(255,246,200,0.95)');
  halo.addColorStop(0.35, 'rgba(255,220,130,0.45)');
  halo.addColorStop(1, 'rgba(255,220,130,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 140, sunY - 140, 280, 280);
  ctx.fillStyle = '#fff8d6';
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, Math.PI * 2); ctx.fill();
  // clouds drifting with parallax
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (let i = 0; i < 9; i++) {
    const cx = ((i * 337 - skyOffset * 1.6 - time * 4) % (W + 360) + W + 360) % (W + 360) - 180;
    const cy = 52 + (i % 4) * 44;
    const s = 0.7 + (i % 3) * 0.35;
    for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [12, -14, 24]]) {
      ctx.beginPath(); ctx.ellipse(cx + ox * s, cy + oy * s, r * s, r * 0.52 * s, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // distant headland + volcano silhouette, nearer palm hills
  drawRidge(hillOffset * 0.35, H * 0.5, 150, '#5b8fa8', 0.9);
  drawRidge(hillOffset, H * 0.56, 105, '#2e7d5b', 1.7);
  // sea sparkle band at the horizon
  ctx.fillStyle = '#3fa7c4';
  ctx.fillRect(0, H * 0.545, W, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 26; i++) {
    const sx = ((i * 173 - hillOffset * 2) % W + W) % W;
    ctx.fillRect(sx, H * 0.545 + (i % 3) * 3, 22, 2);
  }
}

function drawRidge(offset, baseY, amp, color, freq) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY + amp);
  for (let x = 0; x <= W; x += 32) {
    const y = baseY - Math.abs(Math.sin((x + offset) * 0.004 * freq)) * amp
      - Math.sin((x + offset) * 0.013 * freq) * amp * 0.22;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, baseY + amp);
  ctx.closePath();
  ctx.fill();
}

const SPRITE_WORLD_H = {
  palm: 2500, bush: 950, rock: 1050, torch: 1350, umbrella: 1300, flag: 1900,
  grandstand: 1650, balloon: 3000, lighthouse: 3400, board: 1500, signL: 1250, signR: 1250,
};

function renderWorld(time) {
  const r = player();
  const position = wrapZ(r.dist, TRACK_LEN);
  const baseSegment = findSegment(segments, position);
  const basePercent = (position % SEG_LEN) / SEG_LEN;
  const playerSegment = findSegment(segments, wrapZ(r.dist + PLAYER_Z, TRACK_LEN));
  const playerPercent = ((r.dist + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;

  drawSky(time);

  // bucket racers / projectiles / peels into segments for painter's order
  for (const seg of segments) seg.karts.length = 0;
  for (const racer of racers) {
    if (racer.isPlayer && !demoMode) continue;
    findSegment(segments, wrapZ(racer.dist, TRACK_LEN)).karts.push(racer);
  }

  let maxy = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 26 : 0;
  const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 16 : 0;

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2) * (FOG_DENSITY / 5);
    seg.clip = maxy;
    const camZ = position - (seg.looped ? TRACK_LEN : 0);
    project(seg.p1, r.offset * ROAD_W - x + shakeX * 8, playerY + CAM_H + shakeY * 6, camZ);
    project(seg.p2, r.offset * ROAD_W - x - dx + shakeX * 8, playerY + CAM_H + shakeY * 6, camZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy) continue;
    drawSegment(seg);
    maxy = seg.p1.screen.y;
  }

  // finish arch + everything standing on the road, far to near
  for (let n = DRAW_DIST - 1; n >= 0; n--) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    const scale = seg.p1.screen.scale;
    if (seg.p1.camera.z <= CAM_DEPTH) continue;
    const pxPerWorld = scale * W / 2;
    const clipH = seg.clip;

    const drawClipped = (fn) => {
      if (clipH < H) {
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, W, clipH); ctx.clip();
        fn();
        ctx.restore();
      } else fn();
    };

    for (const sprite of seg.sprites) {
      const destX = seg.p1.screen.x + scale * sprite.offset * ROAD_W * W / 2;
      const h = (SPRITE_WORLD_H[sprite.kind] || 1200) * sprite.scale * pxPerWorld;
      if (h < 3 || h > 1050 || destX < -h * 2 || destX > W + h * 2) continue;
      const destY = seg.p1.screen.y - (sprite.kind === 'balloon' ? h * 0.5 : 0);
      drawClipped(() => drawSprite(ctx, sprite.kind, destX, destY, h, time, seg.index * 0.37));
    }
    for (const crate of seg.crates) {
      if (crate.taken) continue;
      const destX = seg.p1.screen.x + scale * crate.offset * ROAD_W * W / 2;
      const w = 640 * pxPerWorld;
      if (w < 4) continue;
      drawClipped(() => drawCrate(ctx, destX, seg.p1.screen.y, w, time + seg.index));
    }
    for (const peel of peels) {
      if (Math.floor(peel.mod / SEG_LEN) !== seg.index) continue;
      const destX = seg.p1.screen.x + scale * peel.offset * ROAD_W * W / 2;
      const w = 430 * pxPerWorld;
      if (w < 4) continue;
      drawClipped(() => drawItemIcon(ctx, 'peel', destX, seg.p1.screen.y - w * 0.18, w));
    }
    for (const proj of projectiles) {
      if (Math.floor(wrapZ(proj.dist, TRACK_LEN) / SEG_LEN) !== seg.index) continue;
      const destX = seg.p1.screen.x + scale * proj.offset * ROAD_W * W / 2;
      const w = 520 * pxPerWorld;
      if (w < 4) continue;
      drawClipped(() => {
        drawItemIcon(ctx, 'coconut', destX, seg.p1.screen.y - w * 0.55, w);
      });
    }
    // rival karts in this segment, interpolated within it
    const sorted = [...seg.karts].sort((a, b) => a.dist - b.dist);
    for (const racer of sorted) {
      const percent = (wrapZ(racer.dist, TRACK_LEN) % SEG_LEN) / SEG_LEN;
      const scaleK = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * percent;
      const destX = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * percent
        + scaleK * racer.offset * ROAD_W * W / 2;
      const destY = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * percent;
      const w = 800 * scaleK * W / 2;
      if (w < 5 || w > 560 || destY > H + 30 || destX < -w || destX > W + w) continue;
      drawClipped(() => {
        drawKart(ctx, destX, destY, w, racer.art, {
          lean: racer.lean, flame: racer.boostT > 0 ? 1 : 0, time,
          shield: racer.shieldT > 0, spin: racer.spinT > 0 ? racer.spinAngle : 0,
          number: racer.index + 1,
          bounce: Math.abs(racer.offset) > 1.02 ? Math.sin(time * 34 + racer.index) * 2.2 : 0,
        });
        if (w > 56) { // name tag over close rivals
          ctx.font = '700 13px system-ui, sans-serif';
          ctx.textAlign = 'center';
          const label = racer.art.name;
          const tw = ctx.measureText(label).width + 14;
          ctx.fillStyle = 'rgba(18,38,52,0.72)';
          roundRect(destX - tw / 2, destY - w * 1.12 - 22, tw, 19, 9); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, destX, destY - w * 1.12 - 8);
        }
      });
    }
    if (seg.index === 0) drawArch(seg, time);
    if (seg.fog > 0.02) {
      ctx.fillStyle = `rgba(214,236,244,${Math.min(0.82, seg.fog)})`;
      ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y);
    }
  }

  // the player's own kart, big at the bottom of the frame
  if (!demoMode || screen !== 'menu') {
    const r2 = player();
    const bounce = Math.abs(r2.offset) > 1.02 && r2.speed > 800 ? Math.sin(time * 36) * 3 : Math.sin(time * 9) * 0.8;
    const kartW = 332 + (r2.boostT > 0 ? 16 : 0);
    drawKart(ctx, W / 2 + r2.lean * 14, H - 4 + bounce, kartW, r2.art, {
      lean: r2.lean * 1.25,
      flame: r2.boostT > 0 ? 1 : (r2.speed > MAX_SPEED * 0.92 ? 0.35 : 0),
      time, shield: r2.shieldT > 0,
      spin: r2.spinT > 0 ? r2.spinAngle : 0,
      number: 1,
    });
    if (r2.boostT > 0) { // speed lines
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 14; i++) {
        const sx = (i * 197 + Math.floor(time * 900)) % W;
        const sy = 90 + ((i * 131) % 480);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (sx < W / 2 ? -46 : 46), sy + 8); ctx.stroke();
      }
    }
  }

  for (const pt of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    if (pt.rect) {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot || 0);
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
    } else {
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

// The chequered finish arch spanning the road at segment 0.
function drawArch(seg, time) {
  const p = seg.p1.screen;
  const scale = p.scale;
  if (scale * W < 0.012) return; // beyond the horizon haze
  const halfW = p.w * 1.28;
  const topY = p.y - 1780 * scale * W / 2;
  const pillarW = Math.max(3, 260 * scale * W / 2);
  for (const sx of [-1, 1]) {
    const px = p.x + sx * halfW;
    ctx.fillStyle = '#37474f';
    ctx.fillRect(px - pillarW / 2, topY, pillarW, p.y - topY);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#e53935';
      ctx.fillRect(px - pillarW / 2, topY + (p.y - topY) * i / 6, pillarW, (p.y - topY) / 12);
    }
  }
  const bannerH = Math.max(8, 440 * scale * W / 2);
  ctx.fillStyle = '#123a4a';
  roundRect(p.x - halfW - pillarW / 2, topY - bannerH, halfW * 2 + pillarW, bannerH, 8); ctx.fill();
  const cols = 16;
  for (let i = 0; i < cols; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#263238';
    ctx.fillRect(p.x - halfW + (halfW * 2 * i) / cols, topY - bannerH, (halfW * 2) / cols, bannerH * 0.3);
    ctx.fillStyle = i % 2 ? '#263238' : '#ffffff';
    ctx.fillRect(p.x - halfW + (halfW * 2 * i) / cols, topY - bannerH * 0.7, (halfW * 2) / cols, bannerH * 0.3);
  }
  if (bannerH > 26) {
    ctx.fillStyle = '#ffd23e';
    ctx.font = `900 ${Math.min(44, bannerH * 0.42)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('PAPAYA BAY GRAND PRIX', p.x, topY - bannerH * 0.2);
  }
  void time;
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(x, y, w, h, fill = 'rgba(14,42,58,0.78)') {
  ctx.fillStyle = fill;
  roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  roundRect(x, y, w, h, 16); ctx.stroke();
}

function drawMinimap(cx, cy, size, big = false) {
  const { points, minX, maxX, minY, maxY } = track.map;
  const scaleX = size / Math.max(1, maxX - minX);
  const scaleY = size / Math.max(1, maxY - minY);
  const ox = cx - ((minX + maxX) / 2) * scaleX;
  const oy = cy - ((minY + maxY) / 2) * scaleY;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(10,30,42,0.85)';
  ctx.lineWidth = big ? 13 : 9;
  ctx.beginPath();
  points.forEach((p, i) => {
    const px = ox + p.x * scaleX, py = oy + p.y * scaleY;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#e8f4f8';
  ctx.lineWidth = big ? 7 : 5;
  ctx.stroke();
  // start tick
  const s0 = points[0];
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(ox + s0.x * scaleX, oy + s0.y * scaleY, big ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
  for (const r of racers) {
    const segIdx = Math.floor(wrapZ(r.dist, TRACK_LEN) / SEG_LEN);
    let best = points[0], bestD = 1e9;
    for (const p of points) {
      const d = Math.abs(p.seg - segIdx);
      if (d < bestD) { bestD = d; best = p; }
    }
    const px = ox + best.x * scaleX, py = oy + best.y * scaleY;
    ctx.fillStyle = r.art.body;
    ctx.strokeStyle = r.isPlayer ? '#ffffff' : 'rgba(10,30,42,0.8)';
    ctx.lineWidth = r.isPlayer ? 3 : 1.6;
    ctx.beginPath(); ctx.arc(px, py, r.isPlayer ? (big ? 9 : 7) : (big ? 6.5 : 5), 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

function drawHUD(time) {
  const r = player();
  const place = placeOf(r);
  ctx.textBaseline = 'alphabetic';

  // lap + times, top-left
  panel(18, 16, 252, 104);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(`LAP ${lapOf(r)}/${TOTAL_LAPS}`, 36, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 21px system-ui, sans-serif';
  ctx.fillText(fmtTime(raceTime), 36, 94);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`BEST ${fmtTime(bestLap)}`, 140, 94);

  // position, top-centre
  panel(W / 2 - 118, 14, 236, 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = place === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = '900 56px system-ui, sans-serif';
  ctx.fillText(ordinal(place), W / 2 - 26, 76);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText('/ 8', W / 2 + 62, 76);

  // minimap, top-right
  panel(W - 216, 14, 198, 198);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('PAPAYA BAY', W - 117, 40);
  drawMinimap(W - 117, 128, 148);

  // live standings, left edge
  panel(18, 136, 168, 30 + 8 * 27);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText('STANDINGS', 34, 160);
  standings().forEach((racer, i) => {
    const y = 188 + i * 27;
    ctx.fillStyle = racer.art.body;
    ctx.beginPath(); ctx.arc(40, y - 6, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = racer.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = racer.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.font = `${racer.isPlayer ? '900' : '700'} 17px system-ui, sans-serif`;
    ctx.fillText(`${i + 1}. ${racer.art.name}`, 56, y);
    if (racer.finished) {
      ctx.fillStyle = '#69f0ae';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText('FIN', 140, y);
    }
  });

  // item slot, bottom-left
  panel(18, H - 150, 132, 132);
  ctx.textAlign = 'center';
  if (r.item) {
    const pulse = 1 + Math.sin(time * 6) * 0.05;
    drawItemIcon(ctx, r.item, 84, H - 88, 80 * pulse);
    ctx.fillStyle = '#ffd23e';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText(ITEMS[r.item].label, 84, H - 30);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = 3;
    roundRect(44, H - 132, 80, 80, 14); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText('NO ITEM', 84, H - 30);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('E / CLICK TO USE', 84, H - 136);

  // speedometer, bottom-right
  const kmh = Math.round((r.speed / MAX_SPEED) * 148);
  panel(W - 236, H - 150, 218, 132);
  ctx.textAlign = 'center';
  const cx = W - 127, cy = H - 62, rad = 74;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI * 0.85, Math.PI * 2.15); ctx.stroke();
  const frac = Math.min(1.18, r.speed / MAX_SPEED) / 1.18;
  ctx.strokeStyle = r.boostT > 0 ? '#ff7043' : '#ffd23e';
  ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI * 0.85, Math.PI * (0.85 + 1.3 * frac)); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(String(kmh), cx, cy + 12);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('km/h', cx, cy + 36);

  // drift charge meter, bottom-centre
  if (r.driftCharge > 0.08) {
    panel(W / 2 - 150, H - 64, 300, 44);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText('DRIFT', W / 2 - 104, H - 35);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(W / 2 - 62, H - 50, 196, 16, 8); ctx.fill();
    const chargeFrac = Math.min(1, r.driftCharge / 1.25);
    ctx.fillStyle = r.driftCharge > 1.25 ? '#ff7043' : r.driftCharge > 0.55 ? '#29b6f6' : '#fff59d';
    if (chargeFrac > 0) { roundRect(W / 2 - 62, H - 50, 196 * chargeFrac, 16, 8); ctx.fill(); }
  }

  // centre message banner
  if (messageT > 0 && message) {
    const alpha = Math.min(1, messageT / 0.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '900 46px system-ui, sans-serif';
    const tw = ctx.measureText(message).width + 64;
    panel(W / 2 - tw / 2, 128, tw, 72, 'rgba(14,42,58,0.82)');
    ctx.fillStyle = '#ffd23e';
    ctx.textAlign = 'center';
    ctx.fillText(message, W / 2, 178);
    ctx.restore();
  }

  // wrong-way / offroad hint
  if (Math.abs(r.offset) > 1.02 && r.speed > 600) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFF ROAD — SLOW!', W / 2, 236);
  }
}

function drawCountdown() {
  const t = countdownT; // 3.6 -> 0
  const lit = t > 2.7 ? 1 : t > 1.8 ? 2 : t > 0.9 ? 3 : 0;
  const go = t <= 0.9;
  panel(W / 2 - 190, 92, 380, 152);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(go ? 'GO!' : 'GET READY…', W / 2, 134);
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 - 84 + i * 84;
    const on = go || i < lit;
    ctx.fillStyle = go ? '#26c96a' : on ? '#e53935' : 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(cx, 178, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3; ctx.stroke();
    if (on) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(cx - 10, 167, 9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText('HOLD ↑ TO LAUNCH', W / 2, 232);
}

// ---------------------------------------------------------------- screens
const buttons = [];
function button(id, x, y, w, h, label, primary = false) {
  buttons.push({ id, x, y, w, h });
  ctx.fillStyle = primary ? '#ff7a1a' : 'rgba(14,42,58,0.88)';
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = primary ? '#ffd23e' : 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2.5;
  roundRect(x, y, w, h, 14); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawMenu(time) {
  buttons.length = 0;
  // title block
  panel(44, 40, 640, 196, 'rgba(10,36,52,0.82)');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb300';
  ellipseTitleFruit(118, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('PAPAYA BAY', 168, 112);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText('GRAND PRIX', 170, 164);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('8 karts · 3 laps · turbo chilis & coconut lobs', 170, 202);

  // paint picker
  panel(44, 256, 640, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('YOUR KART PAINT', 72, 292);
  PLAYER_PAINTS.forEach((paint, i) => {
    const cx = 108 + i * 102, cy = 332;
    buttons.push({ id: 'paint' + i, x: cx - 42, y: cy - 34, w: 84, h: 68 });
    ctx.fillStyle = paint.body;
    roundRect(cx - 38, cy - 26, 76, 52, 14); ctx.fill();
    ctx.fillStyle = paint.helmet;
    roundRect(cx - 38, cy - 26, 76, 15, 7); ctx.fill();
    if (i === playerColor) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 5;
      roundRect(cx - 44, cy - 32, 88, 64, 16); ctx.stroke();
    }
  });

  button('start', 44, 396, 308, 72, '▶  START RACE', true);
  button('help', 368, 396, 150, 72, 'HOW TO');
  button('sound', 534, 396, 150, 72, muted ? 'SOUND OFF' : 'SOUND ON');

  panel(44, 486, 640, 196);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('CONTROLS', 72, 524);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 20px system-ui, sans-serif';
  const lines = [
    '↑ / W accelerate      ↓ / S brake',
    '← → / A D steer       SHIFT or SPACE drift',
    'E or CLICK use item   P pause · R restart · M mute',
    'Hold mouse + move to steer with the mouse.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 72, 560 + i * 32));

  // track card with the field on it
  panel(948, 40, 288, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('THE CIRCUIT', 1092, 78);
  drawMinimap(1092, 216, 218, true);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('Lighthouse bend · palm esses', 1092, 338);
  ctx.fillText('beach plunge · final sweeper', 1092, 362);

  // rivals card
  panel(948, 390, 288, 292);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('THE FIELD', 1092, 428);
  ctx.textAlign = 'left';
  RACERS.slice(1).forEach((racer, i) => {
    const y = 462 + i * 31;
    ctx.fillStyle = racer.body;
    ctx.beginPath(); ctx.arc(986, y - 7, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(racer.driver, 1008, y);
  });
  void time;
}

function ellipseTitleFruit(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.35);
  ctx.fillStyle = '#ffb300';
  ctx.beginPath(); ctx.ellipse(0, 0, 30, 42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff8f00';
  ctx.beginPath(); ctx.ellipse(0, 4, 19, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4e342e';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(Math.sin(i * 2.3) * 9, -14 + i * 6, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#2e9e5b';
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.quadraticCurveTo(8, -58, 24, -56); ctx.stroke();
  ctx.restore();
}

function drawHelp() {
  buttons.length = 0;
  ctx.fillStyle = 'rgba(6,24,36,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(240, 66, 800, 588, 'rgba(10,36,52,0.96)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText('HOW TO RACE', W / 2, 132);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 21px system-ui, sans-serif';
  const lines = [
    'Finish 3 laps of Papaya Bay ahead of 7 rival karts.',
    'Drive through the glowing crates to draw an item, then',
    'press E (or click) to fire it:',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 310, 184 + i * 32));
  ITEM_KEYS.forEach((kind, i) => {
    const y = 306 + i * 62;
    drawItemIcon(ctx, kind, 356, y - 12, 62);
    ctx.fillStyle = '#ffd23e';
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText(ITEMS[kind].label, 404, y - 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 19px system-ui, sans-serif';
    const desc = {
      chili: 'a burst of turbo speed with exhaust flames',
      coconut: 'lobs ahead and homes onto the next kart',
      bubble: 'a shield that blocks one hit',
      peel: 'dropped behind you — rivals slip and spin',
    }[kind];
    ctx.fillText(desc, 404, y + 12);
  });
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('Drift through bends (SHIFT + steer) to charge a mini-turbo,', 310, 566);
  ctx.fillText('hit the blue boost pads, and keep off the sand — it is slow!', 310, 598);
  button('closeHelp', W / 2 - 110, 616 - 34, 220, 56, 'GOT IT', true);
}

function drawFinish(time) {
  buttons.length = 0;
  const order = standings();
  const place = placeOf(player());
  ctx.fillStyle = 'rgba(6,24,36,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(150, 36, 980, 648, 'rgba(10,36,52,0.92)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(place === 1 ? '🏆 YOU WIN THE PAPAYA CUP!' : `FINISHED ${ordinal(place).toUpperCase()}!`, W / 2, 104);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText(`Your time ${fmtTime(player().finishTime)} · best lap ${fmtTime(bestLap)}`, W / 2, 574);

  // podium: 2nd, 1st, 3rd with their karts parked on top
  const podium = [order[1], order[0], order[2]];
  const heights = [86, 132, 62];
  podium.forEach((racer, i) => {
    if (!racer) return;
    const cx = W / 2 + (i - 1) * 252;
    const topY = 452 - heights[i];
    ctx.fillStyle = ['#90a4ae', '#ffd23e', '#c47b4a'][i];
    roundRect(cx - 104, topY, 208, heights[i], 10); ctx.fill();
    ctx.fillStyle = 'rgba(18,38,52,0.9)';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillText(String([2, 1, 3][i]), cx, topY + heights[i] - 18);
    drawKart(ctx, cx, topY + 6, 188, racer.art, { time, number: racer.index + 1, lean: 0 });
    ctx.fillStyle = 'rgba(10,36,52,0.88)';
    roundRect(cx - 82, topY - 196, 164, 54, 12); ctx.fill();
    ctx.strokeStyle = racer.isPlayer ? '#ffd23e' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    roundRect(cx - 82, topY - 196, 164, 54, 12); ctx.stroke();
    ctx.fillStyle = racer.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText(racer.art.name, cx, topY - 170);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(racer.finished ? fmtTime(racer.finishTime) : 'still racing', cx, topY - 150);
  });

  // full results strip
  order.forEach((racer, i) => {
    const x = 196 + i * 114;
    ctx.fillStyle = racer.art.body;
    ctx.beginPath(); ctx.arc(x, 508, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = racer.isPlayer ? '#ffd23e' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = racer.isPlayer ? 4 : 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(String(i + 1), x, 514);
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(racer.art.name, x, 546);
  });

  button('again', W / 2 - 330, 584, 300, 68, '↻  RACE AGAIN', true);
  button('menu', W / 2 + 30, 584, 300, 68, 'MAIN MENU');
}

function drawPaused() {
  buttons.length = 0;
  ctx.fillStyle = 'rgba(6,24,36,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 250, 190, 500, 330, 'rgba(10,36,52,0.95)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, 272);
  button('resume', W / 2 - 170, 310, 340, 64, 'RESUME', true);
  button('restart', W / 2 - 170, 390, 340, 64, 'RESTART RACE');
  button('quit', W / 2 - 170, 470 - 8, 340, 56, 'QUIT TO MENU');
}

// ---------------------------------------------------------------- input
const keys = new Set();
let mouseSteer = 0;
let mouseDownAt = 0;
let mouseDownPos = null;
let pendingUseItem = false;

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * W / rect.width,
    y: (event.clientY - rect.top) * H / rect.height,
  };
}

function startCountdown() {
  resetRace(false);
  screen = 'countdown';
  countdownT = 3.6;
  countdownShown = 4;
  showHelp = false;
  announce('Countdown. Hold up to launch.');
}

function toMenu() {
  resetRace(true);
  screen = 'menu';
  showHelp = false;
  announce('Papaya Bay Grand Prix menu.');
}

function handleButton(id) {
  audio.unlock();
  audio.click();
  if (id.startsWith('paint')) {
    playerColor = Number(id.slice(5));
    Object.assign(player().art, PLAYER_PAINTS[playerColor]);
  } else if (id === 'start' || id === 'again' || id === 'restart') startCountdown();
  else if (id === 'help') showHelp = true;
  else if (id === 'closeHelp') showHelp = false;
  else if (id === 'sound') { muted = !muted; audio.setMuted(muted); }
  else if (id === 'menu' || id === 'quit') toMenu();
  else if (id === 'resume') screen = 'race';
}

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  const pos = canvasPos(event);
  mouseDownAt = performance.now();
  mouseDownPos = pos;
  for (const b of buttons) {
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) {
      handleButton(b.id);
      mouseDownPos = null;
      return;
    }
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (!mouseDownPos) { mouseSteer = 0; return; }
  const pos = canvasPos(event);
  mouseSteer = Math.max(-1, Math.min(1, (pos.x - W / 2) / 260));
});
canvas.addEventListener('pointerup', (event) => {
  const wasDown = mouseDownPos;
  mouseDownPos = null;
  mouseSteer = 0;
  if (wasDown && screen === 'race' && performance.now() - mouseDownAt < 260) {
    const pos = canvasPos(event);
    if (Math.hypot(pos.x - wasDown.x, pos.y - wasDown.y) < 14) pendingUseItem = true;
  }
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.unlock();
  if (key === 'e' && screen === 'race') pendingUseItem = true;
  if (key === 'm') { muted = !muted; audio.setMuted(muted); }
  if (key === 'p' || key === 'escape') {
    if (screen === 'race') screen = 'paused';
    else if (screen === 'paused') screen = 'race';
    else if (showHelp) showHelp = false;
  }
  if (key === 'r' && (screen === 'race' || screen === 'paused' || screen === 'finish')) startCountdown();
  if ((key === 'enter' || key === ' ') && screen === 'menu' && !showHelp) startCountdown();
  keys.add(key);
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'race') screen = 'paused';
});

function readInput() {
  let steer = 0;
  if (keys.has('arrowleft') || keys.has('a')) steer -= 1;
  if (keys.has('arrowright') || keys.has('d')) steer += 1;
  if (steer === 0 && mouseSteer !== 0) steer = Math.sign(mouseSteer);
  const input = {
    steer,
    accel: keys.has('arrowup') || keys.has('w'),
    brake: keys.has('arrowdown') || keys.has('s'),
    drift: keys.has('shift') || keys.has(' '),
    useItem: pendingUseItem,
  };
  pendingUseItem = false;
  return input;
}

// ---------------------------------------------------------------- loop + shots
let simTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || STEP);
  frame.last = now;
  simTime += dt;

  if (screen === 'menu') {
    updateRace(STEP, autopilotInput());
    if (player().dist > TRACK_LEN * 2) resetRace(true);
  } else if (screen === 'countdown') {
    countdownT -= dt;
    const shown = Math.ceil(countdownT - 0.9);
    if (shown !== countdownShown && shown >= 0) {
      countdownShown = shown;
      audio.beep(shown === 0);
    }
    // revving on the grid: karts creep and bounce, engines warm
    for (const r of racers) r.lean = Math.sin(simTime * 7 + r.index * 2) * 0.05;
    if (countdownT <= 0) {
      screen = 'race';
      lapStart = 0;
      showMessage('GO!', 1.1);
      announce('Go! Lap 1 of 3.');
    }
  } else if (screen === 'race') {
    let remaining = dt;
    while (remaining > 0 && screen === 'race') {
      const step = Math.min(STEP, remaining);
      updateRace(step, readInput());
      remaining -= step;
    }
  } else if (screen === 'finish') {
    updateRace(STEP, autopilotInput());
    if (Math.random() < 0.03) spawnConfetti(8);
  }

  renderWorld(simTime);
  if (screen === 'menu') {
    drawMenu(simTime);
    if (showHelp) drawHelp();
  } else if (screen === 'countdown') {
    drawHUD(simTime);
    drawCountdown();
  } else if (screen === 'race') {
    drawHUD(simTime);
  } else if (screen === 'paused') {
    drawHUD(simTime);
    drawPaused();
  } else if (screen === 'finish') {
    drawFinish(simTime);
  }
}

function stageShot(name) {
  resetRace(false);
  if (name === 'grid') {
    screen = 'countdown';
    countdownT = 2.2; // two red lights lit
    simTime = 4;
    return;
  }
  screen = 'race';
  const targetSeconds = name === 'boost' ? 47 : name === 'finish' ? 420 : 21;
  let steps = 0;
  const maxSteps = targetSeconds / STEP;
  while (steps < maxSteps) {
    const input = autopilotInput();
    // Screenshot autopilot fires items promptly so the action reads on camera.
    if (player().item && steps % 150 === 0) input.useItem = true;
    updateRace(STEP, input);
    steps += 1;
    if (name === 'finish' && screen === 'finish') break;
    if (name !== 'finish' && screen === 'finish') break;
  }
  simTime = raceTime;
  if (name === 'boost' && screen === 'race') {
    // Catch the exact moment of a turbo-chili burn with a coconut in flight.
    player().boostT = 2.2;
    player().speed = MAX_SPEED * 1.32;
    player().item = 'bubble';
    projectiles.push({ dist: player().dist + 2700, offset: player().offset + 0.35, owner: 0, speed: MAX_SPEED * 1.55 });
    showMessage('TURBO CHILI!', 2.4);
    for (let i = 0; i < 26; i++) spawnSparks(1.4);
  }
  if (name === 'race' && screen === 'race' && !player().item) player().item = 'chili';
  if (name === 'finish') {
    screen = 'finish';
    spawnConfetti(150);
    for (let i = 0; i < 90; i++) updateParticles(STEP);
  }
}

resetRace(true);
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
  let painted = 0;
  const paint = () => {
    renderWorld(simTime);
    if (screen === 'menu') drawMenu(simTime);
    else if (screen === 'countdown') { drawHUD(simTime); drawCountdown(); }
    else if (screen === 'finish') drawFinish(simTime);
    else drawHUD(simTime);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  announce('Papaya Bay Grand Prix. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}
