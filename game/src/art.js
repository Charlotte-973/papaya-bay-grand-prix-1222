// All of Papaya Bay's art is drawn with canvas paths at runtime: karts, drivers,
// palms, grandstands, item crates and icons. No image files, no network.

export const RACERS = [
  { name: 'YOU', driver: 'Kiko the Fox', body: '#ff7a1a', dark: '#c24e00', helmet: '#ffd23e', skin: '#f4a259' },
  { name: 'MIRA', driver: 'Mira the Macaw', body: '#19b5c9', dark: '#0c7d8f', helmet: '#ff4d6d', skin: '#ffe0b5' },
  { name: 'BRUNO', driver: 'Bruno the Bear', body: '#7c4dff', dark: '#4a2bb3', helmet: '#69f0ae', skin: '#a9744f' },
  { name: 'SUKI', driver: 'Suki the Cat', body: '#ff4d8d', dark: '#c2185b', helmet: '#ffffff', skin: '#ffd9c0' },
  { name: 'OTTO', driver: 'Otto the Otter', body: '#26c96a', dark: '#14804a', helmet: '#ffea00', skin: '#c68b59' },
  { name: 'ZARA', driver: 'Zara the Zebra', body: '#f5f5f5', dark: '#37474f', helmet: '#26c6da', skin: '#eceff1' },
  { name: 'PACO', driver: 'Paco the Toucan', body: '#ffb300', dark: '#c68400', helmet: '#283593', skin: '#37474f' },
  { name: 'LUNA', driver: 'Luna the Lemur', body: '#5e35b1', dark: '#311b92', helmet: '#ffccbc', skin: '#bcaaa4' },
];

