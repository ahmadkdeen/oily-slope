// POWDER PEAK: alpine snowboard-style mountain. Summit powder bowl -> cornice -> THE PIPE (halfpipe gully) ->
// glacier switchbacks -> frozen lake crossing -> snowy bridge -> pine forest glade under the chairlift ->
// forest switchbacks -> lodge village finish. Original layout, names and art (Cool Boarders feel only).
// Owner: snow track engineer. TrackDef API: see the comment at the top of js3d/world.js and CONTRACT3D.md.
//
// Surfaces added (race.js SURFACES must learn them; unknown names act as dirt):
//   packed (groomed trail), snow (off-piste powder), ice (lake, icy patches, ICE CHUTE)
// Collider kinds added: 'tower' (chairlift towers), 'chalet' (cabin walls). Both carry h (hop-over height).
// Determinism: everything random draws from ctx.rnd (or a private mulberry32 for textures).

// ------------------------------------------------------------------ layout constants (segment indices)
const SEG = { bowl: 2, cornice1: 3, pipe: 5, swA0: 7, swA1: 8, swA2: 9, preLake: 10, lake: 11, iceExit: 12, iceRun: 13, glade: 16, swB0: 18, swB1: 19, swB2: 20, cornice2: 21, village: 24 };
const LAKE_B = 22;        // lake half width across the trail (m)
const LAKE_TRIM = 9;      // the ice ends this far inside the flat lake segment at both ends (m)
const LIFT_CLEAR = 6.5;   // half width of the tree-free corridor under the chairlift

function lakeInfo(ctx) {
  if (ctx._lake) return ctx._lake;
  const sg = ctx.segs[SEG.lake];
  const sc = sg.s0 + sg.L / 2, A = sg.L / 2 - LAKE_TRIM;
  const k = Math.floor(sc);
  return (ctx._lake = { sc, A, B: LAKE_B, LV: ctx.Y[k] + (ctx.Y[k + 1] - ctx.Y[k]) * (sc - k), s0: sc - A - 25, s1: sc + A + 25 });
}
// ellipse coordinate of a main-line locate result (1 at the ice edge)
function lakeE(q, L) { const a = (q.s - L.sc) / L.A, b = q.lat / L.B; return a * a + b * b; }

// icy stretches on the main trail: [segment, from frac, to frac]
const ICE_RUNS = [[SEG.preLake, 0.08, 0.95], [SEG.iceRun, 0.45, 0.97]];
function iceRanges(ctx) {
  if (ctx._iceR) return ctx._iceR;
  return (ctx._iceR = ICE_RUNS.map(([i, a, b]) => [ctx.sOf(i, a), ctx.sOf(i, b)]));
}
// the ICE CHUTE is ice only between its entry and the last 28 m (a grippy run-out so riders can turn back onto the main line)
const LBI = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
function chuteRunout(x, z, ctx) {
  const b = ctx.locateB(x, z, LBI);
  if (!b.found || b.over !== 0) return false;
  const br = ctx.branches[b.bi];
  return br.id === 'icechute' && (b.bt < 10 || b.bt > br.length - 28) && b.d < br.hw + 1.5;
}
// is a trail point at main locate q icy? (patchy, driven by noise; the PIPE floor has a narrow ice groove)
function icyAt(x, z, q, ctx) {
  const k = q.k, hw = ctx.HW[k];
  if (Math.abs(q.lat) > hw + 0.5 || q.over !== 0) return false;
  const pS0 = ctx.sOf(SEG.pipe, 0.35), pS1 = ctx.sOf(SEG.pipe, 0.95);
  if (q.s > pS0 && q.s < pS1 && Math.abs(q.lat) < 1.4 + 0.5 * ctx.noise.n2(x * 0.2, z * 0.2)) return true;
  for (const [a, b] of iceRanges(ctx)) {
    if (q.s < a || q.s > b) continue;
    const fade = ctx.smooth(a, a + 8, q.s) * ctx.smooth(b, b - 8, q.s);
    return ctx.noise.n2(x * 0.085 + 40, z * 0.085 - 12) * fade > 0.12;
  }
  return false;
}

// ------------------------------------------------------------------ geometry helpers (vertex coloured)
function snowPineGeo({ THREE, paint, merge }, lo = false) {
  const parts = [];
  if (!lo) parts.push(paint(new THREE.CylinderGeometry(0.16, 0.26, 2.0, 5, 1, true).translate(0, 1.0, 0), '#5a3a22'));
  const tiers = lo
    ? [[1.75, 3.6, 2.9, '#1d4f36'], [1.05, 2.8, 4.9, '#235c3e']]
    : [[1.8, 2.8, 2.6, '#1b4a33'], [1.4, 2.4, 3.9, '#1f553a'], [1.0, 2.1, 5.0, '#246041'], [0.55, 1.5, 6.0, '#2a6a48']];
  for (const [r, h, y, c] of tiers) {
    const seg = lo ? 5 : 7;
    parts.push(paint(new THREE.ConeGeometry(r, h, seg, 1, true).translate(0, y, 0), c));
    // snow load: a white cone hugging the upper part of each tier
    parts.push(paint(new THREE.ConeGeometry(r * 0.8, h * 0.62, seg, 1, true).translate(0, y + h * 0.2 + 0.02, 0).rotateY(0.3), '#f4f8ff'));
  }
  return merge(parts);
}
function snowRockGeo({ THREE, paint, merge, jitterGeo, seed }) {
  return merge([
    paint(jitterGeo(new THREE.IcosahedronGeometry(1, 0), 0.55, seed + 3).scale(1, 0.7, 1), '#7b8494'),
    paint(jitterGeo(new THREE.IcosahedronGeometry(0.82, 0), 0.4, seed + 9).scale(1, 0.32, 1).translate(0.05, 0.42, 0), '#f2f6fc'),
  ]);
}
function driftGeo({ THREE, paint, merge, jitterGeo }) {
  return merge([
    paint(jitterGeo(new THREE.IcosahedronGeometry(1.4, 0), 0.25, 11).scale(1.4, 0.38, 1).translate(0, 0.1, 0), '#f6f9ff'),
    paint(jitterGeo(new THREE.IcosahedronGeometry(0.9, 0), 0.3, 13).scale(1.1, 0.35, 1).translate(1.1, 0.05, 0.5), '#e8eff9'),
  ]);
}
// triangular prism roof along X: width w (across Z), length L (along X), height h, base at y0
function roofGeo(THREE, L, w, h, y0) {
  const x0 = -L / 2, x1 = L / 2, z0 = -w / 2, z1 = w / 2, yt = y0 + h;
  const v = [
    // two slopes
    x0, y0, z1, x1, y0, z1, x1, yt, 0, x0, y0, z1, x1, yt, 0, x0, yt, 0,
    x1, y0, z0, x0, y0, z0, x0, yt, 0, x1, y0, z0, x0, yt, 0, x1, yt, 0,
    // gables
    x0, y0, z0, x0, y0, z1, x0, yt, 0, x1, y0, z1, x1, y0, z0, x1, yt, 0,
    // underside
    x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z0, x1, y0, z1, x0, y0, z1,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
// a log chalet in local space (front faces +Z), footprint w x d, wall height h
function chaletParts(ctx, w, d, h, wallHex, trimHex, big = false) {
  const { THREE, paint } = ctx;
  const P = [];
  P.push(paint(new THREE.BoxGeometry(w + 0.4, 0.6, d + 0.4).translate(0, 0.0, 0), '#6d7381')); // stone footing
  P.push(paint(new THREE.BoxGeometry(w, h, d).translate(0, h / 2 + 0.3, 0), wallHex));
  // log bands
  for (let y = 0.9; y < h; y += 0.9) P.push(paint(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08).translate(0, y + 0.3, 0), trimHex));
  // roof: dark eave slab then the snow load
  const rh = d * 0.42, over = 0.9;
  P.push(paint(roofGeo(THREE, w + over * 2, d + over * 2, rh, h + 0.3).rotateY(0), '#4a2c1c'));
  P.push(paint(roofGeo(THREE, w + over * 2 - 0.1, d + over * 2 - 0.2, rh * 0.96, h + 0.48), '#f6f9ff'));
  // windows (warm light) and door on the front (+Z) and back
  const nWin = Math.max(2, Math.round(w / 2.6));
  for (let i = 0; i < nWin; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nWin);
    if (Math.abs(x) < 0.8 && !big) continue;
    for (const zf of [1, -1]) {
      P.push(paint(new THREE.BoxGeometry(1.0, 1.0, 0.12).translate(x, h * 0.55 + 0.3, zf * (d / 2 + 0.04)), '#ffd76a'));
      P.push(paint(new THREE.BoxGeometry(1.25, 0.14, 0.2).translate(x, h * 0.55 - 0.3, zf * (d / 2 + 0.08)), '#f6f9ff'));
      if (big) P.push(paint(new THREE.BoxGeometry(1.0, 1.0, 0.12).translate(x, h * 0.55 + 2.0, zf * (d / 2 + 0.04)), '#ffd76a'));
    }
  }
  P.push(paint(new THREE.BoxGeometry(1.2, 2.0, 0.14).translate(0, 1.3, d / 2 + 0.05), '#3b2416'));
  // chimney with a snow cap
  P.push(paint(new THREE.BoxGeometry(0.8, 2.4, 0.8).translate(w * 0.28, h + rh * 0.6 + 0.6, -d * 0.12), '#6d7381'));
  P.push(paint(new THREE.BoxGeometry(0.95, 0.22, 0.95).translate(w * 0.28, h + rh * 0.6 + 1.85, -d * 0.12), '#f6f9ff'));
  return P;
}

