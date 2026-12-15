// MAGMA RUN: tropical volcanic island. Smoking crater rim -> black ash slopes -> red scoria lava fields with glowing
// channels, steam vents and basalt columns -> a lava tube tunnel -> bridge over a lava ravine -> jungle -> black-sand
// beach with a tiki finish arch. TrackDef for the engine in js3d/world.js (see the TrackDef API there).
// Owner: volcano track engineer.
//
// Shared per-build state lives on ctx._vol (never at module level): lava channel table, crater and tube geometry.
// Determinism: placement uses ctx.rnd (shared seeded stream); textures use their own mulberry32 streams.

import * as THREE from 'three';

const sm = (e0, e1, x) => { let t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const C_ = (h) => new THREE.Color(h);

// ---------------------------------------------------------------- course constants (segment indices)
const SEG_TUBE = 12;          // lava tube (canyon segment)
const TUBE_F = [0.08, 0.92];  // tube roof between these fractions of SEG_TUBE
const TUBE_H = 7.2;           // roof height above the trail centre
// lava channels beside the main line: from/to [seg, frac], lateral m (+ = right), width m. far = beyond the walls.
const LAVA_DEF = [
  { a: [2, 0.04], b: [2, 0.98], lat: 11.6, w: 3.2 },
  { a: [11, 0.05], b: [11, 0.8], lat: 11.2, w: 3.0 },
  { a: [14, 0.56], b: [14, 0.97], lat: -12.2, w: 3.0 },
  { a: [1, 0.4], b: [6, 0.1], lat: -46, w: 5.5, far: true },
  { a: [14, 0.1], b: [15, 0.6], lat: -38, w: 5, far: true },
];

// lazily resolved per build (terrain.shape runs before hooks.setup, so this cannot wait for setup)
function vol(ctx) {
  if (ctx._vol) return ctx._vol;
  const { X, Z, YAW, Y, sOf, C } = ctx;
  const V = {};
  const KC = (ctx.T.course.kickClear || 90);
  V.lava = [];
  for (const d of LAVA_DEF) {
    let s0 = sOf(d.a[0], d.a[1]), s1 = sOf(d.b[0], d.b[1]);
    // keep every main-line ramp window (run-in and landing, 10.5 m either side of the lip line) free of lava
    if (!d.far) for (const j of C.jumps) {
      if (Math.abs(d.lat - j.lateral) > 10.5 + d.w / 2 + 1.5) continue;
      const a = j.s - 16, b = j.s + KC + 8;
      if (s1 < a || s0 > b) continue;
      if (j.s < s0) s0 = Math.max(s0, b); else s1 = Math.min(s1, a);
    }
    if (s1 - s0 > 20) V.lava.push({ s0, s1, lat: d.lat, w: d.w, far: !!d.far });
  }
  // crater: up and to the left of the start
  const y0 = YAW[0], lx = -Math.cos(y0), lz = Math.sin(y0), bx = Math.sin(y0), bz = Math.cos(y0);
  V.cx = X[0] + lx * 135 + bx * 45; V.cz = Z[0] + lz * 135 + bz * 45;
  V.cr = 92; V.rimY = Y[0] + 58; V.floorY = Y[0] + 16;
  V.tA = sOf(SEG_TUBE, TUBE_F[0]); V.tB = sOf(SEG_TUBE, TUBE_F[1]);
  V.L = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  ctx._vol = V;
  return V;
}
// is main-line (s, lat) inside a lava channel (pad widens it)?
function lavaAt(V, s, lat, pad = 0, nearOnly = false) {
  for (let i = 0; i < V.lava.length; i++) {
    const L = V.lava[i];
    if (s < L.s0 || s > L.s1 || (nearOnly && L.far)) continue;
    const w = L.w * 0.5 * sm(L.s0, L.s0 + 10, s) * sm(L.s1, L.s1 - 10, s);
    if (Math.abs(lat - L.lat) < w + pad) return L;
  }
  return null;
}
function lavaXZ(ctx, x, z, pad) { const V = vol(ctx); ctx.locate(x, z, V.L); return V.L.over === 0 && !!lavaAt(V, V.L.s, V.L.lat, pad); }
// tube roof height at main-line (s, lat), NaN outside the tube
function tubeRoof(ctx, s, lat) {
  const V = vol(ctx);
  if (s < V.tA || s > V.tB) return NaN;
  const k = Math.min(ctx.N - 2, Math.floor(s)), A = ctx.HW[k] + 1.6;
  if (Math.abs(lat) >= A) return NaN;
  return ctx.mainY(s) - 0.6 + (TUBE_H + 0.6) * Math.sqrt(1 - (lat / A) * (lat / A));
}

// ---------------------------------------------------------------- textures and materials
function lavaTexture(ctx) {
  const r = ctx.mulberry32(ctx.seed * 131 + 9);
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const g = cv.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 128, 0);
  grd.addColorStop(0, '#ff7a1a'); grd.addColorStop(0.5, '#ffd040'); grd.addColorStop(1, '#ff7a1a');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(255,${200 + r() * 55 | 0},120,0.6)`; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = r() * 128, y = r() * 256; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 30, y + 20 + r() * 40); g.stroke(); }
  // dark cooling crust plates drifting on the flow (wrapped)
  for (let i = 0; i < 55; i++) {
    const cx = r() * 128, cy = r() * 256, R = 6 + r() * 16, n = 6 + (r() * 4 | 0);
    const sh = 30 + r() * 40 | 0;
    g.fillStyle = `rgb(${sh + 20},${sh * 0.45 | 0},${sh * 0.3 | 0})`;
    for (const ox of [-128, 0, 128]) for (const oy of [-256, 0, 256]) {
      g.beginPath();
      for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2, rr = R * (0.6 + 0.4 * r()); const px = cx + ox + Math.cos(a) * rr, py = cy + oy + Math.sin(a) * rr * 1.4; q ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.closePath(); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// GPU-animated particle points (steam, embers, plumes): no per-frame CPU work
function makePoints(ctx, V, pos, phase, o) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  const fog = o.fog === false ? { c: { value: C_('#000000') }, n: { value: 1e8 }, f: { value: 2e8 } } : V.fogU;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: ctx.uTime, uRise: { value: o.rise }, uSize: { value: o.size }, uRate: { value: o.rate }, uSpread: { value: o.spread },
      uScale: { value: 420 }, uColor: { value: C_(o.color) }, uColor2: { value: C_(o.color2 || o.color) }, uOpacity: { value: o.opacity },
      uFogColor: fog.c, uFogNear: fog.n, uFogFar: fog.f, uGrow: { value: o.grow != null ? o.grow : 1.5 },
    },
    vertexShader: `attribute float aPhase; uniform float uTime, uRise, uSize, uRate, uSpread, uScale, uFogNear, uFogFar, uGrow;
      varying float vA; varying float vFog; varying float vT;
      void main(){ float t = fract(uTime*uRate + aPhase); vec3 p = position;
        p.y += t*uRise; p.x += sin(aPhase*41.0 + uTime*0.6)*uSpread*t; p.z += cos(aPhase*23.0 + uTime*0.45)*uSpread*t;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; float d = -mv.z;
        gl_PointSize = uSize*(0.45 + uGrow*t)*uScale/max(d, 1.0);
        vA = smoothstep(0.0, 0.12, t)*(1.0 - t); vT = t; vFog = smoothstep(uFogNear, uFogFar, d); }`,
    fragmentShader: `uniform vec3 uColor, uColor2, uFogColor; uniform float uOpacity; varying float vA; varying float vFog; varying float vT;
      void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.08, r)*vA*uOpacity*(1.0 - vFog*0.85);
        gl_FragColor = vec4(mix(mix(uColor, uColor2, vT), uFogColor, vFog), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  p.renderOrder = 2;
  return p;
}