export const ITEMS = {
  chili: { label: 'TURBO CHILI', color: '#ff3d00' },
  coconut: { label: 'COCONUT LOB', color: '#8d6e63' },
  bubble: { label: 'BUBBLE SHIELD', color: '#4fc3f7' },
  peel: { label: 'PAPAYA PEEL', color: '#ffb300' },
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// A kart seen from behind, ground contact at (x, y), `w` px wide. `lean` tilts the
// body into corners, `flame` 0..1 draws exhaust fire, `spin` rotates a crashed kart.
export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const u = w / 100;
  ctx.save();
  ctx.translate(x, y);
  ellipse(ctx, 0, -2 * u, 52 * u, 9 * u, 'rgba(20,30,40,0.35)');
  if (opts.spin) ctx.rotate(opts.spin);
  ctx.rotate((opts.lean || 0) * 0.10);
  ctx.translate(0, (opts.bounce || 0) * u);

  // exhaust flames behind everything
  if (opts.flame > 0.03) {
    for (const sx of [-17, 17]) {
      const len = (26 + opts.flame * 46) * u * (0.85 + 0.3 * Math.sin((opts.time || 0) * 40 + sx));
      const grad = ctx.createLinearGradient(sx * u, -14 * u, sx * u, -14 * u + len);
      grad.addColorStop(0, 'rgba(255,255,220,0.95)');
      grad.addColorStop(0.35, 'rgba(255,170,0,0.9)');
      grad.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo((sx - 6) * u, -16 * u);
      ctx.lineTo((sx + 6) * u, -16 * u);
      ctx.lineTo(sx * u, -16 * u + len);
      ctx.closePath();
      ctx.fill();
    }
  }

  // rear wheels with hub caps and tread ticks
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#1b1e26';
    rr(ctx, sx * 38 * u - 11 * u, -34 * u, 22 * u, 34 * u, 7 * u); ctx.fill();
    ctx.fillStyle = '#2c303c';
    rr(ctx, sx * 38 * u - 11 * u, -34 * u, 6 * u, 34 * u, 3 * u); ctx.fill();
    ellipse(ctx, sx * 38 * u, -13 * u, 6.5 * u, 6.5 * u, '#cfd8dc');
    ellipse(ctx, sx * 38 * u, -13 * u, 3 * u, 3 * u, racer.dark);
    // front wheels peeking out ahead
    ctx.fillStyle = '#22252f';
    rr(ctx, sx * 33 * u - 7 * u, -46 * u, 14 * u, 20 * u, 5 * u); ctx.fill();
  }

  // chassis, nose cone and side pods
  ctx.fillStyle = racer.dark;
  rr(ctx, -34 * u, -30 * u, 68 * u, 18 * u, 7 * u); ctx.fill();
  ctx.fillStyle = racer.body;
  rr(ctx, -36 * u, -40 * u, 72 * u, 20 * u, 9 * u); ctx.fill();
  ctx.beginPath(); // nose
  ctx.moveTo(-17 * u, -40 * u); ctx.lineTo(17 * u, -40 * u);
  ctx.lineTo(11 * u, -58 * u); ctx.lineTo(-11 * u, -58 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  rr(ctx, -30 * u, -39 * u, 60 * u, 5 * u, 2.5 * u); ctx.fill();
  // racing stripe
  ctx.fillStyle = racer.helmet;
  rr(ctx, -5 * u, -58 * u, 10 * u, 38 * u, 3 * u); ctx.fill();
  // number plate
  ctx.fillStyle = '#ffffff';
  rr(ctx, -13 * u, -34 * u, 26 * u, 17 * u, 3 * u); ctx.fill();
  ctx.fillStyle = '#263238';
  ctx.font = `900 ${15 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(opts.number ?? 1), 0, -25 * u);
  // exhaust pipes
  ctx.fillStyle = '#90a4ae';
  rr(ctx, -22 * u, -20 * u, 10 * u, 7 * u, 3 * u); ctx.fill();
  rr(ctx, 12 * u, -20 * u, 10 * u, 7 * u, 3 * u); ctx.fill();
  ellipse(ctx, -17 * u, -16.5 * u, 3.4 * u, 2.6 * u, '#37474f');
  ellipse(ctx, 17 * u, -16.5 * u, 3.4 * u, 2.6 * u, '#37474f');
  // rear spoiler on struts
  ctx.fillStyle = racer.dark;
  rr(ctx, -26 * u, -52 * u, 5 * u, 16 * u, 2 * u); ctx.fill();
  rr(ctx, 21 * u, -52 * u, 5 * u, 16 * u, 2 * u); ctx.fill();
  ctx.fillStyle = racer.body;
  rr(ctx, -40 * u, -60 * u, 80 * u, 9 * u, 4 * u); ctx.fill();
  ctx.fillStyle = racer.helmet;
  rr(ctx, -40 * u, -60 * u, 80 * u, 3.4 * u, 1.7 * u); ctx.fill();

  // seat + driver torso + arms to the wheel
  ctx.fillStyle = '#263238';
  rr(ctx, -17 * u, -66 * u, 34 * u, 30 * u, 8 * u); ctx.fill();
  ctx.fillStyle = racer.dark;
  rr(ctx, -14 * u, -70 * u, 28 * u, 30 * u, 9 * u); ctx.fill();
  ctx.strokeStyle = racer.dark;
  ctx.lineWidth = 8 * u; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-13 * u, -62 * u); ctx.lineTo(-21 * u, -50 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(13 * u, -62 * u); ctx.lineTo(21 * u, -50 * u); ctx.stroke();
  ellipse(ctx, -21 * u, -50 * u, 4.6 * u, 4.6 * u, racer.skin);
  ellipse(ctx, 21 * u, -50 * u, 4.6 * u, 4.6 * u, racer.skin);

  // helmet with ears / crest, stripe and visor band
  const hy = -84 * u;
  ctx.fillStyle = racer.helmet;
  ctx.beginPath(); // ears
  ctx.moveTo(-15 * u, hy - 8 * u); ctx.lineTo(-19 * u, hy - 26 * u); ctx.lineTo(-4 * u, hy - 15 * u);
  ctx.moveTo(15 * u, hy - 8 * u); ctx.lineTo(19 * u, hy - 26 * u); ctx.lineTo(4 * u, hy - 15 * u);
  ctx.fill();
  ellipse(ctx, 0, hy, 17 * u, 16 * u, racer.helmet);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, hy, 17 * u, 16 * u, 0, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = racer.body;
  ctx.fillRect(-4.5 * u, hy - 17 * u, 9 * u, 34 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(-14 * u, hy - 14 * u, 6 * u, 20 * u);
  ctx.fillStyle = 'rgba(38,50,56,0.85)';
  ctx.fillRect(-17 * u, hy + 6 * u, 34 * u, 5 * u);
  ctx.restore();

  if (opts.shield) {
    ctx.strokeStyle = 'rgba(120,220,255,0.9)';
    ctx.lineWidth = 3 * u;
    ctx.fillStyle = 'rgba(120,220,255,0.16)';
    ctx.beginPath(); ctx.ellipse(0, -52 * u, 56 * u, 58 * u, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ellipse(ctx, -22 * u, -88 * u, 12 * u, 6 * u, 'rgba(255,255,255,0.55)');
  }
  ctx.restore();
}

// Roadside sprites. (x, y) is the ground point, h the drawn height in px.
export function drawSprite(ctx, kind, x, y, h, time = 0, seed = 0) {
  const u = h / 100;
  ctx.save();
  ctx.translate(x, y);
  switch (kind) {
    case 'palm': {
      ellipse(ctx, 4 * u, 0, 26 * u, 5 * u, 'rgba(20,40,30,0.25)');
      ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 7 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8 * u, -52 * u, 20 * u, -88 * u); ctx.stroke();
      ctx.strokeStyle = '#a1887f'; ctx.lineWidth = 2.4 * u;
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        ctx.beginPath();
        ctx.moveTo((8 * t * t + 12 * t) * u - 3 * u, -88 * t * u);
        ctx.lineTo((8 * t * t + 12 * t) * u + 3 * u, -88 * t * u - 3 * u);
        ctx.stroke();
      }
      const sway = Math.sin(time * 1.3 + seed) * 3 * u;
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI * (0.08 + i * 0.14);
        const ex = 20 * u + Math.cos(a) * 46 * u + sway;
        const ey = -88 * u + Math.sin(a) * 30 * u + 16 * u;
        ctx.strokeStyle = i % 2 ? '#2e9e5b' : '#37b96a';
        ctx.lineWidth = 5 * u;
        ctx.beginPath();
        ctx.moveTo(20 * u, -88 * u);
        ctx.quadraticCurveTo(20 * u + Math.cos(a) * 30 * u, -88 * u + Math.sin(a) * 34 * u - 8 * u, ex, ey);
        ctx.stroke();
      }
      ellipse(ctx, 16 * u, -84 * u, 5 * u, 5 * u, '#6d4c41');
      ellipse(ctx, 25 * u, -83 * u, 5 * u, 5 * u, '#795548');
      break;
    }
    case 'bush': {
      ellipse(ctx, 0, 0, 30 * u, 6 * u, 'rgba(20,40,30,0.25)');
      for (const [bx, by, br, c] of [[-18, -14, 17, '#2e8b57'], [0, -22, 21, '#35a465'], [19, -13, 16, '#2e8b57'], [-6, -30, 14, '#43bb74']]) {
        ellipse(ctx, bx * u, by * u, br * u, br * 0.78 * u, c);
      }
      for (let i = 0; i < 7; i++) {
        const fx = Math.sin(seed * 7 + i * 2.4) * 22 * u;
        const fy = (-14 - (i % 3) * 9) * u;
        ellipse(ctx, fx, fy, 3.4 * u, 3.4 * u, i % 2 ? '#ff5d8f' : '#ffd23e');
        ellipse(ctx, fx, fy, 1.4 * u, 1.4 * u, '#fff3e0');
      }
      break;
    }
    case 'rock': {
      ellipse(ctx, 0, 0, 30 * u, 6 * u, 'rgba(20,40,30,0.25)');
      ctx.fillStyle = '#78909c';
      ctx.beginPath();
      ctx.moveTo(-30 * u, 0); ctx.lineTo(-18 * u, -26 * u); ctx.lineTo(2 * u, -38 * u);
      ctx.lineTo(22 * u, -22 * u); ctx.lineTo(30 * u, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#90a4ae';
      ctx.beginPath();
      ctx.moveTo(-18 * u, -26 * u); ctx.lineTo(2 * u, -38 * u); ctx.lineTo(10 * u, -12 * u);
      ctx.lineTo(-8 * u, -8 * u); ctx.closePath(); ctx.fill();
      ellipse(ctx, 4 * u, -34 * u, 12 * u, 4 * u, '#43bb74');
      break;
    }
    case 'torch': {
      ctx.strokeStyle = '#6d4c41'; ctx.lineWidth = 4.5 * u; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -52 * u); ctx.stroke();
      ctx.fillStyle = '#4e342e';
      ctx.beginPath(); ctx.moveTo(-8 * u, -52 * u); ctx.lineTo(8 * u, -52 * u); ctx.lineTo(4 * u, -66 * u); ctx.lineTo(-4 * u, -66 * u); ctx.closePath(); ctx.fill();
      const flick = Math.sin(time * 11 + seed * 5) * 3 * u;
      const grad = ctx.createRadialGradient(0, -74 * u, 1, 0, -74 * u, 22 * u);
      grad.addColorStop(0, 'rgba(255,240,180,0.95)');
      grad.addColorStop(0.4, 'rgba(255,150,0,0.85)');
      grad.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-8 * u, -64 * u);
      ctx.quadraticCurveTo(flick, -96 * u, 8 * u, -64 * u);
      ctx.quadraticCurveTo(0, -56 * u, -8 * u, -64 * u);
      ctx.fill();
      break;
    }
    case 'umbrella': {
      ctx.strokeStyle = '#eceff1'; ctx.lineWidth = 3.4 * u;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4 * u, -58 * u); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#ff5d8f' : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(4 * u, -62 * u);
        ctx.arc(4 * u, -58 * u, 40 * u, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6);
        ctx.closePath(); ctx.fill();
      }
      ellipse(ctx, 16 * u, -3 * u, 15 * u, 4 * u, '#26c6da');
      break;
    }
    case 'flag': {
      ctx.strokeStyle = '#eceff1'; ctx.lineWidth = 3 * u;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -96 * u); ctx.stroke();
      const wave = Math.sin(time * 6 + seed * 3) * 4 * u;
      const cols = ['#ff5252', '#ffd23e', '#26c96a', '#29b6f6'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = cols[(i + Math.floor(seed)) % 4];
        ctx.beginPath();
        ctx.moveTo(0, (-96 + i * 8) * u);
        ctx.quadraticCurveTo(16 * u, (-94 + i * 8) * u + wave, 30 * u, (-90 + i * 8) * u + wave);
        ctx.lineTo(30 * u, (-83 + i * 8) * u + wave);
        ctx.quadraticCurveTo(16 * u, (-86 + i * 8) * u + wave, 0, (-88 + i * 8) * u);
        ctx.fill();
      }
      break;
    }
    case 'grandstand': {
      ellipse(ctx, 0, 0, 95 * u, 8 * u, 'rgba(20,40,30,0.25)');
      ctx.fillStyle = '#546e7a';
      rr(ctx, -92 * u, -58 * u, 184 * u, 58 * u, 4 * u); ctx.fill();
      const crowd = ['#ff8a65', '#ffd54f', '#4fc3f7', '#aed581', '#f48fb1', '#ffffff', '#ff5252', '#80cbc4'];
      for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 26; i++) {
          const bob = Math.sin(time * 5 + i * 1.7 + row) > 0.55 ? -2.4 * u : 0;
          ellipse(ctx, (-84 + i * 6.7) * u, (-16 - row * 9) * u + bob, 2.7 * u, 3.1 * u,
            crowd[(i * 3 + row * 5 + Math.floor(seed)) % crowd.length]);
        }
      }
      ctx.fillStyle = '#ff7043';
      ctx.beginPath();
      ctx.moveTo(-100 * u, -58 * u); ctx.lineTo(100 * u, -58 * u); ctx.lineTo(84 * u, -78 * u); ctx.lineTo(-84 * u, -78 * u);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${13 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('PAPAYA BAY GP', 0, -67 * u);
      break;
    }
    case 'balloon': {
      const bob = Math.sin(time * 0.8 + seed) * 5 * u;
      ctx.translate(0, bob);
      ctx.strokeStyle = 'rgba(60,60,60,0.6)'; ctx.lineWidth = 1.6 * u;
      ctx.beginPath(); ctx.moveTo(-8 * u, -18 * u); ctx.lineTo(0, 0); ctx.moveTo(8 * u, -18 * u); ctx.lineTo(0, 0); ctx.stroke();
      ctx.fillStyle = '#8d6e63';
      rr(ctx, -9 * u, -20 * u, 18 * u, 14 * u, 2 * u); ctx.fill();
      const stripes = ['#ff5252', '#ffd23e', '#26c96a', '#29b6f6', '#ab47bc'];
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = stripes[i];
        ctx.beginPath();
        ctx.ellipse(0, -62 * u, (34 - Math.abs(i - 2) * 9) * u, 42 * u, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ellipse(ctx, -12 * u, -84 * u, 9 * u, 15 * u, 'rgba(255,255,255,0.35)');
      break;
    }
    case 'lighthouse': {
      ellipse(ctx, 0, 0, 34 * u, 7 * u, 'rgba(20,40,30,0.25)');
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#e53935';
        const wTop = (17 - i * 1.6) * u, wBot = (18.6 - i * 1.6) * u;
        ctx.beginPath();
        ctx.moveTo(-wBot, -i * 17 * u); ctx.lineTo(wBot, -i * 17 * u);
        ctx.lineTo(wTop, -(i + 1) * 17 * u); ctx.lineTo(-wTop, -(i + 1) * 17 * u);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#37474f';
      rr(ctx, -11 * u, -96 * u, 22 * u, 12 * u, 2 * u); ctx.fill();
      ellipse(ctx, 0, -90 * u, 6 * u, 5 * u, '#fff59d');
      ctx.fillStyle = '#263238';
      ctx.beginPath(); ctx.moveTo(-14 * u, -96 * u); ctx.lineTo(14 * u, -96 * u); ctx.lineTo(0, -110 * u); ctx.closePath(); ctx.fill();
      break;
    }
    case 'board': {
      ctx.fillStyle = '#5d4037';
      rr(ctx, -34 * u, -46 * u, 7 * u, 46 * u, 2 * u); ctx.fill();
      rr(ctx, 27 * u, -46 * u, 7 * u, 46 * u, 2 * u); ctx.fill();
      ctx.fillStyle = '#00838f';
      rr(ctx, -58 * u, -96 * u, 116 * u, 54 * u, 6 * u); ctx.fill();
      ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3.4 * u;
      rr(ctx, -54 * u, -92 * u, 108 * u, 46 * u, 4 * u); ctx.stroke();
      ellipse(ctx, -36 * u, -69 * u, 11 * u, 14 * u, '#ffb300');
      ellipse(ctx, -36 * u, -69 * u, 6 * u, 8 * u, '#ff8f00');
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${16 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('PAPAYA', 12 * u, -79 * u);
      ctx.fillText('BAY GP', 12 * u, -59 * u);
      break;
    }
    case 'signL': case 'signR': {
      ctx.fillStyle = '#455a64';
      rr(ctx, -3 * u, -42 * u, 6 * u, 42 * u, 2 * u); ctx.fill();
      ctx.fillStyle = '#ffd23e';
      rr(ctx, -30 * u, -78 * u, 60 * u, 38 * u, 5 * u); ctx.fill();
      ctx.strokeStyle = '#263238'; ctx.lineWidth = 3 * u;
      rr(ctx, -30 * u, -78 * u, 60 * u, 38 * u, 5 * u); ctx.stroke();
      ctx.fillStyle = '#263238';
      const dir = kind === 'signR' ? 1 : -1;
      for (const off of [-14, 6]) {
        ctx.beginPath();
        ctx.moveTo((off - 4 * dir) * u, -72 * u);
        ctx.lineTo((off + 10 * dir) * u, -59 * u);
        ctx.lineTo((off - 4 * dir) * u, -46 * u);
        ctx.lineTo((off - 10 * dir) * u, -59 * u);
        ctx.closePath(); ctx.fill();
      }
      break;
    }
    default: break;
  }
  ctx.restore();
}

// Floating item crate on the asphalt: a glowing gift box with a "?" medallion.
export function drawCrate(ctx, x, y, w, time = 0) {
  const u = w / 100;
  const bob = Math.sin(time * 3.2 + x * 0.01) * 6 * u;
  ctx.save();
  ctx.translate(x, y + bob);
  ellipse(ctx, 0, -bob + 2 * u, 34 * u, 7 * u, 'rgba(20,30,40,0.3)');
  const glow = ctx.createRadialGradient(0, -34 * u, 4 * u, 0, -34 * u, 58 * u);
  glow.addColorStop(0, 'rgba(255,220,90,0.55)');
  glow.addColorStop(1, 'rgba(255,220,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, -34 * u, 58 * u, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(0, -68 * u, 0, 0);
  grad.addColorStop(0, '#ffe082');
  grad.addColorStop(1, '#fb8c00');
  ctx.fillStyle = grad;
  rr(ctx, -32 * u, -64 * u, 64 * u, 60 * u, 9 * u); ctx.fill();
  ctx.strokeStyle = '#e65100'; ctx.lineWidth = 4 * u;
  rr(ctx, -32 * u, -64 * u, 64 * u, 60 * u, 9 * u); ctx.stroke();
  ctx.fillStyle = '#e65100';
  ctx.fillRect(-5 * u, -64 * u, 10 * u, 60 * u);
  ctx.fillRect(-32 * u, -39 * u, 64 * u, 9 * u);
  ellipse(ctx, 0, -34 * u, 15 * u, 15 * u, '#ffffff');
  ctx.fillStyle = '#e65100';
  ctx.font = `900 ${24 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, -33 * u);
  // sparkles
  ctx.fillStyle = 'rgba(255,255,200,0.95)';
  for (let i = 0; i < 4; i++) {
    const a = time * 2.4 + i * Math.PI / 2;
    const sx = Math.cos(a) * 44 * u, sy = -34 * u + Math.sin(a) * 30 * u;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 6 * u); ctx.lineTo(sx + 2 * u, sy); ctx.lineTo(sx, sy + 6 * u); ctx.lineTo(sx - 2 * u, sy);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawItemIcon(ctx, kind, x, y, s) {
  const u = s / 100;
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'chili') {
    ctx.fillStyle = '#e53935';
    ctx.beginPath();
    ctx.moveTo(-6 * u, -34 * u);
    ctx.quadraticCurveTo(38 * u, -18 * u, 30 * u, 22 * u);
    ctx.quadraticCurveTo(24 * u, 46 * u, -8 * u, 40 * u);
    ctx.quadraticCurveTo(16 * u, 26 * u, 8 * u, -2 * u);
    ctx.quadraticCurveTo(2 * u, -24 * u, -6 * u, -34 * u);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(14 * u, -8 * u, 6 * u, 16 * u, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2e9e5b'; ctx.lineWidth = 8 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6 * u, -34 * u); ctx.quadraticCurveTo(-16 * u, -50 * u, -30 * u, -46 * u); ctx.stroke();
    ellipse(ctx, -4 * u, -36 * u, 13 * u, 8 * u, '#37b96a');
  } else if (kind === 'coconut') {
    ellipse(ctx, 0, 4 * u, 34 * u, 36 * u, '#6d4c41');
    ellipse(ctx, -11 * u, -12 * u, 13 * u, 16 * u, 'rgba(255,255,255,0.28)');
    for (const [ex, ey] of [[-10, -20], [10, -20], [0, -8]]) ellipse(ctx, ex * u, ey * u, 4.4 * u, 4.4 * u, '#3e2723');
    ctx.strokeStyle = '#4e342e'; ctx.lineWidth = 3 * u;
    ctx.beginPath(); ctx.arc(0, 10 * u, 22 * u, 0.25, Math.PI - 0.25); ctx.stroke();
  } else if (kind === 'bubble') {
    const grad = ctx.createRadialGradient(-14 * u, -18 * u, 4 * u, 0, 0, 42 * u);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(140,220,255,0.55)');
    grad.addColorStop(1, 'rgba(60,160,255,0.75)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 40 * u, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3 * u;
    ctx.beginPath(); ctx.arc(0, 0, 40 * u, 0, Math.PI * 2); ctx.stroke();
    ellipse(ctx, -16 * u, -20 * u, 12 * u, 7 * u, 'rgba(255,255,255,0.9)');
    ellipse(ctx, 18 * u, 22 * u, 6 * u, 4 * u, 'rgba(255,255,255,0.6)');
  } else if (kind === 'peel') {
    ctx.fillStyle = '#ffb300';
    for (const a of [-0.9, -0.3, 0.35, 0.95]) {
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 6 * u);
      ctx.quadraticCurveTo(14 * u, -22 * u, 4 * u, -42 * u);
      ctx.quadraticCurveTo(-8 * u, -20 * u, -6 * u, 6 * u);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ellipse(ctx, 0, 14 * u, 30 * u, 12 * u, '#fb8c00');
    ellipse(ctx, 0, 10 * u, 20 * u, 8 * u, '#ffe082');
    ctx.strokeStyle = '#2e9e5b'; ctx.lineWidth = 6 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -2 * u); ctx.lineTo(2 * u, -18 * u); ctx.stroke();
  }
  ctx.restore();
}