// banner atlas for the track's own signs: rows of 1024x128
const SIGN_ROWS = [
  ['THE PIPE', '#2f6fd6', '#ffffff'],
  ['FROZEN LAKE', '#9fdcf5', '#191535'],
  ['CORNICE DROP!', '#ff6a1a', '#ffffff'],
  ['POWDER PEAK', '#191535', '#ffdc24'],
  ['POWDER PEAK LODGE', '#7a2c1c', '#fff1c8'],
  ['ICE! SLOW DOWN', '#bfe6ff', '#c61d60'],
];
function signAtlas(ctx) {
  const { THREE, INK } = ctx;
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 128 * SIGN_ROWS.length;
  const g = cv.getContext('2d');
  const font = (document.fonts && [...document.fonts].some((f) => f.family === 'LilitaWorld')) ? 'LilitaWorld' : 'Arial Black, Impact, sans-serif';
  SIGN_ROWS.forEach(([text, bg, fg], i) => {
    const y0 = i * 128;
    g.fillStyle = bg; g.fillRect(0, y0, 1024, 128);
    // snowflake marks
    g.strokeStyle = fg; g.lineWidth = 5;
    for (const cx of [70, 954]) for (let a = 0; a < 3; a++) {
      const an = a * Math.PI / 3; g.beginPath();
      g.moveTo(cx - Math.cos(an) * 34, y0 + 64 - Math.sin(an) * 34); g.lineTo(cx + Math.cos(an) * 34, y0 + 64 + Math.sin(an) * 34); g.stroke();
    }
    let fs = 96; g.font = `${fs}px ${font}`;
    while (g.measureText(text).width > 760 && fs > 40) { fs -= 4; g.font = `${fs}px ${font}`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = fs * 0.16; g.strokeStyle = INK; g.lineJoin = 'round'; g.strokeText(text, 512, y0 + 68);
    g.fillStyle = fg; g.fillText(text, 512, y0 + 68);
    g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(4, y0 + 4, 1016, 120);
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function iceTexture(ctx) {
  const { THREE } = ctx;
  const r = ctx.mulberry32(ctx.seed * 131 + 555);
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g = cv.getContext('2d');
  g.fillStyle = '#c4e9f8'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) {
    const x = r() * 512, y = r() * 512, rad = 20 + r() * 70;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const c = r() < 0.5 ? '160,210,236' : '232,248,255';
    gr.addColorStop(0, `rgba(${c},0.55)`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // cracks: random walks, dark then a bright edge
  for (let i = 0; i < 26; i++) {
    let x = r() * 512, y = r() * 512, a = r() * 6.3;
    const pts = [[x, y]];
    for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 14; y += Math.sin(a) * 14; pts.push([x, y]); }
    for (const [w, c] of [[2.2, 'rgba(90,150,190,0.55)'], [0.9, 'rgba(255,255,255,0.8)']]) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
    }
  }
  // skate scratches
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 60; i++) { const x = r() * 512, y = r() * 512, a = r() * 6.3, L = 20 + r() * 60; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.4) * L * 0.5, y + Math.sin(a + 0.4) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------ the TrackDef
export default {
  id: 'snow',
  name: 'POWDER PEAK',
  theme: 'snow',
  blurb: 'Alpine powder, icy chutes and a frozen lake crossing down to the lodge village.',

  course: {
    // yaw = end heading (deg, + = left), gr = grade, hw = half width, cs = cross-slope, z = zone
    segments: [
      /* 0 */ { L: 70, yaw: 0, gr: 0.12, hw: 9, cs: 0, z: 0, f: { start: 1, fence: 1 } },
      /* 1 */ { L: 85, yaw: -25, gr: 0.44, hw: 7, cs: -0.3, z: 0, f: { tape: 1 } },
      /* 2 */ { L: 160, yaw: 8, gr: 0.3, hw: 20, cs: 0.08, z: 0, f: { meadow: 1, kick: [[0.25, 'a', 'kicker'], [0.5, 'b', 'double']] } },
      /* 3 */ { L: 80, yaw: 10, gr: 0.48, hw: 7, cs: 0.3, z: 0, wall: 16, f: { tape: 1, drop: [0.82, 2.8] } },
      /* 4 */ { L: 90, yaw: 16, gr: 0.42, hw: 6.5, cs: 0.3, z: 0, f: { kick: [[0.25, 0, 'kicker']] } },
      /* 5 */ { L: 120, yaw: -18, gr: 0.48, hw: 7, cs: 0, z: 1, f: { gully: 4.5 } },
      /* 6 */ { L: 72, yaw: -32, gr: 0.3, hw: 6.5, cs: -0.2, z: 1, f: { tape: 1 } },
      /* 7 */ { L: 98, yaw: -70, gr: 0.24, hw: 6, cs: 0, z: 1, wall: 9, f: { sw: 1, fenceDown: 1 } },
      /* 8 */ { L: 70, yaw: 68, gr: 0.16, hw: 8, cs: 0, z: 1, wall: 8, f: { sw: 1, hay: 1 } },
      /* 9 */ { L: 98, yaw: 68, gr: 0.24, hw: 6, cs: 0, z: 1, wall: 12, f: { sw: 1, fenceDown: 1 } },
      /* 10 */ { L: 70, yaw: 4, gr: 0.36, hw: 7, cs: 0, z: 1, f: { tape: 1 } },
      /* 11 */ { L: 115, yaw: 4, gr: 0.012, hw: 14, cs: 0, z: 1, wall: 7, sh: 8, f: { fence: 1 } },       // FROZEN LAKE
      /* 12 */ { L: 90, yaw: 28, gr: 0.45, hw: 6.5, cs: 0.3, z: 1, f: { kick: [[0.4, 0, 'kicker']] } },
      /* 13 */ { L: 92, yaw: 0, gr: 0.44, hw: 6.5, cs: -0.3, z: 1, f: { tape: 1 } },
      /* 14 */ { L: 50, yaw: 0, gr: 0.06, hw: 3.2, cs: 0, z: 1, f: { bridge: 1 } },
      /* 15 */ { L: 100, yaw: 22, gr: 0.45, hw: 7, cs: 0, z: 2, f: {} },
      /* 16 */ { L: 150, yaw: 6, gr: 0.28, hw: 20, cs: -0.08, z: 2, f: { meadow: 1, kick: [[0.25, 'b', 'kicker'], [0.58, 'a', 'gap']] } },
      /* 17 */ { L: 70, yaw: 36, gr: 0.3, hw: 6.5, cs: 0.1, z: 2, f: { tape: 1 } },
      /* 18 */ { L: 95, yaw: 70, gr: 0.24, hw: 6, cs: 0, z: 2, wall: 10, f: { sw: 1, fenceDown: 1 } },
      /* 19 */ { L: 70, yaw: -68, gr: 0.16, hw: 8, cs: 0, z: 2, wall: 8, f: { sw: 1, hay: 1 } },
      /* 20 */ { L: 95, yaw: -68, gr: 0.24, hw: 6, cs: 0, z: 2, wall: 9, f: { sw: 1, fenceDown: 1 } },
      /* 21 */ { L: 80, yaw: -12, gr: 0.42, hw: 7, cs: -0.25, z: 2, f: { drop: [0.55, 2.2] } },
      /* 22 */ { L: 100, yaw: 18, gr: 0.45, hw: 6.5, cs: 0.3, z: 2, f: { kick: [[0.55, 0, 'kicker']] } },
      /* 23 */ { L: 92, yaw: -22, gr: 0.36, hw: 7, cs: -0.2, z: 3, f: { tape: 1, hay: 1 } },
      /* 24 */ { L: 100, yaw: -4, gr: 0.2, hw: 12, cs: 0, z: 3, f: { fence: 1, kick: [[0.22, 0, 'quarter']] } },
      /* 25 */ { L: 80, yaw: 0, gr: 0.012, hw: 14, cs: 0, z: 3, f: { finish: 1, fence: 1 } },
    ],
    totalDrop: 760,
    finishY: 30,
    finishBack: 35,
    kickClear: 90,
  },

  zones: [
    { id: 'summit', valley: 0.55, palette: { g1: '#f7faff', g2: '#e3ecf7', d1: '#a9bbd3', d2: '#b9c8dc', r1: '#7d8796', r2: '#5a6272' },
      surface: { trail: 'packed', ground: 'snow', rock: 'rock' },
      scenery: { mix: { snowrock: 4, snowpine: 1, drift: 2 }, line: 0.55, far: 0.5, sparse: 0.07 } },
    { id: 'glacier', valley: 0.6, palette: { g1: '#f2f7ff', g2: '#dce8f6', d1: '#a4b7d0', d2: '#b4c4da', r1: '#7a8596', r2: '#56606f' },
      surface: { trail: 'packed', ground: 'snow', rock: 'rock' },
      scenery: { mix: { snowpine: 4, snowrock: 2, drift: 1 }, line: 0.9, far: 0.8, sparse: 0.08 } },
    { id: 'forest', valley: 0.45, palette: { g1: '#f4f8ff', g2: '#dfe8f4', d1: '#a8b8cf', d2: '#b8c5d9', r1: '#7b8290', r2: '#5c6370' },
      surface: { trail: 'packed', ground: 'snow', rock: 'rock' },
      scenery: { mix: { snowpine: 9, snowrock: 1, drift: 1 }, line: 1.05, far: 1.0, sparse: 0.09 } },
    { id: 'village', valley: 0.25, palette: { g1: '#f6f9ff', g2: '#e4ecf6', d1: '#adbcd1', d2: '#bdc9db', r1: '#80889a', r2: '#626a7a' },
      surface: { trail: 'packed', ground: 'snow', rock: 'rock' },
      scenery: { mix: { snowpine: 6, drift: 2 }, line: 0.7, far: 0.9, sparse: 0.05 } },
  ],

  // new names must be added to race.js SURFACES (the integrator relays them)
  surfaces: {
    packed: { roll: 0.10, grip: 27, slip: 12, color: '#a9bbd3', dust: '#ffffff' },
    snow: { roll: 0.60, grip: 19, slip: 7, color: '#f2f7ff', dust: '#ffffff' },
    ice: { roll: 0.04, grip: 11, slip: 3, color: '#a9dcf3', dust: '#e8f8ff' },
    rock: { roll: 0.18, grip: 26, slip: 11, color: '#7d8796', dust: '#dfe6ef' },
    wood: { roll: 0.10, grip: 26, slip: 11, color: '#a8743f', dust: '#d8b48a' },
    water: { roll: 2.50, grip: 12, slip: 3, color: '#2aa0d0', dust: '#e8f8ff' },
  },
  surfaceNames: { deck: 'wood', ramp: 'packed' },
  beach: null,

  branches: [
    // summit bowl terrain park, left of the bowl
    { id: 'powderpark', kind: 'trick', name: 'POWDER PARK', from: [2, 0, 2], to: [3, 0, 40], lat: -31, hw: 7, wall: 9, sh: 6, risk: 0.5, open: true, ramps: ['double', 'step-up', 'kicker', 'gap'] },
    // the ridge above THE PIPE (halfpipe gully)
    { id: 'ridge', kind: 'alt', name: 'CORNICE RIDGE', from: [5, 0.12], to: [6, 0.35], lat: 17, hw: 4, wall: 3, sh: 4, risk: 0.45 },
    // sheer ice chute straight down the fall line, skipping the glacier hairpin
    { id: 'icechute', kind: 'shortcut', name: 'ICE CHUTE', from: [7, 0.35], to: [9, 0.65], hw: 4.5, wall: 3.5, sh: 3, risk: 0.75, surface: 'ice' },
    // packed shore path around the frozen lake (grippy but longer)
    { id: 'shore', kind: 'alt', name: 'LAKE SHORE', from: [10, 0.55], to: [12, 0.25], shape: 'path', path: [[[11, 0.08], -29], [[11, 0.92], -29]], radius: 14, hw: 4.5, wall: 3, sh: 4, risk: 0.3 },
    // forest glade jumps right of the meadow, under the lift line
    { id: 'glade', kind: 'trick', name: 'GLADE JUMPS', from: [16, 0, 2], to: [17, 0, 48], lat: 31, hw: 7, wall: 9, sh: 6, risk: 0.5, open: true, ramps: ['kicker', 'step-up', 'gap', 'quarter'] },
    // straight down under the chairlift with a cornice leap, skipping the forest hairpin
    { id: 'liftline', kind: 'shortcut', name: 'LIFT LINE', from: [18, 0.35], to: [20, 0.65], hw: 4, wall: 3, sh: 3, risk: 0.9, drop: [0.32, 3.6] },
    // village terrain park and the chalet street
    { id: 'village', kind: 'trick', name: 'TERRAIN PARK', from: [23, 0.02], to: [25, 0.12], lat: -26, hw: 7, wall: 9, sh: 6, risk: 0.5, open: true, ramps: ['kicker', 'double', 'quarter', 'step-up'] },
    { id: 'chalets', kind: 'alt', name: 'CHALET ROW', from: [23, 0.4], to: [25, 0.05], lat: 24, hw: 5, wall: 4, sh: 5, risk: 0.3 },
  ],

  terrain: {
    noise: 9, detail: 1.2, valleyMax: 360, ridge: 170, aboveStart: 480, belowFinish: 12,
    peak: { above: 30, full: 110, amount: 1 },
    // frozen lake: flatten an ellipse around the lake segment to the lake level (exact, so the ice is dead flat)
    shape(x, z, h, q, qb, ctx) {
      const L = lakeInfo(ctx);
      if (q.s < L.s0 || q.s > L.s1) return h;
      const e = lakeE(q, L);
      if (e >= 1.6) return h;
      let w = 1 - ctx.smooth(1.0, 1.6, e);
      // leave the LAKE SHORE path (and its shoulders) at its own carved height
      if (qb.found && qb.over === 0 && ctx.T.branches[qb.bi].id === 'shore') w *= ctx.smooth(4.5, 8.5, qb.d);
      return h + (L.LV - h) * w;
    },
    color(x, z, h, ny, c, q, ctx) {
      const L = lakeInfo(ctx);
      if (q.s > L.s0 && q.s < L.s1) {
        const e = lakeE(q, L);
        if (e < 1.08) { c.setRGB(0.55, 0.78, 0.9); return; }
      }
      if (icyAt(x, z, q, ctx)) c.setRGB(0.6, 0.8, 0.92);
      else if (ctx.branches && chuteRunout(x, z, ctx)) c.setRGB(0.37, 0.45, 0.6);
    },
  },

  sky: {
    // cold bright alpine sky, low winter sun from the front-left
    horizon: '#e4eefa', zenith: '#2457c0', below: '#c9d8ea', background: '#dbe7f4',
    fog: { color: '#d9e6f3', near: 120, far: 820 },
    sun: { dir: [0.55, 0.36, 0.62], color: '#ffe6c4', intensity: 2.5 },
    hemi: { sky: '#d6e6ff', ground: '#8c9ab4', intensity: 1.6 },
    exposure: 1.0,
    clouds: true,
    ring: { top: '#7f92bf', mid: '#a5b8dc', bot: '#d9e6f3', snow: '#ffffff', snowLine: 150, gap: false },
  },
  water: null,
  colors: { peak: '#ffffff', sand: '#e8eef6', wetSand: '#cfd9e6', foam: '#ffffff' },

  scenery: {
    kinds: {
      snowpine: { geo: (ctx) => snowPineGeo(ctx), lo: (ctx) => snowPineGeo(ctx, true), mat: 'veg', r: 0.3, collider: 'tree', line: [1.0, 0.5], far: [1.1, 0.6], branch: [0.9, 0.4],
        prep: (it, ctx) => { it.sy = 1 + ctx.rnd() * 0.55; } },
      snowrock: { geo: (ctx) => snowRockGeo(ctx), mat: 'rock', r: 0.75, collider: 'rock', steep: true, receive: true, line: [0.9, 1.4], far: [1.2, 2.6], branch: [0.8, 0.8],
        prep: (it, ctx) => { it.sy = 0.7 + ctx.rnd() * 0.5; it.rx = (ctx.rnd() - 0.5) * 0.3; } },
      drift: { geo: (ctx) => driftGeo(ctx), mat: 'rock', r: 1, collider: null, receive: true, line: [0.8, 0.8], far: [1, 1.5], branch: [0.7, 0.5] },
    },
    // obstacles in the rideable band: snowy rocks and small pines
    sparseKind(r0, pick, ctx) { return r0 < 0.55 ? 'snowrock' : 'snowpine'; },
    branchKind(zf, ctx) { const r = ctx.rnd(); return zf < 0.7 ? (r < 0.6 ? 'snowrock' : 'snowpine') : (r < 0.85 ? 'snowpine' : 'snowrock'); },
  },

  dressing: {
    fence: { post: ['#ff7a1a', '#ff9440'], rail: '#ff6a00' },   // orange snow fence
    bale: { body: '#2f6fd6', band: '#f4f8ff' },                   // blue crash pads on the berms
    startArchS: 14,
    tents: [
      { s: 22, side: -1, pad: 5, color: '#2f6fd6' },
      { s: 34, side: 1, pad: 5, color: '#ff4060' },
      { at: 'finish', s: -28, side: 1, pad: 4, color: '#ffdc24' },
      { at: 'finish', s: -12, side: 1, pad: 4, color: '#2f6fd6' },
    ],
    startFlags: { count: 6, s0: 6, step: 9 },
    finishFlags: { count: 8, ds0: -60, step: 10 },
  },

  crowd: { start: 36, finish: 60, ramp: 7, branchRamp: 5, hay: 6, canyon: 0, bridge: 7, meadow: 10 },

  hooks: {
    // ---------------------------------------------------------------- setup: lift line, chalet plots, colliders
    setup(ctx) {
      const { X, Z, HW, WALL, sOf, mainOff, groundAt, locate, inKickZone, inBranchCorridor, rnd, finishS, branchById } = ctx;
      const SN = (ctx.snowLayout = { towers: [], chalets: [], gates: [] });
      const LQ = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
      const onAnyTrail = (x, z, pad) => { locate(x, z, LQ); return LQ.d < ctx.HW[LQ.k] + pad || inBranchCorridor(x, z, pad); };

      // ---- chairlift: straight line from the village (bottom station) up the fall line past the LIFT LINE shortcut
      // aim at the glade meadow so the lift crosses the glade, both forest switchbacks and the village run
      const [tx, tz] = mainOff(sOf(SEG.glade, 0.45), 6);
      const [bx, bz] = mainOff(finishS - 70, -(WALL[Math.floor(finishS - 70)] + 26));
      let dx = tx - bx, dz = tz - bz; const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
      const LEN = Math.min(1500, dl + 380);
      const P0 = { x: bx, z: bz }, P1 = { x: bx + dx * LEN, z: bz + dz * LEN };
      SN.lift = { P0, P1, dx, dz, LEN };
      // towers every ~62 m, nudged off trails and landing zones
      const okBase = (x, z) => { if (inKickZone(x, z) || onAnyTrail(x, z, 3.5)) return false; locate(x, z, LQ); return LQ.d > WALL[LQ.k] + 1.5; };
      const pos = [0];
      for (let u = 62; u < LEN - 30; u += 62) {
        let best = null;
        for (const du of [0, 6, -6, 12, -12, 18, -18, 24]) { const uu = u + du, x = bx + dx * uu, z = bz + dz * uu; if (okBase(x, z)) { best = uu; break; } }
        if (best != null) pos.push(best);
      }
      pos.push(LEN);
      const T = pos.map((u) => { const x = bx + dx * u, z = bz + dz * u; const g = groundAt(x, z); return { u, x, z, g, top: g + 9.5 }; });
      // raise towers so the cable keeps >= 6.5 m over the snow everywhere
      for (let it = 0; it < 3; it++) for (let i = 0; i < T.length - 1; i++) {
        const a = T[i], b = T[i + 1]; let need = 0;
        for (let t = 0.1; t < 0.95; t += 0.1) { const u = a.u + (b.u - a.u) * t; const g = groundAt(bx + dx * u, bz + dz * u); need = Math.max(need, g + 6.5 - (a.top + (b.top - a.top) * t)); }
        if (need > 0) { a.top += need; b.top += need; }
      }
      for (const t of T) t.top = Math.min(t.top, t.g + 22);
      SN.towers = T;
      for (let i = 1; i < T.length - 1; i++) ctx.addCollider(T[i].x, T[i].z, 0.7, 'tower', 30);
      // stations: blocks at both ends
      for (const [t, sgn] of [[T[0], 1], [T[T.length - 1], -1]]) {
        const cx = t.x - dx * sgn * 2, cz = t.z - dz * sgn * 2;
        t.station = { x: cx, z: cz, g: groundAt(cx, cz) };
        for (const [ox, oz] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) ctx.addCollider(cx + ox * 0.8, cz + oz * 0.8, 1.6, 'chalet', 6);
      }
      // tree-free corridor under the lift (a 6 cm "deck" so scenery scatter skips it; NaN on trails)
      for (let i = 0; i < T.length - 1; i++) {
        const a = T[i], b = T[i + 1];
        const x0 = Math.min(a.x, b.x) - LIFT_CLEAR - 1, x1 = Math.max(a.x, b.x) + LIFT_CLEAR + 1, z0 = Math.min(a.z, b.z) - LIFT_CLEAR - 1, z1 = Math.max(a.z, b.z) + LIFT_CLEAR + 1;
        const ux = b.x - a.x, uz = b.z - a.z, L2 = ux * ux + uz * uz;
        const LQd = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
        ctx.addDeck({ x0, x1, z0, z1, surface: null, height: (x, z) => {
          let t = ((x - a.x) * ux + (z - a.z) * uz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const px = a.x + ux * t - x, pz = a.z + uz * t - z;
          if (px * px + pz * pz > LIFT_CLEAR * LIFT_CLEAR) return NaN;
          locate(x, z, LQd);
          if (LQd.d < WALL[LQd.k] + 2 || inBranchCorridor(x, z, 2)) return NaN;
          return groundAt(x, z) + 0.06;
        } });
      }
      const nearLift = (x, z, r) => {
        let t = ((x - bx) * dx + (z - bz) * dz); t = Math.max(0, Math.min(LEN, t));
        return Math.hypot(bx + dx * t - x, bz + dz * t - z) < r;
      };

      // ---- chalets: scattered in the forest and packed around the village; the lodge beside the finish
      const plots = [];
      const tryPlot = (x, z, yaw, w, d, h, big) => {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + (a * w / 2 + 0.6 * a) * c + (b * d / 2 + 0.6 * b) * s, z - (a * w / 2 + 0.6 * a) * s + (b * d / 2 + 0.6 * b) * c]);
        let gmin = Infinity, gmax = -Infinity;
        for (const [px, pz] of [...corners, [x, z]]) {
          if (inKickZone(px, pz) || onAnyTrail(px, pz, 4)) return false;
          locate(px, pz, LQ); if (LQ.d < WALL[LQ.k] + 2.5) return false;
          const g = groundAt(px, pz); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g);
        }
        if (gmax - gmin > 4.5) return false;
        if (nearLift(x, z, LIFT_CLEAR + Math.max(w, d) * 0.6 + 3)) return false;
        for (const p of plots) if (Math.hypot(p.x - x, p.z - z) < (Math.max(p.w, p.d) + Math.max(w, d)) * 0.6 + 3) return false;
        plots.push({ x, z, yaw, w, d, h, big, g: gmin });
        return true;
      };
      // lodge first (behind the finish line, left side)
      {
        const s = finishS + 6, k = Math.floor(s);
        for (let extra = 8; extra < 40; extra += 3) {
          const [x, z] = mainOff(s, -(WALL[k] + extra + 6));
          if (tryPlot(x, z, ctx.YAW[k], 18, 11, 6.2, true)) break;
        }
      }
      const s0 = sOf(13, 0.6);
      for (let s = s0; s < finishS + 34; s += 8) {
        const k = Math.min(Math.floor(s), ctx.N - 2), village = ctx.ZF[k] > 2.3;
        const tries = village ? 4 : 1;
        for (let q = 0; q < tries; q++) {
          if (rnd() > (village ? 0.8 : 0.18)) continue;
          const side = rnd() < 0.5 ? -1 : 1;
          const w = 7 + rnd() * 3, d = 5.5 + rnd() * 2, h = 3.2 + rnd() * 1.2;
          const lat = side * (WALL[k] + 5 + d / 2 + rnd() * (village ? 45 : 30));
          const [x, z] = mainOff(s, lat);
          tryPlot(x, z, ctx.YAW[k] + (rnd() - 0.5) * 0.3, w, d, h, false);
        }
      }
      // chalets along CHALET ROW (outside its corridor, away from the main trail)
      const cr = branchById.chalets;
      for (let bt = 14; bt < cr.length - 14; bt += 14) {
        const f = ctx.branchFrame(cr, bt, {});
        const side = cr.side;
        const w = 7 + rnd() * 2.5, d = 5.5 + rnd() * 1.5;
        const off = 5 + 4 + d / 2 + 1.5 + rnd() * 3;
        const x = f.x + Math.cos(f.yaw) * off * side, z = f.z - Math.sin(f.yaw) * off * side;
        tryPlot(x, z, f.yaw, w, d, 3.4 + rnd(), false);
      }
      SN.chalets = plots;
      for (const p of plots) {
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw), hw = p.w / 2 + 0.2, hd = p.d / 2 + 0.2;
        const C = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [p.x + a * c + b * s, p.z - a * s + b * c]);
        locate(p.x, p.z, LQ);
        const reachable = LQ.d < WALL[LQ.k] + Math.max(p.w, p.d) + 4 || inBranchCorridor(p.x, p.z, Math.max(p.w, p.d) + 4);
        if (reachable) for (let i = 0; i < 4; i++) ctx.addWall(C[i][0], C[i][1], C[(i + 1) % 4][0], C[(i + 1) % 4][1], 1.1, 'chalet', 6);
        const R = Math.hypot(hw, hd) + 1.2;
        ctx.addDeck({ x0: p.x - R, x1: p.x + R, z0: p.z - R, z1: p.z + R, surface: null, height: (x, z) => {
          const lx = (x - p.x) * c - (z - p.z) * s, lz = (x - p.x) * s + (z - p.z) * c;
          return Math.abs(lx) < hw + 1 && Math.abs(lz) < hd + 1 ? groundAt(x, z) + 0.06 : NaN;
        } });
      }

      // ---- banner gates over the trail (posts outside the trail, never in a landing zone)
      const gate = (s, row) => {
        for (let t = 0; t < 90; t += 2) {
          const ss = s + t, k = Math.floor(ss), half = HW[k] + 1.6;
          const [lx, lz] = mainOff(ss, -half), [rx, rz] = mainOff(ss, half);
          if (inKickZone(lx, lz) || inKickZone(rx, rz) || inBranchCorridor(lx, lz, 1) || inBranchCorridor(rx, rz, 1)) continue;
          ctx.addCollider(lx, lz, 0.25, 'post', 6); ctx.addCollider(rx, rz, 0.25, 'post', 6);
          SN.gates.push({ s: ss, half, row });
          return;
        }
      };
      gate(sOf(SEG.pipe, 0.05), 0);
      gate(sOf(SEG.lake, 0.0) - 6, 1);
      gate(sOf(SEG.village, 0.1), 3);
    },

    // ---------------------------------------------------------------- props: meshes
    props(ctx) {
      const { THREE, paint, placed, merge, addPart, groundAt, mainOff, mainPt, sOf, HW, WALL, YAW, rnd, flag, col } = ctx;
      const SN = ctx.snowLayout;

      // ---- orange snow fences along the two open bowls, starting once the trick lines have split off
      for (const i of [SEG.bowl, SEG.glade]) {
        const sg = ctx.segs[i];
        for (const side of [-1, 1]) ctx.fenceRun(sg.s0 + sg.L * 0.22, sg.s1 - 2, side, (s) => WALL[Math.floor(s)] - 0.5);
      }

      // ---- frozen lake ice sheet
      {
        const L = lakeInfo(ctx);
        const pos = [], uv = [], idx = [];
        const NR = 7, NA = 56;
        pos.push(...(() => { const [x, z] = mainOff(L.sc, 0); return [x, L.LV + 0.05, z]; })()); uv.push(0.5, 0.5);
        for (let r = 1; r <= NR; r++) for (let a = 0; a < NA; a++) {
          const rr = r / NR, an = (a / NA) * Math.PI * 2;
          const [x, z] = mainOff(L.sc + Math.cos(an) * L.A * rr, Math.sin(an) * L.B * rr);
          pos.push(x, L.LV + 0.05, z); uv.push((x - pos[0]) / 60 + 0.5, (z - pos[2]) / 60 + 0.5);
        }
        for (let a = 0; a < NA; a++) idx.push(0, 1 + a, 1 + ((a + 1) % NA));
        for (let r = 1; r < NR; r++) for (let a = 0; a < NA; a++) {
          const i0 = 1 + (r - 1) * NA + a, i1 = 1 + (r - 1) * NA + ((a + 1) % NA), j0 = i0 + NA, j1 = i1 + NA;
          idx.push(i0, j0, i1, i1, j0, j1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        if (g.attributes.normal.getY(0) < 0) { const ia = g.index.array; for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; } g.computeVertexNormals(); }
        g.computeBoundingSphere();
        const mat = new THREE.MeshPhongMaterial({ map: iceTexture(ctx), color: col('#c8ecff'), specular: col('#ffffff'), shininess: 110, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        ctx.add(m, true);
        // ice fishing huts on the far shore and "ICE!" warning boards
        for (const [ds, lat, hex] of [[-0.55, -1.12, '#c61d60'], [0.15, 1.15, '#2f6fd6'], [0.6, 1.1, '#ffdc24']]) {
          const [x, z] = mainOff(L.sc + ds * L.A, lat * L.B);
          const y = L.LV, yaw = mainPt(L.sc)[2];
          addPart(paint(placed(new THREE.BoxGeometry(2.4, 2.1, 2.0).translate(0, 1.05, 0), x, y, z, yaw), hex));
          addPart(paint(placed(roofGeo(THREE, 2.9, 2.5, 0.9, 2.1), x, y, z, yaw), '#f6f9ff'));
          ctx.addCollider(x, z, 1.4, 'chalet', 3);
        }
      }

      // ---- sign atlas + quads (gates and boards)
      const atlas = signAtlas(ctx);
      const sq = [];
      const board = (cx, y, cz, yaw, w, h, row) => {
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        sq.push({ a: [cx - rx * w / 2, y, cz - rz * w / 2], b: [cx + rx * w / 2, y, cz + rz * w / 2], h, row });
      };
      for (const gt of SN.gates) {
        const k = Math.floor(gt.s), yaw = YAW[k];
        const [lx, lz] = mainOff(gt.s, -gt.half), [rx, rz] = mainOff(gt.s, gt.half);
        const top = Math.max(groundAt(lx, lz), groundAt(rx, rz)) + 5.6;
        for (const [x, z] of [[lx, lz], [rx, rz]]) {
          const g = groundAt(x, z);
          addPart(paint(placed(new THREE.CylinderGeometry(0.22, 0.25, top - g + 1.6, 8).translate(0, (top - g + 1.6) / 2, 0), x, g - 0.2, z), '#2f6fd6'));
          addPart(paint(placed(new THREE.ConeGeometry(0.35, 0.5, 8), x, top + 1.65, z), '#f6f9ff'));
        }
        const mx = (lx + rx) / 2, mz = (lz + rz) / 2, span = Math.hypot(rx - lx, rz - lz);
        addPart(paint(placed(new THREE.BoxGeometry(span + 0.6, 1.9, 0.35), mx, top + 0.6, mz, yaw), '#191535'));
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        board(mx - fx * 0.2, top - 0.3, mz - fz * 0.2, yaw, span, 1.8, gt.row);
        board(mx + fx * 0.2, top - 0.3, mz + fz * 0.2, yaw + Math.PI, span, 1.8, gt.row);
      }
      // cornice warning boards before the main drops, ice warnings before icy runs
      const warn = (s, row) => {
        for (const side of [-1, 1]) {
          const k = Math.floor(s), [x, z] = mainOff(s, side * (HW[k] + 2.4));
          if (ctx.inKickZone(x, z) || ctx.inBranchCorridor(x, z, 0.5)) continue;
          const g = groundAt(x, z);
          addPart(paint(placed(new THREE.BoxGeometry(0.14, 2.6, 0.14).translate(0, 1.3, 0), x, g - 0.1, z), '#7a5230'));
          ctx.addCollider(x, z, 0.14, 'post', 2.6);
          board(x, g + 1.7, z, YAW[k], 2.8, 0.7, row);
        }
      };
      for (const sg of ctx.segs) if (sg.f.drop) warn(sg.s0 + sg.f.drop[0] * sg.L - 26, 2);
      for (const [a] of iceRanges(ctx)) warn(a - 14, 5);
      // start banner board beside the start
      {
        const s = 40, k = s;
        const [x, z] = mainOff(s, -(WALL[k] + 3));
        const g = groundAt(x, z);
        for (const o of [-2.4, 2.4]) { const [px, pz] = mainOff(s, -(WALL[k] + 3) + o); addPart(paint(placed(new THREE.BoxGeometry(0.2, 4.2, 0.2).translate(0, 2.1, 0), px, groundAt(px, pz) - 0.2, pz), '#191535')); }
        board(x, g + 2.4, z, YAW[k], 6, 1.5, 3);
      }

      // ---- cornice lips at the main-line drops: a rounded snow lip overhanging the step
      for (const sg of ctx.segs) if (sg.f.drop) {
        const s = sg.s0 + sg.f.drop[0] * sg.L, k = Math.floor(s), hw = HW[k] + 2.5, yaw = YAW[k];
        const n = 8;
        for (let i = 0; i < n; i++) {
          const l0 = -hw + (2 * hw * i) / n, l1 = -hw + (2 * hw * (i + 1)) / n, lm = (l0 + l1) / 2;
          const [x, z] = mainOff(s - 0.2, lm);
          const g = groundAt(x, z);
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          addPart(paint(placed(new THREE.CylinderGeometry(0.7, 0.7, l1 - l0 + 0.3, 9).rotateZ(Math.PI / 2), x + fx * 0.55, g - 0.62, z + fz * 0.55, yaw), '#f8fbff'));
        }
        // wind-blown snow pillows on the shoulders
        for (const side of [-1, 1]) for (let q = 0; q < 3; q++) {
          const [x, z] = mainOff(s - 2 - q * 3, side * (HW[k] + 4 + q * 1.5));
          addPart(paint(placed(new THREE.IcosahedronGeometry(1.6, 1).scale(1.4, 0.55, 1), x, groundAt(x, z) - 0.2, z, rnd() * 3), '#f4f8ff'));
        }
      }

      // ---- chalets and the lodge
      for (const p of SN.chalets) {
        const parts = p.big
          ? chaletParts(ctx, p.w, p.d, p.h, '#8a5a35', '#6b4226', true)
          : chaletParts(ctx, p.w, p.d, p.h, ['#8a5a35', '#9b6a40', '#7a4e2e', '#a0522d'][Math.floor(rnd() * 4)], '#5e3a22');
        for (const g of parts) addPart(placed(g, p.x, p.g, p.z, p.yaw));
        if (p.big) {
          // lodge sign facing the trail (the trail is on the lodge's +Z or -Z side: face both)
          const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
          for (const sd of [1, -1]) {
            const ox = s * (p.d / 2 + 0.25) * sd, oz = c * (p.d / 2 + 0.25) * sd;
            board(p.x + ox, p.g + p.h + 0.4, p.z + oz, p.yaw + (sd < 0 ? Math.PI : 0), Math.min(12, p.w - 2), 1.6, 4);
          }
          // deck with tables at the front
          addPart(paint(placed(new THREE.BoxGeometry(p.w, 0.25, 3.2).translate(0, 0.45, p.d / 2 + 1.6), p.x, p.g, p.z, p.yaw), '#a8743f'));
        }
      }

      // ---- chairlift: towers, cables, stations, moving chairs
      const T = SN.towers, LF = SN.lift;
      const nx = -LF.dz, nz = LF.dx; // cable offset direction (perpendicular to the line)
      const liftYaw = Math.atan2(-LF.dx, -LF.dz);
      for (let i = 1; i < T.length - 1; i++) {
        const t = T[i], H = t.top - t.g;
        addPart(paint(placed(new THREE.CylinderGeometry(0.32, 0.5, H + 1, 8).translate(0, (H + 1) / 2, 0), t.x, t.g - 1, t.z), '#5b6474'));
        addPart(paint(placed(new THREE.CylinderGeometry(0.62, 0.62, 1.2, 8).translate(0, 0.6, 0), t.x, t.g - 0.3, t.z), '#ffdc24'));
        addPart(paint(placed(new THREE.BoxGeometry(5.6, 0.35, 0.45), t.x, t.top + 0.2, t.z, liftYaw + Math.PI / 2), '#4a5262'));
        for (const sd of [-1, 1]) addPart(paint(placed(new THREE.BoxGeometry(0.3, 0.55, 1.8), t.x + nx * 2.3 * sd, t.top - 0.1, t.z + nz * 2.3 * sd, liftYaw), '#2a2f3a'));
        addPart(paint(placed(new THREE.BoxGeometry(5.8, 0.18, 0.6), t.x, t.top + 0.48, t.z, liftYaw + Math.PI / 2), '#f6f9ff'));
      }
      for (const t of [T[0], T[T.length - 1]]) {
        const st = t.station;
        addPart(paint(placed(new THREE.BoxGeometry(8, 5, 7).translate(0, 2.5, 0), st.x, st.g - 0.3, st.z, liftYaw), '#c33a2c'));
        addPart(paint(placed(roofGeo(THREE, 9.5, 8.5, 2.4, 5), st.x, st.g - 0.3, st.z, liftYaw + Math.PI / 2), '#f6f9ff'));
        addPart(paint(placed(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 18), st.x, t.top - 0.4, st.z), '#3a404c'));
        addPart(paint(placed(new THREE.CylinderGeometry(0.4, 0.5, t.top - st.g, 8).translate(0, (t.top - st.g) / 2, 0), st.x, st.g, st.z), '#5b6474'));
      }
      const cable = (a, b, sd) => {
        const ax = a.x + nx * 2.3 * sd, az = a.z + nz * 2.3 * sd, bx = b.x + nx * 2.3 * sd, bz = b.z + nz * 2.3 * sd;
        const L = Math.hypot(bx - ax, bz - az), dy = b.top - a.top;
        addPart(paint(placed(new THREE.BoxGeometry(0.07, 0.07, Math.hypot(L, dy)), (ax + bx) / 2, (a.top + b.top) / 2 - 0.35, (az + bz) / 2, liftYaw, 1, 1, 1, Math.atan2(dy, L)), '#2a2f3a'));
      };
      for (let i = 0; i < T.length - 1; i++) for (const sd of [-1, 1]) cable(T[i], T[i + 1], sd);
      // chairs: one instanced mesh, animated along the loop (up on the +n side, down on the -n side)
      const chairGeo = merge([
        paint(new THREE.BoxGeometry(0.06, 2.4, 0.06).translate(0, -1.2, 0), '#2a2f3a'),
        paint(new THREE.BoxGeometry(1.6, 0.14, 0.6).translate(0, -2.4, 0.1), '#2f6fd6'),
        paint(new THREE.BoxGeometry(1.6, 0.7, 0.12).translate(0, -2.05, 0.38), '#2f6fd6'),
        paint(new THREE.BoxGeometry(1.7, 0.06, 0.06).translate(0, -1.65, -0.25), '#2a2f3a'),
      ]);
      const total = T[T.length - 1].u, nChair = Math.floor((total * 2) / 26);
      const chairs = new THREE.InstancedMesh(chairGeo, ctx.materials.veg, nChair);
      chairs.frustumCulled = false; chairs.castShadow = false;
      chairs.userData.dynamic = true;
      ctx.add(chairs);
      const topAt = (u) => { let i = 0; while (i < T.length - 2 && T[i + 1].u < u) i++; const a = T[i], b = T[i + 1], t = Math.max(0, Math.min(1, (u - a.u) / Math.max(1e-6, b.u - a.u))); return a.top + (b.top - a.top) * t - 0.35; };
      const M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
      SN.moveChairs = (t) => {
        for (let i = 0; i < nChair; i++) {
          let p = ((i / nChair) + t * 2.4 / (total * 2)) % 1; p *= total * 2;
          const up = p < total, u = up ? p : total * 2 - p, sd = up ? 1 : -1;
          V.set(LF.P0.x + LF.dx * u + nx * 2.3 * sd, topAt(u), LF.P0.z + LF.dz * u + nz * 2.3 * sd);
          E.set(0, liftYaw + (up ? 0 : Math.PI), 0); Qn.setFromEuler(E);
          M.compose(V, Qn, S); chairs.setMatrixAt(i, M);
        }
        chairs.instanceMatrix.needsUpdate = true;
      };
      SN.moveChairs(0);

      // ---- slalom-style gate flags along the summit bowl and the village approach
      const FL = ['#2f6fd6', '#ff4060'];
      let fi = 0;
      for (const [seg, n] of [[1, 4], [4, 3], [10, 3], [13, 4], [15, 4], [23, 4]]) {
        const sg = ctx.segs[seg];
        for (let q = 0; q < n; q++) {
          const s = sg.s0 + sg.L * (q + 0.5) / n, k = Math.floor(s), side = q % 2 ? 1 : -1;
          const [x, z] = mainOff(s, side * (HW[k] + 1.2));
          if (ctx.inKickZone(x, z) || ctx.inBranchCorridor(x, z, 0.5)) continue;
          flag(x, z, FL[fi++ % 2], 2.6);
        }
      }

      // ---- piste edge markers (orange-topped poles) where no fence or tape lines the trail
      {
        const pole = merge([
          paint(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5).translate(0, 0.45, 0), '#191535'),
          paint(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 5).translate(0, 1.25, 0), '#ff6a00'),
        ]);
        for (const sg of ctx.segs) {
          const f = sg.f;
          if (f.fence || f.tape || f.meadow || f.bridge || f.start || f.finish) continue;
          for (let s = sg.s0 + 4; s < sg.s1 - 2; s += 13) for (const side of [-1, 1]) {
            const k = Math.floor(s), [x, z] = mainOff(s, side * (HW[k] + 1.4));
            if (ctx.inKickZone(x, z) || ctx.inBranchCorridor(x, z, 0.5)) continue;
            addPart(placed(pole, x, groundAt(x, z) - 0.1, z));
          }
        }
      }

      // ---- all sign quads in one textured mesh
      if (sq.length) {
        const pos = [], uv = [], NR = SIGN_ROWS.length;
        for (const q of sq) {
          const v0 = 1 - (q.row + 1) / NR + 0.003, v1 = 1 - q.row / NR - 0.003;
          const c = [q.b[0], q.b[1] + q.h, q.b[2]], d = [q.a[0], q.a[1] + q.h, q.a[2]];
          for (const [p, u, v] of [[q.a, 0, v0], [q.b, 1, v0], [c, 1, v1], [q.a, 0, v0], [c, 1, v1], [d, 0, v1]]) { pos.push(...p); uv.push(u, v); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: atlas, side: THREE.DoubleSide }));
        m.castShadow = true;
        ctx.add(m);
      }

      // ---- light snowfall around the camera (one Points draw call, wraps around the focus in the shader)
      {
        const n = ctx.hi ? 1800 : 900, r = ctx.mulberry32(ctx.seed * 17 + 3);
        const p = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { p[i * 3] = r() * 70; p[i * 3 + 1] = r() * 30; p[i * 3 + 2] = r() * 70; }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p, 3));
        const uFocus = { value: new THREE.Vector3() };
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, fog: false,
          uniforms: { uTime: ctx.uTime, uFocus },
          vertexShader: `uniform float uTime; uniform vec3 uFocus; varying float vA;
            void main(){
              vec3 p = position;
              p.y -= uTime * (1.3 + fract(position.x * 0.137) * 0.9);
              p.x += sin(uTime * 0.6 + position.z * 0.4) * 0.8;
              p.z += cos(uTime * 0.5 + position.x * 0.3) * 0.6;
              vec3 rel = p - uFocus;
              rel.xz = mod(rel.xz + 35.0, 70.0) - 35.0;
              rel.y = mod(rel.y + 8.0, 30.0) - 8.0;
              vec4 mv = viewMatrix * vec4(uFocus + rel, 1.0);
              gl_Position = projectionMatrix * mv;
              gl_PointSize = clamp(70.0 / -mv.z, 1.0, 5.0);
              vA = smoothstep(60.0, 12.0, -mv.z) * 0.85;
            }`,
          fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c); if (d > 0.25) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, vA * (1.0 - d * 3.0)); }`,
        });
        const pts = new THREE.Points(g, mat);
        pts.frustumCulled = false; pts.renderOrder = 5;
        ctx.add(pts);
        SN.snowFocus = uFocus.value;
      }
    },

    update(dt, t, focus, ctx) {
      const SN = ctx.snowLayout;
      if (!SN) return;
      if (SN.moveChairs) SN.moveChairs(t);
      if (SN.snowFocus && focus) SN.snowFocus.copy(focus);
    },

    // the lake and its banks are rideable all the way to the LAKE SHORE path (no OOB pocket between them)
    outOfBounds(x, z, c, oob, ctx) {
      if (!oob || c.branch) return oob;
      const L = lakeInfo(ctx);
      if (c.s < L.s0 || c.s > L.s1) return oob;
      const a = (c.s - L.sc) / L.A, b = c.lateral / L.B;
      return a * a + b * b < 2.6 ? false : oob;
    },
    // ice on the lake and on the icy runs
    surface(x, z, name, q, ctx) {
      if (name === 'ice') return chuteRunout(x, z, ctx) ? 'packed' : name;
      if (name !== 'packed' && name !== 'snow') return name;
      const L = lakeInfo(ctx);
      if (q.s > L.s0 && q.s < L.s1 && lakeE(q, L) < 1.0) return 'ice';
      if (name === 'packed' && icyAt(x, z, q, ctx)) return 'ice';
      return name;
    },
  },
};