// scenery materials created per build (kind.mat getters read them from the current build)
let OBS_MAT = null;
function obsidianMat() {
  if (!OBS_MAT) OBS_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 110, specular: C_('#9aa6d8') });
  return OBS_MAT;
}
// scatter prep: hide anything that landed in a lava channel
const hideInLava = (it, ctx) => { if (lavaXZ(ctx, it.x, it.z, 1.6)) it.s = 0.0001; };

// ---------------------------------------------------------------- sky palettes (top: ash and orange haze; bottom: tropical)
const SKY_TOP = { hor: '#f0874a', zen: '#3b2236', below: '#6a3a30', bg: '#b0674a', fog: '#a65f46', near: 70, far: 560, sun: '#ffbe8a', sunI: 2.5, hs: '#ffc4a0', hg: '#5a3a30', hI: 1.55, cloud: '#7a5a50', ash: 1 };
const SKY_BOT = { hor: '#d2f0ff', zen: '#2a6fd6', below: '#1aa0c8', bg: '#bfe6f4', fog: '#bfe4f2', near: 110, far: 900, sun: '#fff0d2', sunI: 2.7, hs: '#cfeaff', hg: '#6a5040', hI: 1.25, cloud: '#ffffff', ash: 0 };

export default {
  id: 'volcano',
  name: 'MAGMA RUN',
  theme: 'volcano',
  blurb: 'Black ash trails between glowing lava channels, through a lava tube to a black-sand beach.',

  course: {
    // yaw = end heading (deg, + = left), gr = grade (rescaled to totalDrop), hw half width, cs cross-slope, z zone
    segments: [
      { L: 70, yaw: 50, gr: 0.12, hw: 8, cs: 0, z: 0, f: { start: 1, fence: 1 } },                                  // 0 crater rim start
      { L: 100, yaw: 22, gr: 0.40, hw: 6.5, cs: -0.3, z: 0, f: { tape: 1 } },                                       // 1
      { L: 90, yaw: -8, gr: 0.46, hw: 6.5, cs: -0.25, z: 0, f: {} },                                       // 2 lava channel right
      { L: 80, yaw: -20, gr: 0.38, hw: 6, cs: 0, z: 0, f: { kick: [[0.5, 0, 'kicker']], tape: 1 } },                // 3
      { L: 130, yaw: -5, gr: 0.28, hw: 18, cs: 0.06, z: 0, f: { meadow: 1, kick: [[0.32, 'a', 'double'], [0.68, 'b', 'hip']], fence: 1 } }, // 4 ash flats
      { L: 110, yaw: 15, gr: 0.5, hw: 5.5, cs: 0, z: 0, f: { gully: 3.2 } },                                       // 5 scoria gully
      { L: 70, yaw: 20, gr: 0.3, hw: 6.5, cs: 0, z: 0, f: { drop: [0.4, 1.8] } },                              // 6 basalt ledge
      { L: 110, yaw: -68, gr: 0.24, hw: 6, cs: 0, z: 1, f: { sw: 1, fenceDown: 1 } },                              // 7 switchbacks
      { L: 88, yaw: 68, gr: 0.16, hw: 7.5, cs: 0, z: 1, f: { sw: 1, hay: 1 } },                                    // 8
      { L: 110, yaw: 68, gr: 0.24, hw: 6.5, cs: 0, z: 1, wall: 9, f: { sw: 1, fenceDown: 1 } }, // 9
      { L: 88, yaw: -60, gr: 0.16, hw: 7.5, cs: 0, z: 1, f: { sw: 1, hay: 1 } },                                   // 10
      { L: 80, yaw: -12, gr: 0.42, hw: 6, cs: 0.25, z: 1, f: {} },                                                 // 11 lava channel right
      { L: 95, yaw: 8, gr: 0.40, hw: 5, cs: 0, z: 1, f: { canyon: 1 } },                                           // 12 LAVA TUBE
      { L: 70, yaw: 16, gr: 0.38, hw: 6.5, cs: 0, z: 1, f: { kick: [[0.35, 0, 'kicker']] } },                       // 13 tube exit kicker
      { L: 100, yaw: 16, gr: 0.38, hw: 5.5, cs: 0.3, z: 1, f: {} },                                    // 14 lava channel left
      { L: 50, yaw: 16, gr: 0.06, hw: 3.2, cs: 0, z: 1, f: { bridge: 1 } },                                        // 15 bridge over the lava ravine
      { L: 110, yaw: 0, gr: 0.44, hw: 7, cs: -0.3, z: 2, f: { tape: 1, kick: [[0.3, 0, 'kicker']] } },          // 16 into the jungle
      { L: 160, yaw: 6, gr: 0.28, hw: 18, cs: -0.06, z: 2, f: { meadow: 1, kick: [[0.22, 'b', 'kicker'], [0.42, 'a', 'double']], fence: 1 } }, // 17 clearing
      { L: 135, yaw: -74, gr: 0.26, hw: 8, cs: 0, z: 2, wall: 9, f: { sw: 1 } },                                   // 18 jungle hairpin
      { L: 90, yaw: 55, gr: 0.2, hw: 7, cs: 0, z: 2, wall: 8, f: { sw: 1, tape: 1 } },                                   // 19
      { L: 100, yaw: 55, gr: 0.5, hw: 6.5, cs: 0, z: 2, f: { kick: [[0.6, 0, 'kicker']] } },                         // 20
      { L: 90, yaw: 22, gr: 0.44, hw: 7, cs: -0.2, z: 2, f: { drop: [0.92, 2.0] } },                            // 21
      { L: 100, yaw: 10, gr: 0.32, hw: 8, cs: -0.2, z: 2, f: { tape: 1, kick: [[0.15, 0, 'kicker']] } },          // 22
      { L: 110, yaw: -5, gr: 0.16, hw: 12, cs: 0, z: 3, f: { fence: 1, beach: 1, kick: [[0.4, 0, 'kicker']] } },                              // 23 black sand
      { L: 80, yaw: 0, gr: 0.012, hw: 14, cs: 0, z: 3, f: { finish: 1, fence: 1, beach: 1 } },                    // 24 tiki finish
    ],
    totalDrop: 690,
    finishY: 2.4,
    finishBack: 35,
    kickClear: 90,
  },

  zones: [
    { id: 'crater', valley: 0.5,
      palette: { g1: '#8a7a70', g2: '#6c5f58', d1: '#2c2829', d2: '#433b3a', r1: '#3a373e', r2: '#6a3a2a' },
      surface: { trail: 'ash', ground: 'cinder', rock: 'basalt' },
      scenery: { mix: { snag: 3, obsidian: 2, column: 1.2 }, line: 0.55, far: 0.55, sparse: 0.07 } },
    { id: 'lavafields', valley: 0.6,
      palette: { g1: '#46403f', g2: '#5a4c48', d1: '#963a24', d2: '#b8563a', r1: '#35323a', r2: '#5a3024' },
      surface: { trail: 'scoria', ground: 'cinder', rock: 'basalt' },
      scenery: { mix: { column: 3, obsidian: 2, snag: 1.2, rock: 1 }, line: 0.75, far: 0.65, sparse: 0.08 } },
    { id: 'jungle', valley: 0.4,
      palette: { g1: '#2f8a2c', g2: '#1d6a26', d1: '#4a3024', d2: '#60402e', r1: '#3a3a40', r2: '#2a2a30' },
      surface: { trail: 'dirt', ground: 'grass', rock: 'basalt' },
      scenery: { mix: { canopy: 4, palm: 3, fern: 4, bush: 2 }, line: 1.2, far: 0.9, sparse: 0.09 } },
    { id: 'blackbeach', valley: 0.06,
      palette: { g1: '#3f9a34', g2: '#2e7a2c', d1: '#2a2728', d2: '#3a3536', r1: '#2a282c', r2: '#1e1c20' },
      surface: { trail: 'blacksand', ground: 'grass', rock: 'basalt' },
      scenery: { mix: { palm: 6, fern: 1, bush: 1 }, line: 0.3, far: 0.35, sparse: 0.03 } },
  ],

  // new surface names (race.js SURFACES must learn them; unknown names act as dirt)
  surfaces: {
    ash: { roll: 0.14, grip: 28, slip: 12, color: '#2b2627', dust: '#6b6260' },
    scoria: { roll: 0.20, grip: 25, slip: 10, color: '#8a3a26', dust: '#b0644a' },
    basalt: { roll: 0.10, grip: 24, slip: 10, color: '#3b3940', dust: '#77737d' },
    cinder: { roll: 0.62, grip: 20, slip: 7, color: '#4a3a36', dust: '#7a6660' },
    blacksand: { roll: 0.55, grip: 17, slip: 5, color: '#2e2b2d', dust: '#5e5856', ramp: '#3a3536' },
    lava: { roll: 3.0, grip: 10, slip: 2, color: '#ff5a14', dust: '#ffb347', oob: true },
  },

  beach: { surface: 'blacksand', minZone: 2.4, colorZone: [2.35, 2.9], shoreZone: [1.8, 2.6], shoreH: [7, 3] },

  branches: [
    { id: 'ashpark', kind: 'trick', name: 'ASH PARK', from: [4, 0, -14], to: [5, 0, 54], lat: 29, hw: 7, wall: 6, sh: 6, risk: 0.5, open: true, ramps: ['kicker', 'double', 'hip', 'step-up'] },
    { id: 'columns', kind: 'alt', name: 'BASALT COLUMNS', from: [5, 0.55], to: [6, 0.25], lat: -15, hw: 4, wall: 3, sh: 4, risk: 0.4, surface: 'basalt' },
    { id: 'magmacut', kind: 'shortcut', name: 'MAGMA CUT', from: [7, 0.55], to: [9, 0.38], hw: 3.5, wall: 2.5, sh: 3, risk: 0.7, radius: 24, surface: 'scoria', drop: [0.4, 2.2] },
    { id: 'lavashelf', kind: 'alt', name: 'LAVA SHELF', from: [14, 0.22], to: [14, 0.6], lat: 17, hw: 4.5, wall: 3, sh: 4, risk: 0.4, surface: 'basalt' },
    { id: 'junglejam', kind: 'trick', name: 'JUNGLE JAM', from: [17, 0, -14], to: [18, 0, 32], lat: -29, hw: 7, wall: 6, sh: 6, risk: 0.5, open: true, ramps: ['kicker', 'double', 'gap', 'quarter'] },
    { id: 'vinedrop', kind: 'shortcut', name: 'VINE DROP', from: [18, 0.4], to: [21, 0.6], hw: 4, wall: 2.5, sh: 3, risk: 0.8, radius: 30, drop: [0.5, 1.2] },
  ],

  terrain: {
    noise: 8, detail: 1.6, valleyMax: 300, ridge: 130, aboveStart: 420, belowFinish: -9,
    peak: { above: 50, full: 150, amount: 0.75 },
    // lava channel carving + the summit crater (both kept clear of the trails)
    shape(x, z, h, q, qb, ctx) {
      const V = vol(ctx);
      // crater
      const dx = x - V.cx, dz = z - V.cz, dc = Math.sqrt(dx * dx + dz * dz);
      if (dc < V.cr + 170) {
        const wc = sm(28, 62, q.d);
        if (wc > 0) {
          const rim = V.rimY + ctx.noise.n2(Math.atan2(dz, dx) * 4 + 3, 7) * 6;
          if (dc < V.cr) h = h + (Math.max(V.floorY, rim - (V.cr - dc) * 1.45) - h) * wc;
          else { const t = rim - (dc - V.cr) * 0.52; if (t > h) h += (t - h) * wc; }
        }
      }
      // channels
      if (q.over !== 0 || (qb.found && qb.d < 11)) return h;
      for (let i = 0; i < V.lava.length; i++) {
        const L = V.lava[i];
        if (q.s < L.s0 - 4 || q.s > L.s1 + 4) continue;
        const tp = sm(L.s0 - 2, L.s0 + 10, q.s) * sm(L.s1 + 2, L.s1 - 10, q.s);
        const half = L.w * 0.5 * tp, dd = Math.abs(q.lat - L.lat);
        if (dd > half + 2.6) continue;
        const depth = (L.far ? 1.8 : 1.3) * tp;
        h += -depth * (1 - sm(half - 0.4, half + 1.2, dd)) + 0.35 * tp * Math.max(0, 1 - Math.abs(dd - half - 1.6) / 1.0);
      }
      return h;
    },
    color(x, z, h, ny, c, q, ctx) {
      const V = vol(ctx);
      if (q.over === 0) {
        for (let i = 0; i < V.lava.length; i++) {
          const L = V.lava[i];
          if (q.s < L.s0 - 4 || q.s > L.s1 + 4) continue;
          const dd = Math.abs(q.lat - L.lat), half = L.w * 0.5;
          if (dd > half + 3.5) continue;
          c.lerp(CRUST, 0.85 * (1 - sm(half + 1.0, half + 3.5, dd)));
          c.lerp(GLOW, 0.8 * (1 - sm(half - 0.2, half + 0.7, dd)) * sm(L.s0 - 2, L.s0 + 8, q.s) * sm(L.s1 + 2, L.s1 - 8, q.s));
        }
      }
      // crater: scorched rim, glowing floor
      const dx = x - V.cx, dz = z - V.cz, dc = Math.sqrt(dx * dx + dz * dz);
      if (dc < V.cr + 60) {
        c.lerp(CRUST, 0.6 * sm(V.cr + 60, V.cr, dc));
        if (dc < V.cr && h < V.floorY + 6) c.lerp(GLOW, sm(V.floorY + 6, V.floorY + 0.5, h));
      }
      // ash dusting on the upper slopes, sulphur streaks in the lava fields
      if (q.s < 700) c.lerp(ASHC, 0.25 * sm(700, 300, q.s) * sm(0.85, 0.7, ny));
    },
  },

  sky: {
    horizon: SKY_TOP.hor, zenith: SKY_TOP.zen, below: SKY_TOP.below, background: SKY_TOP.bg,
    fog: { color: SKY_TOP.fog, near: SKY_TOP.near, far: SKY_TOP.far },
    sun: { dir: [0.35, 0.62, 0.55], color: SKY_TOP.sun, intensity: SKY_TOP.sunI },
    hemi: { sky: SKY_TOP.hs, ground: SKY_TOP.hg, intensity: SKY_TOP.hI },
    exposure: 1.05,
    clouds: true,
    ring: { top: '#3b2c30', mid: '#5a3c3c', bot: '#9a6a5a', snow: '#ff7a3a', snowLine: 330, gap: true },
  },

  water: { level: 0, surface: 'water', color: '#0896c4', specular: '#ffffff', shininess: 120, opacity: 0.94, lagoon: { color: '#54ffef', opacity: 0.2 }, shore: true },

  colors: { sand: '#38332f', wetSand: '#1f1b1a', foam: '#eef8fa', peak: '#4c4547' },

  scenery: {
    kinds: {
      // basalt column cluster (hexagonal prisms)
      column: {
        geo: ({ THREE, paint, merge }) => {
          const parts = [], P = [[0, 0, 0.55, 5.5], [0.95, 0.2, 0.5, 4.2], [-0.8, 0.5, 0.5, 6.4], [0.3, -0.95, 0.48, 3.4], [-0.6, -0.8, 0.45, 2.4]];
          P.forEach(([x, z, r, hh], i) => {
            parts.push(paint(new THREE.CylinderGeometry(r, r * 1.04, hh, 6, 1, true).translate(x, hh / 2, z), i % 2 ? '#34323a' : '#3e3b44'));
            parts.push(paint(new THREE.CircleGeometry(r, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6).translate(x, hh, z), '#5c5866'));
          });
          return merge(parts);
        },
        lo: ({ THREE, paint, merge }) => merge([
          paint(new THREE.CylinderGeometry(0.75, 0.8, 5.6, 6, 1, true).translate(0, 2.8, 0), '#3a3740'),
          paint(new THREE.CylinderGeometry(0.6, 0.62, 3.6, 5, 1, true).translate(1.0, 1.8, -0.3), '#34323a'),
        ]),
        mat: 'rock', r: 1.3, collider: 'column', steep: true, receive: true, line: [0.8, 0.7], far: [1.2, 1.4], branch: [0.8, 0.5],
        prep: (it, ctx) => { hideInLava(it, ctx); it.sy = 0.7 + ctx.rnd() * 0.7; },
      },
      // glassy black obsidian boulders
      obsidian: {
        geo: ({ THREE, paint, merge, jitterGeo }) => merge([
          paint(jitterGeo(new THREE.IcosahedronGeometry(1, 0), 0.7, 11).scale(1, 0.8, 0.9).translate(0, 0.45, 0), '#16131c'),
          paint(jitterGeo(new THREE.OctahedronGeometry(0.55, 0), 0.5, 4).scale(0.7, 1.6, 0.7).translate(0.7, 0.6, 0.3), '#221d2a'),
        ]),
        get mat() { return obsidianMat(); },
        r: 0.85, collider: 'rock', steep: true, line: [0.8, 0.8], far: [1, 2], branch: [0.7, 0.6],
        prep: (it, ctx) => { hideInLava(it, ctx); it.rx = (ctx.rnd() - 0.5) * 0.5; },
      },
      // charred dead tree
      snag: {
        geo: ({ THREE, paint, merge, placed }) => merge([
          paint(new THREE.CylinderGeometry(0.1, 0.26, 5.5, 5, 1, true).translate(0, 2.75, 0), '#1c1716'),
          paint(placed(new THREE.CylinderGeometry(0.05, 0.1, 2.0, 4).translate(0, 1.0, 0), 0, 3.0, 0, 0, 1, 1, 1, 0, 0.9), '#241d1b'),
          paint(placed(new THREE.CylinderGeometry(0.04, 0.09, 1.6, 4).translate(0, 0.8, 0), 0, 3.9, 0, 2.2, 1, 1, 1, 0, 0.8), '#241d1b'),
          paint(placed(new THREE.CylinderGeometry(0.04, 0.08, 1.3, 4).translate(0, 0.65, 0), 0, 2.2, 0, 4.0, 1, 1, 1, 0, 1.0), '#2a2220'),
        ]),
        mat: 'veg', r: 0.3, collider: 'tree', line: [1, 0.4], far: [1, 0.5],
        prep: (it, ctx) => { hideInLava(it, ctx); it.sy = 0.8 + ctx.rnd() * 0.6; it.rz = (ctx.rnd() - 0.5) * 0.25; },
      },
      // broadleaf jungle tree
      canopy: {
        geo: ({ THREE, paint, merge, jitterGeo }) => merge([
          paint(new THREE.CylinderGeometry(0.22, 0.4, 6.5, 6).translate(0, 3.25, 0), '#5a4030'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(2.6, 0), 0.35, 3).scale(1.2, 0.7, 1.2).translate(0, 7.0, 0), '#1f6a2a'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(1.9, 0), 0.35, 5).scale(1.1, 0.75, 1.1).translate(1.7, 6.0, 0.6), '#2a8034'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(1.7, 0), 0.35, 7).scale(1.1, 0.75, 1.1).translate(-1.5, 6.3, -0.9), '#257a30'),
          paint(new THREE.CylinderGeometry(0.03, 0.03, 4.5, 3).translate(1.2, 4.2, 0.4), '#3a7a2a'),
          paint(new THREE.CylinderGeometry(0.03, 0.03, 3.5, 3).translate(-1.0, 4.6, -0.6), '#3a7a2a'),
        ]),
        lo: ({ THREE, paint, merge }) => merge([
          paint(new THREE.CylinderGeometry(0.25, 0.4, 6, 4).translate(0, 3, 0), '#5a4030'),
          paint(new THREE.IcosahedronGeometry(2.7, 0).scale(1.3, 0.75, 1.3).translate(0, 6.8, 0), '#226e2c'),
        ]),
        mat: 'veg', r: 0.4, collider: 'tree', line: [1, 0.5], far: [1.1, 0.6], branch: [0.9, 0.4],
        prep: (it, ctx) => { it.sy = 0.85 + ctx.rnd() * 0.45; },
      },
      // fern clump (no collider)
      fern: {
        geo: ({ THREE, paint, merge, placed }) => {
          const parts = [];
          for (let f = 0; f < 8; f++) {
            const a = f / 8 * Math.PI * 2 + (f % 2) * 0.3, L = 1.5 + (f % 3) * 0.25;
            const pos = [0, 0.15, 0, L * 0.5, 0.75, -0.22, L * 0.5, 0.75, 0.22, L * 0.5, 0.75, -0.22, L, 0.25, 0, L * 0.5, 0.75, 0.22];
            let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
            parts.push(paint(placed(g, 0, 0, 0, a), f % 2 ? '#3fae3a' : '#2c8e34'));
          }
          return merge(parts);
        },
        mat: 'palm', r: 0.8, collider: null, finishOk: true, line: [1, 0.8], far: [1.2, 1.0], branch: [1, 0.6],
      },
      // built-in rock, re-declared so rocks avoid the lava channels (same look and colours)
      rock: {
        geo: ({ THREE, paint, jitterGeo, seed }) => paint(jitterGeo(new THREE.IcosahedronGeometry(1, 0), 0.55, seed).scale(1, 0.7, 1), '#ffffff'),
        mat: 'rock', r: 0.75, collider: 'rock', steep: true, receive: true, line: [0.8, 1.6], far: [1, 3], branch: [0.8, 1.2],
        prep: (it, ctx) => {
          const zf = ctx.ZF[Math.min(ctx.N - 2, Math.max(0, Math.round(it.s0)))];
          it.c = ctx.zoneCol(zf, ctx.rnd() < 0.5 ? 'r1' : 'r2', new THREE.Color()).multiplyScalar(0.9 + ctx.rnd() * 0.25);
          it.sy = 0.6 + ctx.rnd() * 0.6; it.rx = (ctx.rnd() - 0.5) * 0.4;
          hideInLava(it, ctx);
        },
      },
    },
    sparseKind: (r0, pick, ctx) => (r0 < 0.45 ? 'rock' : pick(ctx.rnd())),
    branchKind(zf, ctx) {
      const r = ctx.rnd();
      if (zf < 0.6) return r < 0.45 ? 'column' : r < 0.75 ? 'obsidian' : 'snag';
      if (zf < 1.6) return r < 0.55 ? 'column' : r < 0.8 ? 'obsidian' : 'rock';
      if (zf < 2.6) return r < 0.4 ? 'canopy' : r < 0.7 ? 'palm' : 'fern';
      return r < 0.7 ? 'palm' : 'fern';
    },
  },

  dressing: {
    fence: { post: ['#3a3030', '#56463c'], rail: '#ff6a1a' },
    bale: { body: '#3d3638', band: '#ff7a1a' },
    startArchS: 14,
    tents: [
      { s: 22, side: -1, pad: 5, color: '#ff4060' },
      { s: 34, side: 1, pad: 5, color: '#fe9621' },
      { at: 'finish', s: -32, side: -1, pad: 4, color: '#d8b060' },
      { at: 'finish', s: -16, side: 1, pad: 4, color: '#d8b060' },
      { at: 'finish', s: 12, lat: (c) => -(c.HW[Math.floor(c.finishS)] + 9), color: '#c99a4a' },
    ],
    startFlags: { count: 6, s0: 6, step: 9 },
    finishFlags: { count: 8, ds0: -60, step: 10 },
  },

  crowd: { start: 34, finish: 70, ramp: 8, branchRamp: 6, hay: 8, canyon: 0, bridge: 8, meadow: 12 },

  hooks: {
    setup(ctx) {
      const V = vol(ctx);
      const { mainOff, HW } = ctx;
      // lava tube: camera ceiling (arch) and solid walls along both sides
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let s = V.tA; s <= V.tB; s += 2) for (const l of [-12, 12]) { const [x, z] = mainOff(s, l); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const LC = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
      ctx.addCeiling({ x0, x1, z0, z1, height: (x, z) => { ctx.locate(x, z, LC); return LC.over ? NaN : tubeRoof(ctx, LC.s, LC.perp); } });
      for (let s = V.tA + 1; s < V.tB - 1; s += 3) {
        for (const sd of [-1, 1]) {
          const k = Math.floor(s), l = sd * (HW[k] + 1.25);
          const [ax, az] = mainOff(s, l), [bx, bz] = mainOff(Math.min(V.tB - 1, s + 3), l);
          ctx.addWall(ax, az, bx, bz, 0.55, 'wall');
        }
      }
    },

    props(ctx) {
      const V = vol(ctx);
      const { THREE, rnd, paint, merge, placed, mainOff, groundAt, HW, WALL, YAW, ZF, N, finishS, sOf, pt } = ctx;
      const LASTK = N - 2;
      // ---- shared uniforms / materials
      V.fogU = { c: { value: C_(SKY_TOP.fog) }, n: { value: SKY_TOP.near }, f: { value: SKY_TOP.far } };
      V.lavaTex = lavaTexture(ctx);
      V.lavaMat = new THREE.MeshLambertMaterial({ color: C_('#ff8a3a'), map: V.lavaTex, emissive: C_('#ff5a10'), emissiveMap: V.lavaTex, emissiveIntensity: 1.0, side: THREE.DoubleSide }); V.lavaGeos = [];

      // ---- stray colliders inside lava (scatter happens before props) are removed
      for (let i = ctx.colliders.length - 1; i >= 0; i--) {
        const c = ctx.colliders[i];
        if ((c.kind === 'rock' || c.kind === 'tree' || c.kind === 'column' || c.kind === 'bush') && lavaXZ(ctx, c.x, c.z, c.r + 0.6)) ctx.colliders.splice(i, 1);
      }

      // ---- lava channel ribbons + embers
      const emb = [], embPh = [];
      for (const L of V.lava) {
        const path = [];
        for (let s = L.s0; s <= L.s1 + 0.01; s += 2) {
          const tp = sm(L.s0, L.s0 + 10, s) * sm(L.s1, L.s1 - 10, s);
          const [x, z] = mainOff(s, L.lat);
          path.push({ x, z, w: tp, b: ctx.inBranchCorridor(x, z, 4) });
        }
        // pinch the ribbon shut where a branch corridor crosses the channel (the carve skips branches too)
        for (let i = 0; i < path.length; i++) { let near = 0; for (let q = Math.max(0, i - 4); q <= Math.min(path.length - 1, i + 4); q++) if (path[q].b) near = Math.max(near, 1 - Math.abs(q - i) / 5); path[i].w *= 1 - near; }
        // ribbon width tapers at the ends: build in short pieces of constant width
        const m = ctx.ribbon(path, { width: L.w + 0.6, yOff: L.far ? 0.35 : 0.3, material: V.lavaMat, uvScale: 4, add: false }); V.lavaGeos.push(m.geometry);
        // pinch the ends by moving end vertices toward the centreline
        const pa = m.geometry.attributes.position;
        for (let i = 0; i < path.length; i++) {
          const w = path[i].w; if (w > 0.999) continue;
          for (const sd of [0, 1]) {
            const v = i * 2 + sd, ox = pa.getX(v) - path[i].x, oz = pa.getZ(v) - path[i].z;
            const nx = path[i].x + ox * w, nz = path[i].z + oz * w;
            pa.setXYZ(v, nx, groundAt(nx, nz) + 0.3, nz);
          }
        }
        pa.needsUpdate = true; m.geometry.computeBoundingSphere();
        m.receiveShadow = false;
        for (let s = L.s0 + 6; s < L.s1 - 6; s += L.far ? 5 : 2.5) {
          const [x, z] = mainOff(s, L.lat + (rnd() - 0.5) * L.w * 0.6);
          if (ctx.inBranchCorridor(x, z, 4)) continue;
          emb.push(x, groundAt(x, z) + 0.4, z); embPh.push(rnd());
        }
      }
      // lava in the ravine under the bridge: recolour the engine's creek plane
      for (const o of ctx.root.children) {
        if (o.isMesh && o.geometry && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width === 90 && o.geometry.parameters.height === 7) {
          o.material = V.lavaMat; o.scale.set(1.2, 1, 2.2); o.position.y += 0.6;
          for (let q = 0; q < 30; q++) { emb.push(o.position.x + (rnd() - 0.5) * 60 * Math.cos(o.rotation.y), o.position.y + 0.3, o.position.z - (rnd() - 0.5) * 60 * Math.sin(o.rotation.y)); embPh.push(rnd()); }
        }
      }

      // ---- crater: lava lake + plume
      {
        const lake = new THREE.Mesh(new THREE.CircleGeometry(V.cr * 0.62, 28).rotateX(-Math.PI / 2), V.lavaMat);
        lake.geometry.translate(V.cx, V.floorY + 0.6, V.cz); lake.geometry.computeBoundingSphere();
        V.lavaGeos.push(lake.geometry);
        const pp = [], ph = [];
        for (let i = 0; i < 40; i++) { pp.push(V.cx + (rnd() - 0.5) * 40, V.floorY + 5, V.cz + (rnd() - 0.5) * 40); ph.push(i / 40 + rnd() * 0.02); }
        ctx.add(makePoints(ctx, V, pp, ph, { rise: 260, spread: 70, size: 70, rate: 0.025, color: '#6a5550', color2: '#3a3032', opacity: 0.6, grow: 2.0 }));
        const gp = [], gph = [];
        for (let i = 0; i < 14; i++) { gp.push(V.cx + (rnd() - 0.5) * 70, V.floorY + 1, V.cz + (rnd() - 0.5) * 70); gph.push(rnd()); }
        ctx.add(makePoints(ctx, V, gp, gph, { rise: 30, spread: 10, size: 28, rate: 0.12, color: '#ff8a3a', color2: '#ff3a10', opacity: 0.35, additive: true }));
      }

      // ---- steam vents: sulphur-stained mounds beside the trail (hop-able collider) + far vents for ambience
      const st = [], stPh = [];
      const vent = merge([
        paint(new THREE.CylinderGeometry(0.55, 1.5, 0.6, 9).translate(0, 0.3, 0), '#4a4038'),
        paint(new THREE.CylinderGeometry(0.62, 0.66, 0.08, 9).translate(0, 0.62, 0), '#d8c84a'),
        paint(new THREE.CylinderGeometry(0.35, 0.4, 0.1, 8).translate(0, 0.64, 0), '#1a1414'),
      ]);
      const endVents = sOf(16, 0.1);
      const ventOk = (s, lat, x, z, pad) => !(ctx.inKickZone(x, z) || ctx.inBranchCorridor(x, z, pad) || lavaAt(V, s, lat, 2.5) ||
        (s > V.tA - 25 && s < V.tB + 15) || (s > sOf(15, 0) - 20 && s < sOf(15, 1) + 20) || s < 45);
      for (let s = 50; s < endVents; s += 34 + rnd() * 22) {
        const k = Math.floor(s), side = rnd() < 0.5 ? -1 : 1, lat = side * (HW[k] + 2.8 + rnd() * 3);
        const [x, z] = mainOff(s, lat);
        if (Math.abs(lat) > WALL[k] - 1 || !ventOk(s, lat, x, z, 2)) continue;
        const y = groundAt(x, z);
        ctx.addPart(placed(vent, x, y - 0.12, z, rnd() * 6));
        ctx.addCollider(x, z, 0.9, 'vent', 0.65);
        for (let p = 0; p < 12; p++) { st.push(x + (rnd() - 0.5) * 0.5, y + 0.5, z + (rnd() - 0.5) * 0.5); stPh.push(p / 12 + rnd() * 0.05); }
      }
      for (let i = 0; i < 46; i++) {
        const s = 20 + rnd() * (endVents - 20), k = Math.floor(s), lat = (rnd() < 0.5 ? -1 : 1) * (WALL[k] + 6 + rnd() * 70);
        const [x, z] = mainOff(s, lat);
        if (!ventOk(s, lat, x, z, 6)) continue;
        const y = groundAt(x, z);
        ctx.addPart(placed(vent, x, y - 0.12, z, rnd() * 6, 1.6, 1.2, 1.6));
        for (let p = 0; p < 10; p++) { st.push(x + (rnd() - 0.5) * 0.8, y + 0.6, z + (rnd() - 0.5) * 0.8); stPh.push(p / 10 + rnd() * 0.05); }
      }
      if (st.length) ctx.add(makePoints(ctx, V, st, stPh, { rise: 9, spread: 2.2, size: 2.6, rate: 0.28, color: '#f4f0ea', color2: '#c8c4c0', opacity: 0.5, grow: 2.2 }));
      if (emb.length) ctx.add(makePoints(ctx, V, emb, embPh, { rise: 6, spread: 1.2, size: 0.32, rate: 0.35, color: '#ffd060', color2: '#ff3a10', opacity: 1.0, additive: true, grow: 0.3 }));

      // ---- falling ash around the camera (upper mountain only; amount set in update)
      {
        const n = 420, ar = ctx.mulberry32(ctx.seed * 17 + 5), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { pos[i * 3] = ar() * 90; pos[i * 3 + 1] = ar() * 40; pos[i * 3 + 2] = ar() * 90; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        V.ashU = { uFocus: { value: new THREE.Vector3() }, uAmt: { value: 1 }, uTime: ctx.uTime, uScale: { value: 420 } };
        const mat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, fog: false, uniforms: V.ashU,
          vertexShader: `uniform vec3 uFocus; uniform float uTime, uScale; varying float vD;
            void main(){ vec3 box = vec3(90.0, 40.0, 90.0); vec3 p = position + vec3(sin(uTime*0.3 + position.y)*2.0, -uTime*1.6, uTime*0.7);
              p = mod(p - uFocus + box*0.5, box) + uFocus - box*0.5;
              vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; vD = -mv.z;
              gl_PointSize = 0.22*uScale/max(vD, 0.5); }`,
          fragmentShader: `uniform float uAmt; varying float vD; void main(){ vec2 c = gl_PointCoord - 0.5; if (length(c) > 0.5) discard;
              gl_FragColor = vec4(0.42, 0.39, 0.38, 0.75*uAmt*(1.0 - smoothstep(20.0, 45.0, vD)));
              #include <colorspace_fragment>
            }`,
        });
        const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = 3;
        V.ash = p; ctx.add(p);
      }

      // ---- lava tube: arch, lid over the cleft, portals, glowing cracks, sign
      {
        const ringN = 16, rows = [];
        for (let s = V.tA; s <= V.tB + 0.01; s += 1.5) rows.push(Math.min(s, V.tB));
        const pos = [], colA = [], idx = [];
        const cA = C_('#2a2524'), cB = C_('#463a36'), cG = C_('#7a3018'), cLid = C_('#3a3232'), cPort = C_('#251f1f'), tmp = new THREE.Color();
        const capY = rows.map((s) => {
          const k = Math.floor(s), w = HW[k] + 8;
          const [lx, lz] = mainOff(s, -w), [rx, rz] = mainOff(s, w);
          return Math.max(ctx.mainY(s) + TUBE_H + 1.6, Math.min(groundAt(lx, lz), groundAt(rx, rz)) - 0.8);
        });
        for (let i = 1; i < capY.length - 1; i++) capY[i] = (capY[i - 1] + capY[i] + capY[i + 1]) / 3;
        const vtx = (x, y, z, c) => { pos.push(x, y, z); colA.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
        const archP = (s, th) => { const k = Math.floor(s), A = HW[k] + 1.6, lat = -A * Math.cos(th); const [x, z] = mainOff(s, lat); return [x, ctx.mainY(s) - 0.6 + (TUBE_H + 0.6) * Math.sin(th), z, lat]; };
        // inner arch
        const base = pos.length / 3;
        rows.forEach((s) => {
          for (let i = 0; i <= ringN; i++) {
            const th = Math.PI * i / ringN, [x, y, z] = archP(s, th);
            const n = ctx.noise.n2(s * 0.3, i * 0.9);
            tmp.copy(cA).lerp(cB, 0.5 + 0.5 * n);
            if (i <= 1 || i >= ringN - 1) tmp.lerp(cG, 0.6);
            vtx(x, y, z, tmp);
          }
        });
        for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < ringN; i++) {
          const a = base + r * (ringN + 1) + i, b = a + 1, c = a + ringN + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
        // lid strip
        const lb = pos.length / 3;
        rows.forEach((s, r) => {
          const k = Math.floor(s), w = HW[k] + 9;
          for (const l of [-w, w]) { const [x, z] = mainOff(s, l); vtx(x, capY[r], z, cLid); }
        });
        for (let r = 0; r < rows.length - 1; r++) { const a = lb + r * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        // portals (entrance and exit faces from the arch up to the lid)
        for (const [r, s] of [[0, rows[0]], [rows.length - 1, rows[rows.length - 1]]]) {
          const pb = pos.length / 3, k = Math.floor(s), w = HW[k] + 9;
          for (let i = 0; i <= ringN; i++) {
            const th = Math.PI * i / ringN, [x, y, z] = archP(s, th);
            vtx(x, y, z, cPort);
            const lat = -w * Math.cos(th), [ox, oz] = mainOff(s, lat);
            vtx(ox, Math.max(capY[r] + 0.3, y + 1), oz, tmp.copy(cPort).lerp(cLid, 0.6));
          }
          for (let i = 0; i < ringN; i++) { const a = pb + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
          // jagged rock lip over the portal
          for (let q = 0; q < 7; q++) {
            const lat = (q - 3) * 2.2, [x, z] = mainOff(s + (r ? 0.6 : -0.6), lat);
            ctx.addPart(paint(placed(new THREE.ConeGeometry(0.55, 1.6 + (q % 3) * 0.6, 5), x, ctx.mainY(s) + TUBE_H + 0.3 - (q % 2) * 0.4, z, q, 1, 1, 1, Math.PI), q % 2 ? '#2e2828' : '#3a3030'));
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
        g.setIndex(idx);
        g.computeVertexNormals(); g.computeBoundingSphere();
        const tube = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }));
        tube.castShadow = true; tube.receiveShadow = true;
        ctx.add(tube, true);
        // glowing cracks at the foot of both walls and along the crown
        for (const l of [-1, 1]) {
          const path = [];
          for (let s = V.tA + 1; s <= V.tB - 1; s += 2) { const k = Math.floor(s), [x, z] = mainOff(s, l * (HW[k] + 1.05)); path.push({ x, z, y: groundAt(x, z) + 0.12 }); }
          V.lavaGeos.push(ctx.ribbon(path, { width: 0.6, yOff: 0, material: V.lavaMat, add: false }).geometry);
        }
        // LAVA TUBE sign over the entrance
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
        const sg = cv.getContext('2d');
        sg.fillStyle = '#191535'; sg.fillRect(0, 0, 512, 128); sg.strokeStyle = '#ff6a1a'; sg.lineWidth = 10; sg.strokeRect(5, 5, 502, 118);
        sg.font = 'bold 76px Impact, "Arial Black", sans-serif'; sg.textAlign = 'center'; sg.textBaseline = 'middle';
        sg.lineWidth = 8; sg.strokeStyle = '#3a0a00'; sg.strokeText('LAVA TUBE', 256, 68); sg.fillStyle = '#ffb030'; sg.fillText('LAVA TUBE', 256, 68);
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
        const [sx, sz, syaw] = ctx.mainPt(V.tA - 0.35);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
        sign.geometry.rotateY(syaw).translate(sx, ctx.mainY(V.tA) + TUBE_H + 1.1, sz); sign.geometry.computeBoundingSphere();
        ctx.add(sign, true);
      }

      // ---- tiki finish: carved totems beside the arch, thatch roof, torches along the run-in
      {
        const k = Math.min(LASTK, Math.floor(finishS)), yaw = YAW[k];
        const half = HW[k] + 1.8;
        const pl = pt(finishS, -half), pr = pt(finishS, half), top = Math.max(pl.y, pr.y) + 6.2;
        const TC = ['#8a5a30', '#a8743f', '#6b4226', '#9a6a38'];
        const face = (x, y, z, i) => {
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw), o = 0.7; // face toward approaching riders (-forward)
          const at = (dx, dy, g, hex) => { const rx = Math.cos(yaw), rz = -Math.sin(yaw); ctx.addPart(paint(placed(g, x + rx * dx - fx * o, y + dy, z + rz * dx - fz * o, yaw), hex)); };
          at(-0.32, 0.25, new THREE.BoxGeometry(0.34, 0.26, 0.12), '#fffdeb'); at(0.32, 0.25, new THREE.BoxGeometry(0.34, 0.26, 0.12), '#fffdeb');
          at(-0.32, 0.22, new THREE.BoxGeometry(0.14, 0.16, 0.16), '#191535'); at(0.32, 0.22, new THREE.BoxGeometry(0.14, 0.16, 0.16), '#191535');
          at(0, 0.5, new THREE.BoxGeometry(1.0, 0.12, 0.14), '#3a2414');
          at(0, -0.32, new THREE.BoxGeometry(0.75, 0.22, 0.12), i % 2 ? '#ff4060' : '#191535');
          at(0, 0.0, new THREE.BoxGeometry(0.18, 0.3, 0.2), TC[(i + 2) % 4]);
        };
        for (const sd of [-1, 1]) {
          const p = pt(finishS, sd * (half + 1.9));
          for (let i = 0; i < 5; i++) {
            ctx.addPart(paint(placed(new THREE.BoxGeometry(1.3, 1.7, 1.3).translate(0, 0.85, 0), p.x, p.y - 0.2 + i * 1.7, p.z, yaw), TC[i % 4]));
            face(p.x, p.y - 0.2 + i * 1.7 + 0.85, p.z, i);
          }
          ctx.addPart(paint(placed(new THREE.ConeGeometry(1.0, 1.2, 4), p.x, p.y - 0.2 + 5 * 1.7 + 0.6, p.z, yaw + Math.PI / 4), '#2fa03a'));
          ctx.addCollider(p.x, p.z, 0.9, 'tiki', 9);
        }
        // thatch roof over the banner
        const span = (half + 1.9) * 2 + 3, mx = (pl.x + pr.x) / 2, mz = (pl.z + pr.z) / 2;
        const roof = new THREE.CylinderGeometry(1.7, 1.7, span, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
        ctx.addPart(paint(placed(roof, mx, top + 3.1, mz, yaw, 1, 0.75, 1), '#d8b060'));
        ctx.addPart(paint(placed(new THREE.BoxGeometry(span + 0.4, 0.25, 0.3), mx, top + 2.3, mz, yaw), '#6b4226'));
        // torches
        const flames = [];
        const pole = new THREE.CylinderGeometry(0.07, 0.09, 2.6, 5).translate(0, 1.3, 0);
        const flame = new THREE.ConeGeometry(0.22, 0.75, 6).translate(0, 2.95, 0);
        const cup = new THREE.CylinderGeometry(0.2, 0.12, 0.3, 6).translate(0, 2.6, 0);
        for (let s = finishS - 96; s <= finishS + 14; s += 11) {
          const kk = Math.min(LASTK, Math.floor(s));
          for (const sd of [-1, 1]) {
            const p = pt(s, sd * (HW[kk] + 2.6));
            if (ctx.inKickZone(p.x, p.z) || ctx.inBranchCorridor(p.x, p.z, 1)) continue;
            ctx.addPart(paint(placed(pole, p.x, p.y - 0.1, p.z), '#b89050'));
            ctx.addPart(paint(placed(cup, p.x, p.y - 0.1, p.z), '#5a3a20'));
            flames.push(paint(placed(flame, p.x, p.y - 0.1, p.z), '#ffffff'));
            ctx.addCollider(p.x, p.z, 0.12, 'post');
          }
        }
        // torches at the tube entrance and the start too
        for (const [s, l] of [[V.tA - 4, 1], [V.tA - 4, -1], [10, 1], [10, -1], [40, 1], [40, -1]]) {
          const kk = Math.floor(s), p = pt(s, l * (HW[kk] + 2.4));
          if (ctx.inKickZone(p.x, p.z) || ctx.inBranchCorridor(p.x, p.z, 1)) continue;
          ctx.addPart(paint(placed(pole, p.x, p.y - 0.1, p.z), '#b89050'));
          ctx.addPart(paint(placed(cup, p.x, p.y - 0.1, p.z), '#5a3a20'));
          flames.push(paint(placed(flame, p.x, p.y - 0.1, p.z), '#ffffff'));
          ctx.addCollider(p.x, p.z, 0.12, 'post');
        }
        if (flames.length) {
          V.flameMat = new THREE.MeshBasicMaterial({ color: C_('#ffa030'), vertexColors: true });
          const fm = new THREE.Mesh(merge(flames), V.flameMat);
          ctx.add(fm, false);
        }
      }

      // ---- every lava surface (channels, crater lake, tube cracks) shares one material: one draw call
      if (V.lavaGeos.length) {
        const lm = new THREE.Mesh(merge(V.lavaGeos), V.lavaMat);
        lm.receiveShadow = false;
        ctx.add(lm, false);
      }

      // ---- distant volcanic islands in the sea (follow the camera like the mountain ring)
      {
        const grp = new THREE.Group();
        grp.userData.dynamic = true;
        const prof = [[760, -60], [700, 0], [520, 50], [350, 120], [230, 220], [150, 320], [105, 395], [92, 392], [70, 365]].map(([r, y]) => new THREE.Vector2(r, y));
        const lat = new THREE.LatheGeometry(prof, 40);
        const cols = [], pa = lat.attributes.position, cb = C_('#8a9cb0'), ct = C_('#3a3036'), cg = C_('#ff6a2a'), tc = new THREE.Color();
        for (let i = 0; i < pa.count; i++) {
          const y = pa.getY(i), x = pa.getX(i), z = pa.getZ(i);
          tc.copy(cb).lerp(ct, sm(0, 300, y) * (0.85 + 0.15 * Math.sin(Math.atan2(z, x) * 9)));
          if (y > 380) tc.lerp(cg, sm(380, 395, y) * 0.8);
          cols.push(tc.r, tc.g, tc.b);
        }
        lat.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        V.islandMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
        // true positions out at sea; update() pulls each one toward the camera and scales it down by the same
        // factor (skybox trick), so it keeps its apparent size but never sits inside the mountain or past the far plane
        const xe = ctx.X[N - 1], ze = ctx.Z[N - 1];
        V.isl = [];
        for (const [x, z, sc] of [[xe + 700, ze - 1300, 1], [xe - 1100, ze - 1700, 0.6]]) {
          const m = new THREE.Mesh(lat, V.islandMat); m.frustumCulled = false; m.renderOrder = -9; grp.add(m);
          const pp = [], ph = [];
          for (let i = 0; i < 22; i++) { pp.push((rnd() - 0.5) * 60, 390, (rnd() - 0.5) * 60); ph.push(i / 22); }
          const pl = makePoints(ctx, V, pp, ph, { rise: 420, spread: 160, size: 260, rate: 0.012, color: '#8a7a78', color2: '#b0a6a4', opacity: 0.55, grow: 1.6, fog: false });
          pl.renderOrder = -8; m.add(pl);
          V.isl.push({ m, pl, x, z, sc });
        }
        V.islands = grp;
        ctx.add(grp);
      }
    },

    update(dt, t, focus, ctx) {
      const V = ctx._vol;
      if (!V || !V.lavaMat) return;
      V.lavaTex.offset.y = (-t * 0.035) % 1;
      V.lavaMat.emissiveIntensity = 0.95 + 0.22 * Math.sin(t * 2.1) + 0.08 * Math.sin(t * 7.3);
      if (V.flameMat) { const f = 0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 5.3); V.flameMat.color.setRGB(1.0 * f, 0.55 * f, 0.15 * f); }
      // sky: orange ash haze high up, clearing to tropical light below
      if (!V.sky) {
        const root = ctx.root, scene = root.parent;
        V.sky = {
          scene,
          skyMesh: root.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.uHor),
          clouds: root.children.find((o) => o.geometry && o.geometry.parameters && o.geometry.parameters.radiusTop === 1500),
          sun: root.children.find((o) => o.isDirectionalLight),
          hemi: root.children.find((o) => o.isHemisphereLight),
          A: Object.fromEntries(Object.entries(SKY_TOP).map(([k, v]) => [k, typeof v === 'string' ? C_(v) : v])),
          B: Object.fromEntries(Object.entries(SKY_BOT).map(([k, v]) => [k, typeof v === 'string' ? C_(v) : v])),
          c: new THREE.Color(), u: -1,
        };
      }
      const S = V.sky;
      ctx.locate(focus.x, focus.z, V.L);
      const u = sm(ctx.sOf(5, 0.6), ctx.sOf(16, 0.5), V.L.s);
      if (Math.abs(u - S.u) > 1e-4) {
        S.u = u;
        const mix = (key, out) => out.copy(S.A[key]).lerp(S.B[key], u);
        if (S.scene && S.scene.fog) { mix('fog', S.scene.fog.color); S.scene.fog.near = S.A.near + (S.B.near - S.A.near) * u; S.scene.fog.far = S.A.far + (S.B.far - S.A.far) * u; }
        if (S.scene && S.scene.background && S.scene.background.isColor) mix('bg', S.scene.background);
        if (S.skyMesh) { const U = S.skyMesh.material.uniforms; mix('hor', U.uHor.value); mix('zen', U.uZen.value); mix('below', U.uSea.value); }
        if (S.clouds) mix('cloud', S.clouds.material.color);
        if (S.sun) { mix('sun', S.sun.color); S.sun.intensity = S.A.sunI + (S.B.sunI - S.A.sunI) * u; }
        if (S.hemi) { mix('hs', S.hemi.color); mix('hg', S.hemi.groundColor); S.hemi.intensity = S.A.hI + (S.B.hI - S.A.hI) * u; }
        if (S.scene && S.scene.fog) { V.fogU.c.value.copy(S.scene.fog.color); V.fogU.n.value = S.scene.fog.near; V.fogU.f.value = S.scene.fog.far; }
        if (V.islandMat) V.islandMat.color.copy(S.c.set('#e0b0a0').lerp(C_('#ffffff'), u));
        if (V.ashU) V.ashU.uAmt.value = 1 - sm(0.15, 0.6, u);
      }
      if (V.ashU) { V.ashU.uFocus.value.set(focus.x, focus.y + 10, focus.z); V.ash.visible = V.ashU.uAmt.value > 0.01; }
      if (V.isl) {
        for (const I of V.isl) {
          const dx = I.x - focus.x, dy = -25 - focus.y, dz = I.z - focus.z, d = Math.hypot(dx, dz), k = Math.min(1, 1500 / d);
          I.m.position.set(focus.x + dx * k, focus.y + dy * k, focus.z + dz * k);
          I.m.scale.setScalar(I.sc * k);
          I.pl.material.uniforms.uSize.value = 260 * I.sc * k;
        }
        V.islands.updateMatrixWorld(true);
      }
    },

    // lava channels and the lava ravine floor
    surface(x, z, name, q, ctx) {
      if (name === 'water') return ctx.groundAt(x, z) > 3 ? 'lava' : name;
      const V = vol(ctx);
      if (q && q.over === 0 && lavaAt(V, q.s, q.lat, 0) && !ctx.inBranchCorridor(x, z, 0)) return 'lava';
      return name;
    },
    // lava channels beside the trail are out of bounds (wipeout + respawn); branches are never touched
    outOfBounds(x, z, c, oob, ctx) {
      if (oob || c.branch) return oob;
      const V = vol(ctx);
      if (c.over === 0 && lavaAt(V, c.s, c.lateral, -0.35, true) && !ctx.inBranchCorridor(x, z, 2)) return true;
      return oob;
    },
  },
};

const CRUST = C_('#1c1414'), GLOW = C_('#ff5a1a'), ASHC = C_('#7a7270');
