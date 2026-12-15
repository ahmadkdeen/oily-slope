// cast.js: the Oily Party cast as 3D pixel-art (voxel) downhill riders (three.js r170).
// Owner: cast agent. Contract: CONTRACT3D.md (cast.js section + v2.2 "Characters: 3D pixel art" and "Wipeouts").
//
// createRider(name) -> RiderModel {
//   object, setPose(pose, dt), dispose(),
//   wipeout({ pos, vel, yaw, kind }, heightAt, normalAt), update(dt), endWipeout(),
//   wipeoutActive (bool), wipeoutFocus ({x,y,z} world, for the camera) }
//   object: THREE.Group, origin at the ground contact between the wheels, facing -Z, +Y up.
//   The integrator sets object.position / rotation (including the lean roll and pitch);
//   setPose() only animates the rig inside it. During a wipeout the model places itself in world
//   space (object.position = crash pos, rotation identity) and ignores setPose until endWipeout().
//
// Design
// - Every body part and bike part is its own rigid voxel mesh (6 cm voxels for the rider, 5 cm for
//   the bike), parented to a bone of a 29-bone hierarchy. Exposed faces only, baked face shading,
//   voxel ambient occlusion and per-voxel jitter in vertex colours; one shared MeshLambertMaterial.
//   About 22 draw calls per rider (+ shadow pass); props only draw while used.
// - Colours from the live Oily Party palettes (js/riders.js); faces / hats / hair drawn in voxels.
// - Animation is procedural: a pose struct is computed from smoothed inputs, layered with
//   trick / action envelopes, then solved with two-bone IK (feet to pedals, hands to grips).
// - Wipeouts: rider and bike become two rigid bodies (impulse contacts against heightAt/normalAt),
//   limbs flail with the tumble rate, then settle face down; voxel dust and circling stars.
//
// Conventions: steer > 0 = turning right (v1 input convention), lean > 0 = leaning left,
// action.dir = +1 right / -1 left, action.t and trick.t run 0..1.
//
// v2.3 additions (all optional, neutral when absent, smoothed inside setPose):
//   pose.hop 0..1 preload crouch; pose.hopT = seconds since the pop (-1 / absent = none): legs snap
//     straight (~0.1 s), then he pulls the bike up level under him (until ~0.6 s).
//   pose.leanFB -1 (weight back behind the saddle) .. +1 (forward over the bars), ground and air.
//   pose.slide -1..1 powerslide, sign = turn direction (+ = right): hips low, inside foot dabbing,
//     opposite lock on the bars. game.js yaws the object for the drift angle.
//   pose.sprint bool: out of the saddle, bike rocks side to side in sync with pose.pedal.
//   pose.stagger 0..1 + pose.staggerSide (+1 = body knocked to his right, -1 left): hit reaction.
//   action.weapon 'Shove'|'Punch'|'Kick'|'Stick'|'Bottle'|'Oil Can' on punch/kick/stick actions:
//     keyframed wind-up -> snap strike (t ~0.4) -> follow-through; props shown in the swinging hand.
//     throw + weapon 'Oil Can' shows the can instead of the bottle.
//   wipeout kind 'bail': kicks the bike away, lands on his feet, stumbles, rolls once, then sprawls.
// export createImpactBurst(scene) -> { mesh, spawn(pos, color, power 0..1), update(dt), active, dispose() }
//   24 instanced voxel cubes per burst, 4 bursts pooled, 1 draw call.

import * as THREE from 'three';

const { sin, cos, PI, min, max, abs, sqrt } = Math;
const TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V3 = THREE.Vector3;

export const CAST_NAMES = ['Boozer', 'Mack', 'Rio', 'Hank', 'Duke', 'Lou'];

// ------------------------------------------------------------------ characters
// Colours follow js/riders.js (live Oily Party palettes). Lengths in metres.
const BASE = {
  legT: 0.43, legS: 0.43, armU: 0.29, armF: 0.27, spine: 0.17, chest: 0.3, neck: 0.07,
  hipW: 0.095, shW: 0.2, shDrop: 0.06, chestW: 0.2, chestD: 0.135, waistW: 0.165, waistD: 0.13,
  belly: 0.02, armR: 0.056, foreR: 0.048, handS: 1, thighR: 0.078, shinR: 0.056, headR: 0.135,
  neckR: 0.055, hunch: 0, bicep: 0.15,
};
const CHARS = {
  Boozer: {
    ...BASE, skin: '#7a4436', skinDark: '#4a2430', hair: '#14101c', top: 'none', shorts: '#ff3289', shorts2: '#e90064',
    shoe: 'flip', shoeCol: '#ff3289', frame: '#ffb000', frame2: '#fff069', frameDark: '#9f4a14', frameMetal: true, grip: '#ff3289',
    legT: 0.48, legS: 0.47, armU: 0.34, armF: 0.32, spine: 0.2, chest: 0.38, neck: 0.15, hipW: 0.13, shW: 0.32, shDrop: 0.1,
    chestW: 0.32, chestD: 0.2, waistW: 0.2, waistD: 0.17, belly: 0, armR: 0.1, foreR: 0.084, handS: 1.45, thighR: 0.12,
    shinR: 0.088, headR: 0.135, neckR: 0.105, bicep: 0.35, hairStyle: 'buzz', backInk: true,
  },
  Mack: {
    ...BASE, skin: '#e8965a', hair: '#1c1927', top: 'hawaii', shirt: '#2376e7', petal: '#ffffff', petalMid: '#ffc426', leaf: '#172659',
    shorts: '#a08a68', shorts2: '#5e4f44', shoe: 'shoe', shoeCol: '#d31e2f', frame: '#d31e2f', frame2: '#ff7a6a', frameDark: '#84213c',
    grip: '#100e19', hairStyle: 'cap', cap: '#d31e2f', cap2: '#ff3a31', beard: true,
  },
  Rio: {
    ...BASE, skin: '#ee8f50', hair: '#35233f', hair2: '#533250', top: 'tee', shirt: '#04b765', shirt2: '#017451',
    shorts: '#2a4181', shorts2: '#18224b', shoe: 'shoe', shoeCol: '#d83122', frame: '#fe7a25', frame2: '#ffc46a', frameDark: '#8f301a',
    grip: '#100e19', legT: 0.45, legS: 0.44, armU: 0.3, armF: 0.28, spine: 0.18, chest: 0.29, neck: 0.075, hipW: 0.09, shW: 0.19,
    chestW: 0.185, chestD: 0.12, waistW: 0.15, waistD: 0.12, belly: 0, armR: 0.05, foreR: 0.044, thighR: 0.072, shinR: 0.052,
    headR: 0.13, neckR: 0.05, hairStyle: 'wave',
  },
  Hank: {
    ...BASE, skin: '#ffb57c', hair: '#ffca3a', hair2: '#fff069', top: 'stripe', shirt: '#ffca0e', shirt2: '#e58810', stripe: '#379ce2',
    shorts: '#304d90', shorts2: '#202858', shoe: 'shoe', shoeCol: '#255699', frame: '#2f6fd0', frame2: '#73cbf7', frameDark: '#193560',
    grip: '#100e19', legT: 0.41, legS: 0.41, armU: 0.28, armF: 0.26, spine: 0.18, chest: 0.28, neck: 0.055, hipW: 0.1, shW: 0.205,
    chestW: 0.235, chestD: 0.18, waistW: 0.245, waistD: 0.2, belly: 0.11, armR: 0.062, foreR: 0.053, thighR: 0.088, shinR: 0.064,
    headR: 0.142, neckR: 0.062, hairStyle: 'spiky', shades: true,
  },
  Duke: {
    ...BASE, skin: '#b8683f', hair: '#231c31', top: 'vest', shirt: '#ff7412', shirt2: '#dc371d', strap: '#100e19', patch: '#ffec7c',
    shorts: '#273a72', shorts2: '#15224d', shoe: 'shoe', shoeCol: '#1359d6', frame: '#16a162', frame2: '#7bea38', frameDark: '#0a6260',
    grip: '#100e19', legT: 0.44, legS: 0.44, armU: 0.3, armF: 0.28, spine: 0.17, chest: 0.32, neck: 0.07, hipW: 0.1, shW: 0.235,
    chestW: 0.225, chestD: 0.145, waistW: 0.165, waistD: 0.13, belly: 0, armR: 0.068, foreR: 0.057, thighR: 0.082, shinR: 0.06,
    headR: 0.135, neckR: 0.064, bicep: 0.32, hairStyle: 'band', band: '#1359d6', band2: '#328efc', whistle: true,
  },
  Lou: {
    ...BASE, skin: '#ffbe8e', hair: '#e8ecf3', top: 'hawaii', shirt: '#ab4df2', petal: '#ffe9ff', petalMid: '#ffc426', leaf: '#501573',
    shorts: '#b09a74', shorts2: '#7d6650', shoe: 'shoe', shoeCol: '#863a41', socks: '#ffffff', frame: '#07add3', frame2: '#54ffef',
    frameDark: '#0a6260', grip: '#100e19', legT: 0.45, legS: 0.45, armU: 0.31, armF: 0.29, spine: 0.17, chest: 0.29, neck: 0.085,
    hipW: 0.085, shW: 0.175, shDrop: 0.05, chestW: 0.165, chestD: 0.115, waistW: 0.145, waistD: 0.12, belly: 0.03, armR: 0.04,
    foreR: 0.034, handS: 0.9, thighR: 0.055, shinR: 0.04, headR: 0.13, neckR: 0.04, hunch: 1, bicep: 0, hairStyle: 'old', tache: true,
  },
};

// ------------------------------------------------------------------ bike layout (bike space = rider space at rest)
const BK = {
  R: 0.36, rA: new V3(0, 0.36, 0.6), fA: new V3(0, 0.36, -0.62), BB: new V3(0, 0.35, 0.13), crank: 0.165, pedalX: 0.19,
};
BK.axis = new V3(0, 0.891, 0.454).normalize();                    // steering axis, pointing up
BK.P0 = BK.fA.clone().addScaledVector(new V3(0, -0.454, 0.891), 0.045); // axis point level with the axle
BK.H0 = BK.P0.clone().addScaledVector(BK.axis, 0.55);              // head tube bottom (steer bone)
BK.H1 = BK.P0.clone().addScaledVector(BK.axis, 0.70);              // head tube top
BK.gripL = new V3(-0.355, 1.07, -0.215);
BK.gripR = new V3(0.355, 1.07, -0.215);

// ------------------------------------------------------------------ skeleton
const BONES = ['rig', 'bike', 'steer', 'wheelF', 'wheelR', 'crank', 'pedalL', 'pedalR', 'rider', 'pelvis', 'spine', 'chest', 'neck', 'head',
  'armUL', 'armFL', 'handL', 'armUR', 'armFR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'stickL', 'stickR', 'bottle',
  'bottleL', 'canL', 'canR'];
const BI = Object.fromEntries(BONES.map((n, i) => [n, i]));
const PARENT = {
  rig: null, bike: 'rig', steer: 'bike', wheelF: 'steer', wheelR: 'bike', crank: 'bike', pedalL: 'crank', pedalR: 'crank', rider: 'rig',
  pelvis: 'rider', spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck', armUL: 'chest', armFL: 'armUL', handL: 'armFL',
  armUR: 'chest', armFR: 'armUR', handR: 'armFR', thighL: 'pelvis', shinL: 'thighL', footL: 'shinL', thighR: 'pelvis', shinR: 'thighR',
  footR: 'shinR', stickL: 'handL', stickR: 'handR', bottle: 'handR', bottleL: 'handL', canL: 'handL', canR: 'handR',
};

function localOffsets(C) {
  const o = {};
  const v = (x, y, z) => new V3(x, y, z);
  o.rig = v(0, 0, 0); o.bike = v(0, 0, 0); o.steer = BK.H0.clone(); o.wheelF = BK.fA.clone().sub(BK.H0); o.wheelR = BK.rA.clone();
  o.crank = BK.BB.clone(); o.pedalL = v(-BK.pedalX, -BK.crank, 0); o.pedalR = v(BK.pedalX, BK.crank, 0);
  o.rider = v(0, 0, 0); o.pelvis = v(0, C.legT + C.legS + 0.14, 0.2); o.spine = v(0, 0.07, 0); o.chest = v(0, C.spine, 0);
  o.neck = v(0, C.chest, 0); o.head = v(0, C.neck * 0.6, 0);
  o.armUL = v(-C.shW, C.chest - C.shDrop, 0.01); o.armFL = v(0, -C.armU, 0); o.handL = v(0, -C.armF, 0);
  o.armUR = v(C.shW, C.chest - C.shDrop, 0.01); o.armFR = v(0, -C.armU, 0); o.handR = v(0, -C.armF, 0);
  o.thighL = v(-C.hipW, -0.05, 0); o.shinL = v(0, -C.legT, 0); o.footL = v(0, -C.legS, 0);
  o.thighR = v(C.hipW, -0.05, 0); o.shinR = v(0, -C.legT, 0); o.footR = v(0, -C.legS, 0);
  const hl = 0.055 * C.handS;
  o.stickL = v(0, -hl, 0); o.stickR = v(0, -hl, 0); o.bottle = v(0, -hl, 0); o.bottleL = v(0, -hl, 0); o.canL = v(0, -hl, 0); o.canR = v(0, -hl, 0);
  return o;
}
function bindPositions(C) {
  const o = localOffsets(C), w = {};
  for (const n of BONES) w[n] = PARENT[n] ? w[PARENT[n]].clone().add(o[n]) : o[n].clone();
  return w;
}

// ------------------------------------------------------------------ voxels
// Body voxels: VB_ = 6 cm (a rider is ~26 voxels tall). Bike voxels: 5 cm so wheels still read round.
export const VOXEL = 0.06;
const VX = VOXEL, VXB = 0.05;
const qv = (x) => Math.max(1, Math.round(x / VX)) * VX;
function quantChar(C0) {
  const C = { ...C0 };
  for (const k of ['legT', 'legS', 'armU', 'armF', 'spine', 'chest']) C[k] = qv(C0[k]);
  return C;
}

const COLS = new Map();
function col(hex) {
  let c = COLS.get(hex);
  if (!c) { c = new THREE.Color(hex); COLS.set(hex, c); }
  return c;
}
function mixHex(a, b, t) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return '#' + ca.lerp(cb, t).getHexString();
}
function h3(i, j, k) { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// Face table: normal axis, sign, 4 corners (unit cube offsets) wound CCW from outside.
const FACES = (() => {
  const raw = [
    [0, 1, [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [0, -1, [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    [1, 1, [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [1, -1, [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [2, 1, [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [2, -1, [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  ];
  return raw.map(([a, s, c]) => {
    const n = [0, 0, 0]; n[a] = s;
    const p = c.map((v) => new V3(...v));
    const cr = new V3().subVectors(p[1], p[0]).cross(new V3().subVectors(p[2], p[0]));
    if (cr.dot(new V3(...n)) < 0) c = [c[0], c[3], c[2], c[1]];
    return { a, s, n, c };
  });
})();
const FACE_SHADE = { '0,1': 0.86, '0,-1': 0.8, '1,1': 1.0, '1,-1': 0.58, '2,1': 0.9, '2,-1': 0.94 };
const AO_F = [0.5, 0.68, 0.85, 1];

// A voxel set on a lattice: centre of voxel (i,j,k) = (ox + i*V, oy + j*V, oz + k*V).
class Vox {
  constructor(V, ox = 0, oy = 0, oz = 0) { this.V = V; this.ox = ox; this.oy = oy; this.oz = oz; this.m = new Map(); }
  key(i, j, k) { return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512); }
  set(i, j, k, c) { if (c) this.m.set(this.key(i, j, k), [i, j, k, c]); else this.m.delete(this.key(i, j, k)); }
  get(i, j, k) { const v = this.m.get(this.key(i, j, k)); return v ? v[3] : null; }
  has(i, j, k) { return this.m.has(this.key(i, j, k)); }
  I(x) { return Math.round((x - this.ox) / this.V); }
  J(y) { return Math.round((y - this.oy) / this.V); }
  K(z) { return Math.round((z - this.oz) / this.V); }
  cx(i) { return this.ox + i * this.V; }
  cy(j) { return this.oy + j * this.V; }
  cz(k) { return this.oz + k * this.V; }
  setAt(x, y, z, c) { this.set(this.I(x), this.J(y), this.K(z), c); }
  // Stack of elliptical layers between yTop and yBot. prof(t,y) -> {rx, rz, cx, cz}; paint(x,y,z,t,info) -> hex|null
  layers(yTop, yBot, prof, paint) {
    const V = this.V;
    const j0 = Math.ceil((Math.min(yTop, yBot) - this.oy) / V - 0.5 + 1e-6), j1 = Math.floor((Math.max(yTop, yBot) - this.oy) / V + 0.5 - 1e-6);
    for (let j = j0; j <= j1; j++) {
      const y = this.cy(j), t = (yTop - y) / ((yTop - yBot) || 1);
      const p = prof(clamp(t, 0, 1), y);
      const cx = p.cx || 0, cz = p.cz || 0;
      const i0 = this.I(cx - p.rx) - 1, i1 = this.I(cx + p.rx) + 1, k0 = this.K(cz - p.rz) - 1, k1 = this.K(cz + p.rz) + 1;
      let any = false;
      const cand = [];
      for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
        const x = this.cx(i), z = this.cz(k);
        const e = ((x - cx) / Math.max(p.rx, 1e-4)) ** 2 + ((z - cz) / Math.max(p.rz, 1e-4)) ** 2;
        if (e <= 1.06) { cand.push([i, k, x, z]); any = true; }
      }
      if (!any) for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
        const x = this.cx(i), z = this.cz(k);
        if (abs(x - cx) <= V * 0.5 + 1e-6 && abs(z - cz) <= V * 0.5 + 1e-6) cand.push([i, k, x, z]);
      }
      // edge info so painters can tell front/back/sides
      let xmin = 1e9, xmax = -1e9, zmin = 1e9, zmax = -1e9;
      for (const c of cand) { xmin = min(xmin, c[2]); xmax = max(xmax, c[2]); zmin = min(zmin, c[3]); zmax = max(zmax, c[3]); }
      for (const [i, k, x, z] of cand) this.set(i, j, k, paint(x, y, z, t, { xmin, xmax, zmin, zmax, i, j, k }));
    }
  }
  // thick line from a to b (metres). brush: half extents in voxels {x, y, z}; paint(s, i, j, k) -> hex
  line(a, b, br, paint) {
    const d = new V3().subVectors(b, a), L = d.length(), n = Math.max(1, Math.ceil(L / (this.V * 0.35)));
    for (let s = 0; s <= n; s++) {
      const t = s / n, x = a.x + d.x * t, y = a.y + d.y * t, z = a.z + d.z * t;
      const I = this.I(x), J = this.J(y), K = this.K(z);
      for (let di = -(br.x || 0); di <= (br.x || 0); di++) for (let dj = -(br.y || 0); dj <= (br.y || 0); dj++) for (let dk = -(br.z || 0); dk <= (br.z || 0); dk++) {
        this.set(I + di, J + dj, K + dk, typeof paint === 'function' ? paint(t, I + di, J + dj, K + dk) : paint);
      }
    }
  }
  box(i0, i1, j0, j1, k0, k1, paint) {
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) this.set(i, j, k, typeof paint === 'function' ? paint(i, j, k) : paint);
  }
  // Mesh: exposed faces only, baked face shade + voxel ambient occlusion + per-voxel jitter.
  mesh(offset) {
    const pos = [], nor = [], colr = [], idx = [];
    const V = this.V, h = V / 2;
    const ox = offset ? offset.x : 0, oy = offset ? offset.y : 0, oz = offset ? offset.z : 0;
    const tmp = new THREE.Color();
    for (const [i, j, k, c] of this.m.values()) {
      const base = col(c);
      const jit = 0.94 + h3(i, j, k) * 0.1;
      for (const F of FACES) {
        const ni = i + F.n[0], nj = j + F.n[1], nk = k + F.n[2];
        if (this.has(ni, nj, nk)) continue;
        const sh = FACE_SHADE[F.a + ',' + F.s] * jit;
        const vi = pos.length / 3;
        const ao = [];
        const u = (F.a + 1) % 3, w = (F.a + 2) % 3;
        for (const cc of F.c) {
          pos.push(this.cx(i) - h + cc[0] * V - ox, this.cy(j) - h + cc[1] * V - oy, this.cz(k) - h + cc[2] * V - oz);
          nor.push(F.n[0], F.n[1], F.n[2]);
          const du = cc[u] ? 1 : -1, dw = cc[w] ? 1 : -1;
          const o = [ni, nj, nk];
          const s1 = [...o]; s1[u] += du;
          const s2 = [...o]; s2[w] += dw;
          const s3 = [...o]; s3[u] += du; s3[w] += dw;
          const a1 = this.has(...s1) ? 1 : 0, a2 = this.has(...s2) ? 1 : 0, a3 = this.has(...s3) ? 1 : 0;
          const a = a1 && a2 ? 0 : 3 - (a1 + a2 + a3);
          ao.push(a);
          tmp.copy(base).multiplyScalar(sh * AO_F[a]);
          colr.push(tmp.r, tmp.g, tmp.b);
        }
        if (ao[0] + ao[2] >= ao[1] + ao[3]) idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        else idx.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }
}
const parityOff = (r, V) => (Math.round((2 * r) / V) % 2 === 0 ? V / 2 : 0);

// ------------------------------------------------------------------ voxel rider parts (bone-local)
function shirtPaint(C, x, y, z, info) {
  // Oily Party shirt voxels. Returns hex.
  const i = info.i, j = info.j, k = info.k;
  const side = abs(x) >= max(abs(info.xmin), abs(info.xmax)) - 1e-6;
  switch (C.top) {
    case 'hawaii': {
      // hibiscus "plus" flowers on a diagonal lattice, leaves in the dark tone
      const u = ((i * 2 + j * 3 + k * 5) % 9 + 9) % 9, v = ((i * 5 - j * 2 + k * 3) % 11 + 11) % 11;
      if (u === 0 && v % 3 === 0) return C.petalMid;
      if ((u === 1 || u === 8) && v % 3 === 0) return C.petal;
      if (v === 5 && (u === 4)) return C.leaf;
      return side ? mixHex(C.shirt, '#191535', 0.18) : C.shirt;
    }
    case 'tee': return side ? C.shirt2 : C.shirt;
    case 'stripe': return C.shirt;
    default: return C.shirt;
  }
}
function skinPaint(C, i, j, k) {
  const r = h3(i * 7 + 3, j * 3 + 1, k * 5 + 2);
  return r < 0.05 ? C.skinShine : r > 0.95 ? C.skinShade : C.skin;
}

function buildHead(C) {
  // 6 x 6 x 6 head (i: -X..+X, j: up, k: front(-Z)..back), lattice even so the head centres on the neck.
  const v = new Vox(VX, VX / 2, VX / 2, VX / 2);
  const S = (i, j, k, c) => v.set(i - 3, j, k - 3, c);
  const G = (i, j, k) => v.get(i - 3, j, k - 3);
  const skin = (i, j, k) => skinPaint(C, i, j, k);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) {
    const ei = i === 0 || i === 5, ek = k === 0 || k === 5;
    if (ei && ek) continue;                     // round the vertical edges
    if (j === 5 && (ei || ek)) continue;        // round the top
    if (j === 0 && (ei || k === 5)) continue;   // chin / jaw
    S(i, j, k, skin(i, j, k));
  }
  // neck stub
  const nw = C.hairStyle === 'buzz' ? [1, 4] : [2, 3];
  for (let i = nw[0]; i <= nw[1]; i++) for (let k = 2; k <= 4; k++) for (let j = -2; j < 0; j++) S(i, j, k, skin(i, j, k));
  // ears
  S(-1, 2, 3, C.skin); S(6, 2, 3, C.skin);
  // generic face: eyes, brows, nose, mouth
  const ink = '#191535';
  S(1, 3, 0, ink); S(4, 3, 0, ink);
  S(1, 4, 0, ink); S(4, 4, 0, ink);
  S(2, 2, -1, C.skinShade); S(3, 2, -1, C.skinShade);
  S(2, 1, 0, '#5a1f2e'); S(3, 1, 0, '#5a1f2e');
  const H = C.hair, H2 = C.hair2 || mixHex(C.hair, '#ffffff', 0.25);
  switch (C.hairStyle) {
    case 'cap': { // Mack: red snapback (brim forward), black hair, full beard
      for (let i = -1; i <= 6; i++) for (let k = -1; k <= 6; k++) {
        if (G(i, 4, k) || (i >= 0 && i <= 5 && k >= 0 && k <= 5 && !((i === 0 || i === 5) && (k === 0 || k === 5)))) S(i, 4, k, C.cap);
        if (G(i, 5, k)) S(i, 5, k, C.cap2);
      }
      for (let i = 0; i <= 5; i++) { S(i, 4, -1, C.cap); S(i, 4, -2, C.cap2); }
      S(2, 6, 2, C.cap2); S(3, 6, 2, C.cap2); S(2, 6, 3, C.cap); S(3, 6, 3, C.cap);
      S(2, 4, 5, '#100e19'); S(3, 4, 5, '#100e19');
      for (let i = 0; i <= 5; i++) for (let j = 1; j <= 3; j++) if (G(i, j, 5)) S(i, j, 5, H);
      for (const i of [0, 5]) for (let k = 3; k <= 4; k++) { if (G(i, 3, k)) S(i, 3, k, H); }
      // beard: jaw, chin and cheeks
      for (let i = 0; i <= 5; i++) for (let k = 0; k <= 4; k++) { if (G(i, 0, k)) S(i, 0, k, H); if (G(i, 1, k) && (k >= 1 || i === 0 || i === 5)) S(i, 1, k, H); }
      for (const i of [0, 5]) for (let k = 2; k <= 3; k++) S(i, 2, k, H);
      S(2, 1, 0, '#c84a5a'); S(3, 1, 0, '#c84a5a'); S(1, 0, -1, H); S(2, 0, -1, H); S(3, 0, -1, H); S(4, 0, -1, H);
      break;
    }
    case 'wave': { // Rio: big dark wavy hair
      for (let i = -1; i <= 6; i++) for (let k = 0; k <= 6; k++) for (let j = 2; j <= 6; j++) {
        const inside = G(i, j, k);
        const back = k >= 4, top = j >= 5, sides = (i <= 0 || i >= 5) && j >= 3;
        if ((inside && (back || top || sides)) || (j === 6 && i >= 0 && i <= 5 && k >= 1 && k <= 5) || (k === 6 && j >= 2 && j <= 5 && i >= 1 && i <= 4)
          || ((i === -1 || i === 6) && j >= 3 && j <= 5 && k >= 2 && k <= 5)) {
          S(i, j, k, (i + j + k) % 3 === 0 ? H2 : H);
        }
      }
      S(0, 4, 0, H); S(5, 4, 0, H); S(1, 5, 0, H2); S(2, 5, 0, H); S(3, 5, 0, H2); S(4, 5, 0, H);
      S(1, 7, 3, H); S(2, 7, 2, H2); S(3, 7, 4, H); S(4, 7, 3, H2); S(2, 6, 7, H); S(3, 5, 7, H);
      S(1, 4, 0, C.skin); S(4, 4, 0, C.skin); // no brows under the fringe
      S(1, 4, 0, '#191535'); S(4, 4, 0, '#191535');
      break;
    }
    case 'spiky': { // Hank: blond spikes + black shades
      for (let i = -1; i <= 6; i++) for (let k = 0; k <= 5; k++) for (let j = 4; j <= 5; j++) if (G(i, j, k) && !(j === 4 && k === 0)) S(i, j, k, j === 5 ? H2 : H);
      for (let i = 0; i <= 5; i++) for (let j = 2; j <= 3; j++) if (G(i, j, 5)) S(i, j, 5, H);
      for (let i = 0; i <= 5; i++) for (let k = 0; k <= 5; k++) if ((i + k) % 2 === 0 && !((i === 0 || i === 5) && (k === 0 || k === 5))) S(i, 6, k, (i * k) % 3 ? H : H2);
      S(1, 7, 1, H2); S(3, 7, 3, H); S(4, 7, 0, H2); S(2, 7, 4, H2); S(0, 7, 2, H); S(5, 7, 4, H); S(2, 6, 6, H); S(4, 5, 6, H);
      for (let i = 0; i <= 5; i++) S(i, 3, -1, '#100e19');
      S(1, 3, -1, '#2f6fd0'); S(4, 3, -1, '#2f6fd0');
      for (const i of [0, 5]) for (let k = 0; k <= 3; k++) S(i, 3, k, '#100e19');
      S(1, 4, 0, '#e58810'); S(4, 4, 0, '#e58810');
      break;
    }
    case 'band': { // Duke: dark hair, blue headband with knot and tails
      for (let i = 0; i <= 5; i++) for (let k = 0; k <= 5; k++) { if (G(i, 5, k)) S(i, 5, k, H); }
      for (let i = 0; i <= 5; i++) for (let j = 2; j <= 3; j++) if (G(i, j, 5)) S(i, j, 5, H);
      for (let i = -1; i <= 6; i++) for (let k = -1; k <= 6; k++) {
        const ring = (i >= 0 && i <= 5 && (k === -1 || k === 6) && !(i === 0 || i === 5)) || ((i === -1 || i === 6) && k >= 0 && k <= 5 && !(k === 0 || k === 5))
          || ((i === 0 || i === 5) && (k === 0 || k === 5));
        if (ring) S(i, 4, k, (i + k) % 4 === 0 ? C.band2 : C.band);
      }
      S(2, 4, 7, C.band2); S(3, 4, 7, C.band2); S(2, 3, 7, C.band); S(3, 2, 7, C.band); S(3, 2, 8, C.band); S(2, 3, 8, C.band2); S(2, 1, 8, C.band);
      break;
    }
    case 'old': { // Lou: bald dome, white fringe and tufts, bushy brows, big moustache
      S(2, 5, 2, C.skinShine); S(3, 5, 3, '#ffffff');
      for (let i = -1; i <= 6; i++) for (let k = 1; k <= 6; k++) for (let j = 2; j <= 4; j++) {
        if ((G(i, j, k) && (k >= 4 || i <= 0 || i >= 5)) && j <= 3 + (k >= 4 ? 1 : 0)) S(i, j, k, (i + j + k) % 3 === 0 ? '#ffffff' : H);
      }
      S(-1, 3, 3, H); S(-1, 4, 3, '#ffffff'); S(6, 3, 3, H); S(6, 4, 3, '#ffffff'); S(-1, 3, 4, H); S(6, 3, 4, H);
      for (const i of [0, 1, 4, 5]) S(i, 4, 0, H);
      S(1, 4, -1, '#ffffff'); S(4, 4, -1, '#ffffff');
      S(2, 2, -1, '#ff9a7a'); S(3, 2, -1, '#ff9a7a'); S(2, 2, -2, '#ff9a7a'); S(3, 2, -2, '#ff9a7a');
      for (let i = 0; i <= 5; i++) S(i, 1, -1, i % 2 ? H : '#ffffff');
      S(0, 0, -1, H); S(5, 0, -1, H); S(0, 0, 0, H); S(5, 0, 0, H);
      S(2, 1, 0, H); S(3, 1, 0, H);
      break;
    }
    case 'buzz': { // Boozer: buzz cut, angry brows, giant white grin
      for (let i = 0; i <= 5; i++) for (let k = 0; k <= 5; k++) { if (G(i, 5, k)) S(i, 5, k, H); }
      for (let i = 0; i <= 5; i++) for (let j = 3; j <= 4; j++) if (G(i, j, 5)) S(i, j, 5, H);
      for (const i of [0, 5]) for (let k = 2; k <= 4; k++) S(i, 4, k, H);
      S(1, 3, 0, '#ffffff'); S(4, 3, 0, '#ffffff'); S(1, 3, -1, '#191535'); S(4, 3, -1, '#191535');
      S(1, 4, 0, H); S(2, 4, 0, H); S(3, 4, 0, H); S(4, 4, 0, H);
      for (let i = 0; i <= 5; i++) S(i, 1, 0, i === 0 || i === 5 ? '#6f169d' : '#ffffff');
      S(1, 0, 0, '#6f169d'); S(4, 0, 0, '#6f169d'); S(2, 0, 0, '#a93add'); S(3, 0, 0, '#a93add');
      S(-1, 1, 1, C.skin); S(6, 1, 1, C.skin); S(-1, 0, 2, C.skin); S(6, 0, 2, C.skin); // wide jaw
      break;
    }
    default: break;
  }
  return v.mesh();
}

function limbVox(r0, len, profile, paint, top = VX) {
  // limb along -Y from `top` down to -len. profile(t) -> {rx, rz, cz}
  let rmax = 0;
  for (let t = 0; t <= 1; t += 0.1) { const p = profile(t); rmax = max(rmax, p.rx); }
  const o = parityOff(rmax, VX);
  const v = new Vox(VX, o, -VX / 2, parityOff(rmax, VX));
  v.layers(top, -len, profile, paint);
  return v;
}

function buildBodyParts(C) {
  const parts = {};
  const sk = (x, y, z, t, f) => skinPaint(C, f.i, f.j, f.k);
  const muscle = C.hairStyle === 'buzz';
  const hasSleeve = C.top === 'hawaii' || C.top === 'tee' || C.top === 'stripe';
  // ---- head (includes neck stub)
  parts.head = [buildHead(C)];
  // ---- pelvis: shorts / briefs
  {
    const v = new Vox(VX, VX / 2, -VX / 2, VX / 2);
    v.layers(0.1, -0.17, (t) => ({ rx: C.waistW * (t < 0.75 ? 1.06 : lerp(1.06, 0.6, (t - 0.75) / 0.25)), rz: C.waistD * (muscle ? 1.05 : 1), cz: muscle ? 0.02 : 0.005 }),
      (x, y, z, t, f) => (t < 0.18 ? C.shorts2 : muscle && z > 0.06 && abs(x) < 0.04 ? C.shorts2 : C.shorts));
    parts.pelvis = [v.mesh()];
  }
  // ---- spine (belly)
  {
    const v = new Vox(VX, VX / 2, -VX / 2, VX / 2);
    const bl = C.belly;
    v.layers(C.spine + 0.02, -0.04, (t) => ({ rx: lerp(C.chestW * 0.95, C.waistW, t) * (1 + bl * (1 - abs(t - 0.5)) * 0.9), rz: lerp(C.chestD, C.waistD, t) + bl * 0.9, cz: -bl * 0.55 }),
      (x, y, z, t, f) => {
        if (C.top === 'none') {
          if (C.backInk && z > 0.03 && abs(x) < VX && t < 0.7) return '#ffd36a';    // tattoo tail down the spine
          return z < f.zmin + 1e-6 && abs(x) < 0.04 ? C.skinShade : sk(x, y, z, t, f);
        }
        if (C.top === 'vest') return t < 0.15 ? C.strap : (f.zmin === z && abs(x) < 0.04 ? C.shirt2 : C.shirt);
        if (C.top === 'stripe') return t > 0.2 && t < 0.42 ? C.stripe : C.shirt;
        return shirtPaint(C, x, y, z, f);
      });
    parts.spine = [v.mesh()];
  }
  // ---- chest: shoulders, shirt, vest, muscles
  {
    const v = new Vox(VX, VX / 2, -VX / 2, VX / 2);
    const cw = C.chestW * (muscle ? 1.08 : 1) + (C.top === 'vest' ? 0.02 : 0);
    const cd = C.chestD + (C.top === 'vest' ? 0.03 : 0);
    v.layers(C.chest + 0.03, -0.02, (t) => ({ rx: t < 0.22 ? cw * lerp(0.78, 1, t / 0.22) : cw, rz: t < 0.22 ? cd * 0.8 : cd, cz: C.hunch * 0.04 * (1 - t) }),
      (x, y, z, t, f) => {
        if (C.top === 'none') {
          if (C.backInk && z > 0.03 && t > 0.08) {
            // big gold wings tattoo with a pink heart down the back: a light shape that reads from the chase cam
            const ix = Math.floor(abs(x) / VX), band = (t - 0.08) / 0.92;
            if (ix === 0 && band > 0.15 && band < 0.75) return band < 0.3 ? '#ff7ab8' : '#ff3289';
            if (ix >= 1 && band < 0.85 && ix <= Math.round(5 - band * 5)) return f.j % 2 ? '#ffd36a' : (ix % 2 ? '#fff069' : '#e0a640');
          }
          if (z > 0 && abs(x) < 0.035 && t > 0.15) return C.skinShade;   // spine groove
          if (z < f.zmin + 1e-6 && t > 0.3 && t < 0.6) return C.skinShade; // pec line
          return sk(x, y, z, t, f);
        }
        if (C.top === 'vest') {
          if (t < 0.12) return sk(x, y, z, t, f);                        // bare shoulders above the vest
          if (abs(t - 0.45) < 0.08) return z < f.zmin + 1e-6 && abs(x) < 0.04 ? '#8b8ca6' : C.strap;
          if (z > 0 && x < -0.03 && x > -0.13 && t > 0.6 && t < 0.85) return C.patch;
          if (z < f.zmin + 1e-6 && abs(x) < 0.04) return C.shirt2;
          return C.shirt;
        }
        if (C.top === 'stripe') return C.shirt;
        if (C.top === 'hawaii' && t < 0.12 && abs(x) < 0.06 && z < 0) return C.skin;    // open collar
        return shirtPaint(C, x, y, z, f);
      });
    if (muscle) { // traps hump and pec shelf
      for (let i = -2; i <= 1; i++) for (let k = -1; k <= 1; k++) v.set(i, v.J(C.chest + 0.06), k, skinPaint(C, i, 9, k));
      for (let i = -3; i <= 2; i++) v.set(i, v.J(C.chest * 0.62), v.K(-C.chestD - 0.06), skinPaint(C, i, 3, 1));
    }
    if (C.whistle) {
      const zf = v.K(-cd - 0.03);
      v.set(-1, v.J(C.chest * 0.85), zf, '#ffec7c'); v.set(0, v.J(C.chest * 0.85), zf, '#ffec7c');
      v.set(-1, v.J(C.chest * 0.85 - VX), zf, '#ffec7c'); v.set(0, v.J(C.chest * 0.85 - 2 * VX), zf, '#d8dcea'); v.set(0, v.J(C.chest * 0.85 - 2 * VX), zf - 1, '#d8dcea');
    }
    parts.chest = [v.mesh()];
  }
  // ---- arms
  for (const L of ['L', 'R']) {
    const ar = C.armR, fr = C.foreR, bic = C.bicep;
    const up = limbVox(ar, C.armU, (t) => {
      if (hasSleeve && t < 0.5) return { rx: ar * 1.45, rz: ar * 1.45 };
      if (muscle && t < 0.3) return { rx: ar * 1.3, rz: ar * 1.3 };
      return { rx: ar * (1 + bic * 0.4 * sin(PI * t)), rz: ar * (1 + bic * 0.6 * sin(PI * t)), cz: -ar * bic * 0.3 };
    }, (x, y, z, t, f) => {
      if (hasSleeve && t < 0.5) return C.top === 'stripe' ? (t > 0.35 ? C.stripe : C.shirt) : C.top === 'tee' ? C.shirt : shirtPaint(C, x, y, z, f);
      return skinPaint(C, f.i, f.j, f.k);
    }, VX * 1.0);
    parts['armU' + L] = [up.mesh()];
    const fo = limbVox(fr, C.armF, (t) => ({ rx: fr * lerp(1.15, 0.85, t), rz: fr * lerp(1.15, 0.85, t) }), (x, y, z, t, f) => skinPaint(C, f.i, f.j, f.k), VX * 0.5);
    parts['armF' + L] = [fo.mesh()];
    const hs = C.handS;
    const hd = limbVox(0.045 * hs, 0.1 * hs, () => ({ rx: 0.045 * hs, rz: 0.045 * hs }), (x, y, z, t, f) => (t > 0.7 && z < 0 ? C.skinShade : C.skin), 0.0);
    parts['hand' + L] = [hd.mesh()];
  }
  // ---- legs
  for (const L of ['L', 'R']) {
    const tr = C.thighR, sr = C.shinR;
    const th = limbVox(tr, C.legT, (t) => {
      if (!muscle && t < 0.62) return { rx: tr * 1.5, rz: tr * 1.5 };
      return { rx: tr * (muscle ? 1.15 : 1), rz: tr * (muscle ? 1.2 : 1), cz: muscle ? -0.01 : 0 };
    }, (x, y, z, t, f) => (!muscle && t < 0.62 ? (t > 0.48 ? C.shorts2 : C.shorts) : skinPaint(C, f.i, f.j, f.k)), VX);
    parts['thigh' + L] = [th.mesh()];
    const sh = limbVox(sr, C.legS, (t) => ({ rx: sr * (t < 0.5 ? 1.12 : 0.9), rz: sr * (t < 0.5 ? 1.25 : 0.95), cz: t < 0.5 ? sr * 0.2 : 0 }), (x, y, z, t, f) => {
      if (C.socks && t > 0.5) return t < 0.58 ? '#ab4df2' : C.socks;
      return skinPaint(C, f.i, f.j, f.k);
    }, VX * 0.5);
    parts['shin' + L] = [sh.mesh()];
    // foot: ankle at origin, sole 12 cm below, toes toward -Z
    const fv = new Vox(VX, VX / 2, -VX / 2, VX / 2);
    if (C.shoe === 'flip') {
      fv.box(-1, 0, 0, 0, -2, 0, (i, j, k) => skinPaint(C, i, j, k));
      fv.box(-1, 0, -1, -1, -3, 0, C.shoeCol);
      fv.set(-1, 0, -3, C.skin); fv.set(0, 0, -3, C.skin);
    } else {
      fv.box(-1, 0, 0, 0, -2, 0, (i, j, k) => (k === -2 && i === 0 ? '#fffdeb' : C.shoeCol));
      fv.box(-1, 0, -1, -1, -3, 0, (i, j, k) => (k === -3 ? C.shoeCol : '#fffdeb'));
      fv.set(-1, -1, -3, '#fffdeb'); fv.set(0, -1, -3, '#fffdeb');
      fv.set(-1, 0, -3, C.shoeCol); fv.set(0, 0, -3, C.shoeCol);
    }
    parts['foot' + L] = [fv.mesh()];
  }
  // ---- props
  for (const L of ['L', 'R']) {
    const sv = new Vox(VX * 0.75, 0, 0, 0);
    sv.line(new V3(0, 0.1, 0), new V3(0, -0.62, 0), {}, (t) => (t > 0.65 ? '#c07a3a' : '#6e3a1c'));
    sv.set(1, sv.J(-0.5), 0, '#6e3a1c'); sv.set(0, sv.J(-0.5), 1, '#6e3a1c');
    parts['stick' + L] = [sv.mesh()];
  }
  {
    const bv = new Vox(0.04, 0.02, 0, 0.02);
    bv.box(-1, 0, -2, 1, -1, 0, (i, j, k) => (j === 0 ? '#ffffff' : '#ffdc24'));
    bv.set(-1, 2, -1, '#e90064'); bv.set(0, 2, 0, '#e90064'); bv.set(-1, 2, 0, '#ffdc24'); bv.set(0, 2, -1, '#ffdc24');
    bv.set(0, 3, 0, '#e90064');
    parts.bottle = [bv.mesh()];
    parts.bottleL = [bv.mesh()];
  }
  {
    // Oil Can: red can with a yellow band, gripped by its top handle, brass spout sticking out
    const cv = new Vox(0.04, 0.02, 0, 0.02);
    cv.box(-2, 1, -5, -1, -2, 1, (i, j, k) => (j === -3 ? '#ffdc24' : j === -1 ? '#84213c' : (i + k) % 3 === 0 ? '#ff3a31' : '#d31e2f'));
    cv.box(-1, 0, 0, 0, -1, 0, '#24202e');              // handle the fist holds
    for (let s = 0; s < 4; s++) cv.set(-1, -1 + (s >> 1), -3 - s, '#e0a640'); // spout forward and up
    cv.set(0, -2, -2, '#ffffff'); cv.set(-1, -4, -2, '#ffffff');
    parts.canL = [cv.mesh()];
    parts.canR = [cv.mesh()];
  }
  return parts;
}

// ------------------------------------------------------------------ voxel bike (built in bike space, then moved into bone-local)
function buildBikeParts(C, W) {
  const parts = {};
  const F = C.frame, F2 = C.frame2, FD = C.frameDark;
  const DARK = '#24202e', TYRE = '#2a2433', METAL = '#b8bccb', GOLD = '#e0a640';
  const A = BK.axis, v = (x, y, z) => new V3(x, y, z);
  const local = (vox, bone) => vox.mesh(W[bone]);
  // frame
  {
    const f = new Vox(VXB, 0, 0, 0);
    const shade = (t, i, j) => ((j % 4 === 0) ? FD : F);
    f.line(BK.H0.clone().addScaledVector(A, -0.03), BK.H1.clone().addScaledVector(A, 0.03), { y: 0, z: 1 }, F);
    f.line(v(0, 0.93, -0.25), v(0, 0.8, 0.25), { y: 0 }, F);
    f.line(v(0, 0.84, -0.32), BK.BB, { y: 1 }, (t, i, j, k) => (k % 3 === 0 && t > 0.2 && t < 0.8 ? F2 : F));
    f.line(BK.BB, v(0, 0.92, 0.3), {}, F);
    for (const s of [-1, 1]) {
      f.line(v(s * 0.05, 0.37, 0.16), v(s * 0.05, 0.36, 0.6), {}, FD);
      f.line(v(s * 0.05, 0.36, 0.6), v(s * 0.05, 0.72, 0.28), {}, F);
    }
    f.line(v(-0.05, 0.36, 0.6), v(0.05, 0.36, 0.6), {}, DARK);
    f.line(v(0, 0.69, 0.22), v(0, 0.5, -0.02), { x: 1 }, (t) => (Math.floor(t * 8) % 2 ? F2 : DARK)); // coil shock
    f.line(v(-0.05, BK.BB.y, BK.BB.z), v(0.05, BK.BB.y, BK.BB.z), {}, DARK);
    f.line(v(0, 0.88, 0.29), v(0, 0.96, 0.315), {}, DARK);
    for (let k = -2; k <= 3; k++) for (const i of [-1, 0, 1]) if (!(abs(i) === 1 && (k === -2 || k === 3))) f.set(i, f.J(0.985), f.K(0.33) + k, '#1c1828');
    // chainring (right side) + chain line
    for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const r = Math.hypot(j, k); if (r > 1.2 && r < 2.6) f.set(2, f.J(BK.BB.y) + j, f.K(BK.BB.z) + k, METAL); }
    f.line(v(0.1, BK.BB.y + 0.09, BK.BB.z), v(0.1, BK.rA.y + 0.04, BK.rA.z), {}, '#5a5668');
    f.line(v(0.1, BK.BB.y - 0.09, BK.BB.z), v(0.1, BK.rA.y - 0.04, BK.rA.z), {}, '#5a5668');
    parts.bike = [local(f, 'bike')];
  }
  // steering: fork, crowns, stem, bars, grips, plate
  {
    const s = new Vox(VXB, 0, 0, 0);
    const leg = (t, x) => BK.fA.clone().addScaledVector(A, t).add(v(x, 0, 0));
    for (const x of [-0.1, 0.1]) {
      s.line(leg(0, x), leg(0.32, x), { z: 0 }, C.frameMetal ? DARK : '#191535');
      s.line(leg(0.3, x), leg(0.74, x), {}, GOLD);
    }
    for (const t of [0.52, 0.72]) s.line(leg(t, -0.1), leg(t, 0.1), { y: 0 }, '#191535');
    s.line(leg(0.73, 0), v(0, 1.045, -0.236), {}, DARK);
    s.line(v(-0.4, 1.07, -0.215), v(0.4, 1.07, -0.215), {}, (t) => (t < 0.18 || t > 0.82 ? C.grip : '#2a2433'));
    for (const x of [-0.25, 0.25]) s.line(v(x, 1.075, -0.235), v(x * 1.3, 1.05, -0.32), {}, DARK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) s.set(i, s.J(0.97) + j, s.K(-0.31), abs(i) + abs(j) === 0 ? F : '#fffdeb');
    parts.steer = [local(s, 'steer')];
  }
  // wheels (lattice centred on the axle)
  for (const bone of ['wheelF', 'wheelR']) {
    const w = new Vox(VXB, 0, 0, 0);
    const R = BK.R, n = Math.ceil(R / VXB) + 1;
    for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
      const r = Math.hypot(j, k) * VXB;
      const a = Math.atan2(j, k);
      if (r <= R && r > R - 0.075) w.set(0, j, k, TYRE);
      else if (r <= R - 0.075 && r > R - 0.115) w.set(0, j, k, C.frameMetal ? '#ffb000' : '#1c1828');
      else if (r <= R - 0.115 && (j === 0 || k === 0 || abs(j) === abs(k))) w.set(0, j, k, METAL);
      if (r < 0.07) { w.set(-1, j, k, '#d8dcea'); }
    }
    w.set(1, 0, 0, DARK); w.set(-1, 0, 0, DARK); w.set(-2, 0, 0, DARK); w.set(2, 0, 0, DARK);
    parts[bone] = [w.mesh()];
  }
  // cranks and pedals
  {
    const c = new Vox(VXB, 0, 0, 0);
    c.line(v(-0.1, 0, 0), v(0.1, 0, 0), {}, DARK);
    c.line(v(0.1, 0, 0), v(0.15, BK.crank, 0), {}, '#2a2433');
    c.line(v(-0.1, 0, 0), v(-0.15, -BK.crank, 0), {}, '#2a2433');
    parts.crank = [c.mesh()];
    for (const [bone, sx] of [['pedalL', -1], ['pedalR', 1]]) {
      const p = new Vox(VXB, VXB / 2, 0, VXB / 2);
      p.box(-1, 0, 0, 0, -1, 0, (i, j, k) => ((i + k) % 2 ? F2 : DARK));
      void sx;
      parts[bone] = [p.mesh()];
    }
  }
  return parts;
}

// ------------------------------------------------------------------ shared resources per character
let BODY_MAT = null;
function bodyMaterial() {
  if (!BODY_MAT) BODY_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
  return BODY_MAT;
}
const SHARED = new Map();
function charColours(C0) {
  const C = { ...C0 };
  C.skinShine = mixHex(C.skin, '#fff4d8', C.hairStyle === 'buzz' ? 0.16 : 0.22);
  C.skinShade = mixHex(C.skin, '#130c20', 0.28);
  return C;
}
function getShared(name) {
  let s = SHARED.get(name);
  if (s) { s.refs++; return s; }
  const C = charColours(quantChar(CHARS[name]));
  const W = bindPositions(C);
  const geos = { ...buildBodyParts(C), ...buildBikeParts(C, W) };
  let tris = 0;
  for (const list of Object.values(geos)) for (const g of list) tris += g.index.count / 3;
  s = { geos, C, refs: 1, tris };
  SHARED.set(name, s);
  return s;
}
function releaseShared(name) {
  const s = SHARED.get(name);
  if (!s) return;
  if (--s.refs <= 0) { for (const list of Object.values(s.geos)) for (const g of list) g.dispose(); SHARED.delete(name); }
}
// ------------------------------------------------------------------ pose struct
const KEYS = ['hx', 'hy', 'hz', 'prx', 'pry', 'prz', 'sx', 'sy', 'sz', 'cx', 'cy', 'cz', 'nx', 'ny', 'nz',
  'lhx', 'lhy', 'lhz', 'lhw', 'rhx', 'rhy', 'rhz', 'rhw', 'lfx', 'lfy', 'lfz', 'lfw', 'rfx', 'rfy', 'rfz', 'rfw',
  'lkx', 'lky', 'lkz', 'rkx', 'rky', 'rkz', 'lex', 'ley', 'lez', 'rex', 'rey', 'rez', 'lfp', 'rfp',
  'whip', 'flip', 'broll', 'byaw', 'box', 'boy', 'boz', 'rox', 'roy', 'roz', 'rrx', 'rry', 'rrz', 'stickL', 'stickR', 'bottle', 'bar', 'sup',
  'bottleL', 'canL', 'canR', 'stk', 'spin'];
const PROPS = ['stickL', 'stickR', 'bottle', 'bottleL', 'canL', 'canR'];
const ANGLES = new Set(['whip', 'flip', 'spin']);
const newPose = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
function copyPose(d, s) { for (const k of KEYS) d[k] = s[k]; return d; }
function wrapA(a) { a %= TAU; if (a > PI) a -= TAU; if (a < -PI) a += TAU; return a; }
function lerpPose(a, b, w) {
  if (w <= 0) return a;
  for (const k of KEYS) {
    if (ANGLES.has(k)) a[k] = w >= 1 ? b[k] : wrapA(a[k]) + (wrapA(b[k]) - wrapA(a[k])) * w;
    else a[k] += (b[k] - a[k]) * w;
  }
  return a;
}
function setHand(P, side, x, y, z, w) { if (side > 0) { P.rhx = x; P.rhy = y; P.rhz = z; P.rhw = w; } else { P.lhx = x; P.lhy = y; P.lhz = z; P.lhw = w; } }
function setFoot(P, side, x, y, z, w) { if (side > 0) { P.rfx = x; P.rfy = y; P.rfz = z; P.rfw = w; } else { P.lfx = x; P.lfy = y; P.lfz = z; P.lfw = w; } }
function setKnee(P, side, x, y, z) { if (side > 0) { P.rkx = x; P.rky = y; P.rkz = z; } else { P.lkx = x; P.lky = y; P.lkz = z; } }
function setElbow(P, side, x, y, z) { if (side > 0) { P.rex = x; P.rey = y; P.rez = z; } else { P.lex = x; P.ley = y; P.lez = z; } }

// base riding pose from smoothed state
function basePose(P, C, S) {
  const c = clamp(S.speed / 18, 0, 1), tk = S.tuck, air = S.air, L = C.legT + C.legS, h = C.hunch;
  const bob = sin(S.time * 17) * 0.006 * c * (1 - air) + sin(S.pedal * 2) * 0.012 * (1 - c) * clamp(S.speed / 3, 0, 1);
  P.hx = -S.lean * 0.06;
  P.hy = 0.46 + L * (lerp(0.8, 0.7, c) - 0.12 * tk + 0.05 * air) + bob;
  P.hz = lerp(0.2, 0.3, c) + 0.06 * tk - 0.03 * air;
  P.prx = -(lerp(0.65, 0.95, c) + 0.3 * tk - 0.15 * air);
  P.pry = 0; P.prz = -S.lean * 0.25;
  P.sx = -0.1 - 0.12 * tk - h * 0.28; P.sy = -S.steer * 0.08; P.sz = 0;
  P.cx = -0.05 - h * 0.3 + 0.05 * air; P.cy = -S.steer * 0.1; P.cz = 0;
  P.nx = -(P.prx + P.sx + P.cx) - 0.12 + 0.1 * tk; P.ny = S.lean * 0.6 - S.steer * 0.2; P.nz = S.lean * 0.5;
  P.lhx = BK.gripL.x; P.lhy = BK.gripL.y; P.lhz = BK.gripL.z; P.lhw = 1;
  P.rhx = BK.gripR.x; P.rhy = BK.gripR.y; P.rhz = BK.gripR.z; P.rhw = 1;
  P.lfx = -0.2; P.lfy = 0.48; P.lfz = 0.12; P.lfw = 1;
  P.rfx = 0.2; P.rfy = 0.48; P.rfz = 0.12; P.rfw = 1;
  const ko = 0.35 + 0.15 * air;
  P.lkx = -ko - max(0, S.lean) * 1.2; P.lky = 0.1; P.lkz = -1;
  P.rkx = ko + max(0, -S.lean) * 1.2; P.rky = 0.1; P.rkz = -1;
  const eo = lerp(1.0, 0.45, tk);
  P.lex = -eo; P.ley = lerp(0.15, -0.35, tk); P.lez = 0.5;
  P.rex = eo; P.rey = P.ley; P.rez = 0.5;
  P.lfp = P.rfp = 0.12 - 0.1 * air;
  P.whip = 0; P.flip = 0; P.spin = 0; P.broll = 0; P.byaw = 0; P.box = P.boy = P.boz = 0;
  P.rox = P.roy = P.roz = 0; P.rrx = P.rry = P.rrz = 0;
  P.stickL = P.stickR = P.bottle = P.bottleL = P.canL = P.canR = P.stk = 0;
  P.bar = -S.steer * lerp(0.5, 0.13, clamp(S.speed / 20, 0, 1)) - S.leanRate * 0.08;
  P.sup = 0;
  // loose airborne wobble
  if (air > 0) { P.cz += sin(S.time * 3.1) * 0.05 * air; P.ny += sin(S.time * 2.3) * 0.15 * air; }
  return P;
}

// actions: kick, punch, throw, stick, hit, crash
function actionPose(P, C, type, t, dir, time) {
  const s = dir >= 0 ? 1 : -1;
  const L = C.legT + C.legS;
  switch (type) {
    case 'kick': {
      const off = sstep(0, 0.12, t) * (1 - sstep(0.78, 1, t));
      const ext = sstep(0.18, 0.4, t) * (1 - sstep(0.6, 0.95, t));
      const fx = s * lerp(0.36, 0.2 + L * 0.82, ext), fy = lerp(0.95, 0.78, ext), fz = lerp(0.12, 0.02, ext);
      setFoot(P, s, fx, fy, fz, 1 - off);
      setKnee(P, s, s * 0.2, 1, -0.5);
      P.prz += s * 0.4 * ext; P.hx -= s * 0.06 * ext; P.hy += 0.04 * off;
      P.ny -= s * 0.6 * off; P.cy -= s * 0.15 * ext;
      P[s > 0 ? 'rfp' : 'lfp'] = lerp(0.1, -0.6, ext);
      break;
    }
    case 'punch': {
      const off = sstep(0, 0.12, t) * (1 - sstep(0.75, 1, t));
      const wind = sstep(0, 0.2, t) * (1 - sstep(0.2, 0.42, t));
      const ext = sstep(0.22, 0.42, t) * (1 - sstep(0.62, 0.95, t));
      const reach = C.armU + C.armF;
      let x = s * (0.3 + reach * 1.1 * ext), y = 1.35 + 0.08 * ext + 0.1 * wind, z = 0.12 * wind - 0.15 * ext;
      setHand(P, s, x, y + (C.chest - 0.3), z, 1 - off);
      setElbow(P, s, s * 0.2, -0.8, 0.6);
      P.cy += s * (0.3 * wind - 0.45 * ext); P.prz += s * 0.25 * ext; P.ny -= s * 0.65 * off;
      break;
    }
    case 'throw': {
      const off = sstep(0, 0.1, t) * (1 - sstep(0.75, 1, t));
      const wind = sstep(0, 0.35, t) * (1 - sstep(0.38, 0.55, t));
      const ext = sstep(0.38, 0.55, t) * (1 - sstep(0.7, 1, t));
      const yb = 1.6 + (C.chest - 0.3);
      setHand(P, 1, 0.28 - 0.05 * ext, yb + 0.35 * wind + 0.05 * ext, 0.1 + 0.4 * wind - 0.7 * ext, 1 - off);
      setElbow(P, 1, 0.7, 0.5, 0.4);
      P.cx += 0.35 * wind - 0.3 * ext; P.cy += 0.3 * wind - 0.2 * ext; P.nx += 0.15 * wind;
      P.bottle = t < 0.5 ? 1 : 0;
      break;
    }
    case 'stick': {
      const off = sstep(0, 0.1, t) * (1 - sstep(0.8, 1, t));
      const wind = sstep(0, 0.3, t) * (1 - sstep(0.3, 0.5, t));
      const ext = sstep(0.3, 0.52, t) * (1 - sstep(0.7, 1, t));
      const yb = 1.3 + (C.chest - 0.3);
      setHand(P, s, s * (0.35 + 0.15 * wind + 0.5 * ext), yb + 0.35 * wind - 0.1 * ext, 0.05 + 0.3 * wind - 0.35 * ext, 1 - off);
      setElbow(P, s, s * 0.6, 0.4, 0.6);
      P.cy += s * (0.35 * wind - 0.5 * ext); P.prz += s * 0.2 * ext; P.ny -= s * 0.6 * off;
      P[s > 0 ? 'stickR' : 'stickL'] = t < 0.97 ? 1 : 0;
      break;
    }
    case 'hit': {
      const e = sstep(0, 0.12, t) * (1 - sstep(0.3, 1, t));
      P.prz -= s * 0.5 * e; P.cx += 0.45 * e; P.cz -= s * 0.2 * e; P.nz -= s * 0.6 * e; P.nx += 0.35 * e; P.ny += s * 0.3 * e;
      P.hx += s * 0.08 * e; P.hy += 0.04 * e; P.hz += 0.06 * e;
      setHand(P, -s, -s * 0.55, 1.65, 0.25, 1 - 0.8 * e);
      P.bar += s * 0.25 * e;
      break;
    }
    case 'crash': {
      const fly = sstep(0, 0.45, t), land = sstep(0.4, 0.75, t);
      const rot = sstep(0.02, 0.7, t);
      const pivotY = 0.9;
      const ang = -(TAU * 0.75) * rot; // forward somersault, ends face down
      P.rrx = ang; P.rrz = s * 0.35 * fly; P.rry = s * 0.4 * land;
      // keep pivot (0, pivotY, 0) on its arc: offset compensates rotation about the rider origin
      P.rox = s * 0.9 * fly;
      P.roy = 0.55 * sin(PI * clamp(t / 0.45, 0, 1)) - (pivotY - 0.12) * land;
      P.roz = -1.7 * fly - 0.3 * land;
      const fl = 1 - land * 0.7;
      setHand(P, -1, -0.65, 1.5 + sin(time * 13) * 0.2 * fl, -0.3 + cos(time * 11) * 0.2 * fl, 0);
      setHand(P, 1, 0.7, 1.45 + sin(time * 12 + 1) * 0.2 * fl, -0.2 + cos(time * 10) * 0.2 * fl, 0);
      setFoot(P, -1, -0.3, 0.6 + sin(time * 9) * 0.15 * fl, 0.45, 0);
      setFoot(P, 1, 0.3, 0.55 + cos(time * 8) * 0.15 * fl, 0.5, 0);
      P.prx = -0.3; P.sx = 0.1; P.cx = 0.1; P.nx = 0.2; P.prz = 0;
      setElbow(P, -1, -1, 0.3, 0); setElbow(P, 1, 1, 0.3, 0);
      const fall = sstep(0.05, 0.4, t);
      P.broll = -s * 1.42 * fall; P.byaw = s * 0.5 * fall; P.boy = 0.05 * fall; P.boz = 0.6 * fall; P.box = -s * 0.2 * fall;
      P.bar = s * 0.7 * fall; P.sup = 1;
      break;
    }
    default: break;
  }
  return P;
}

// tricks
function trickPose(P, C, name, t) {
  const e = sstep(0, 0.2, t) * (1 - sstep(0.8, 1, t));
  const L = C.legT + C.legS;
  switch (name) {
    case 'Superman': {
      const k = e;
      P.hx = 0; P.hy = lerp(P.hy, 1.38 + C.chest * 0.2, k); P.hz = lerp(P.hz, 0.62 + L * 0.12, k);
      P.prx = lerp(P.prx, -1.38, k); P.sx = lerp(P.sx, 0.05, k); P.cx = lerp(P.cx, 0.05, k);
      P.nx = lerp(P.nx, 1.0, k); P.ny *= 1 - k; P.nz *= 1 - k;
      const fz = P.hz + L * 0.97, fy = P.hy + 0.06;
      setFoot(P, -1, -0.12, fy, fz, 1 - k); setFoot(P, 1, 0.12, fy + 0.04, fz - 0.03, 1 - k);
      setKnee(P, -1, -0.1, -1, 0); setKnee(P, 1, 0.1, -1, 0);
      P.lfp = P.rfp = lerp(0.1, 2.6, k);
      setElbow(P, -1, -0.6, 0.6, 0.1); setElbow(P, 1, 0.6, 0.6, 0.1);
      break;
    }
    case 'Can-Can': {
      setFoot(P, -1, lerp(-0.2, 0.62 + L * 0.15, e), lerp(0.48, 1.0, e), lerp(0.12, -0.02, e), 1 - sstep(0, 0.15, t) * (1 - sstep(0.85, 1, t)));
      setKnee(P, -1, 0.6, 0.8, -0.4);
      P.pry -= 0.35 * e; P.prz += 0.2 * e; P.hy += 0.05 * e; P.hx += 0.05 * e; P.ny -= 0.3 * e;
      P.lfp = lerp(0.1, -0.5, e);
      break;
    }
    case 'No-Hander': {
      const off = sstep(0, 0.15, t) * (1 - sstep(0.85, 1, t));
      setHand(P, -1, -0.8, 1.9 + (C.chest - 0.3), 0.15, 1 - off);
      setHand(P, 1, 0.8, 1.9 + (C.chest - 0.3), 0.15, 1 - off);
      setElbow(P, -1, -0.3, -1, 0.3); setElbow(P, 1, 0.3, -1, 0.3);
      P.hy += 0.12 * e; P.hz -= 0.05 * e; P.prx = lerp(P.prx, -0.25, e); P.cx += 0.15 * e; P.nx = lerp(P.nx, 0.1, e);
      P.lkx = lerp(P.lkx, 0.2, e); P.rkx = lerp(P.rkx, -0.2, e);
      break;
    }
    case 'Tail Whip': {
      P.whip = TAU * sstep(0.08, 0.86, t);
      const off = sstep(0, 0.1, t) * (1 - sstep(0.88, 1, t));
      setFoot(P, -1, -0.32, 0.9, 0.22, 1 - off); setFoot(P, 1, 0.32, 0.9, 0.22, 1 - off);
      setKnee(P, -1, -0.6, 0.4, -0.6); setKnee(P, 1, 0.6, 0.4, -0.6);
      P.hy += 0.05 * e; P.prx = lerp(P.prx, -0.55, e); P.nx = lerp(P.nx, 0.35, e);
      P.lfp = P.rfp = lerp(0.1, -0.4, e);
      break;
    }
    case 'Bar Spin': {
      // let go, the bars spin a full turn, catch them again
      const off = sstep(0, 0.12, t) * (1 - sstep(0.82, 1, t));
      P.bar = TAU * sstep(0.12, 0.8, t);
      setHand(P, -1, -0.45, 1.55 + (C.chest - 0.3), 0.35, 1 - off);
      setHand(P, 1, 0.45, 1.55 + (C.chest - 0.3), 0.35, 1 - off);
      setElbow(P, -1, -0.5, -0.2, 0.3); setElbow(P, 1, 0.5, -0.2, 0.3);
      P.hy += 0.08 * e; P.prx = lerp(P.prx, -0.35, e); P.nx = lerp(P.nx, 0.25, e);
      break;
    }
    case '360': {
      // the whole rider and bike turn a full circle about the vertical
      P.spin = TAU * sstep(0.06, 0.92, t);
      P.hy += 0.06 * e; P.prx = lerp(P.prx, -0.45, e);
      setKnee(P, -1, -0.4, 0.6, -0.3); setKnee(P, 1, 0.4, 0.6, -0.3);
      break;
    }
    case 'Backflip': {
      P.flip = TAU * sstep(0.06, 0.94, t);
      P.hy -= 0.08 * e; P.prx -= 0.25 * e; P.cx -= 0.1 * e; P.nx += 0.3 * e;
      setElbow(P, -1, -0.6, -0.4, 0.6); setElbow(P, 1, 0.6, -0.4, 0.6);
      break;
    }
    default: break;
  }
  return P;
}

// ------------------------------------------------------------------ v2.3 movement layers
// Applied on top of the base pose before tricks / actions. All inputs are smoothed scalars in S.
// leanFB -1 back .. +1 forward; hop 0..1 preload; hopT seconds since the pop (-1 none);
// slide -1..1 (sign = turn direction, + = right, so the inside / dab foot is on that side);
// sprint 0..1 (out of the saddle, bike rocks with the crank).
function movePose(P, C, S) {
  const L = C.legT + C.legS;
  const tilt0 = P.prx + P.sx + P.cx;
  // ---- weight back behind the saddle / forward over the bars
  const back = max(0, -S.leanFB), fwd = max(0, S.leanFB);
  if (back + fwd > 1e-3) {
    P.hz += 0.26 * back - 0.17 * fwd;
    P.hy += -0.12 * back + 0.04 * fwd;
    P.prx += -0.22 * back - 0.32 * fwd;
    P.sx += 0.04 * back - 0.12 * fwd;
    P.lex -= 0.55 * fwd; P.rex += 0.55 * fwd; P.ley -= 0.35 * fwd; P.rey -= 0.35 * fwd;  // elbows out over the bars
    P.lkx -= 0.25 * back; P.rkx += 0.25 * back;
  }
  // ---- bunny hop: preload crouch, then the pop (legs snap straight, then pull the bike up level)
  const h = S.hop;
  if (h > 1e-3) {
    P.hy -= 0.22 * h; P.hz += 0.06 * h; P.prx -= 0.26 * h; P.sx -= 0.06 * h;
    P.lkx -= 0.3 * h; P.rkx += 0.3 * h;
    P.lex -= 0.5 * h; P.rex += 0.5 * h; P.ley -= 0.3 * h; P.rey -= 0.3 * h;
  }
  const ht = S.hopT;
  if (ht >= 0 && ht < 0.7) {
    const ext = sstep(0, 0.06, ht) * (1 - sstep(0.1, 0.24, ht));
    const lift = sstep(0.05, 0.17, ht) * (1 - sstep(0.32, 0.62, ht));
    P.hy += 0.18 * ext + 0.08 * lift; P.hz -= 0.05 * ext;
    P.prx += 0.32 * ext - 0.12 * lift; P.cx -= 0.08 * lift;
    P.boy += 0.26 * lift; P.boz -= 0.02 * lift;                          // the bike comes up under him, level
    P.lkx -= 0.45 * lift; P.rkx += 0.45 * lift; P.lky += 0.5 * lift; P.rky += 0.5 * lift;
    P.lex -= 0.7 * lift; P.rex += 0.7 * lift; P.ley += 0.2 * lift; P.rey += 0.2 * lift;  // arms pulling up and out
  }
  // ---- powerslide: hips low and over the inside, inside leg out with a dab foot, opposite lock
  const a = min(1, abs(S.slide));
  if (a > 1e-3) {
    const s = S.slide > 0 ? 1 : -1, p = s > 0 ? 'r' : 'l';
    P.hy -= 0.14 * a; P.hz += 0.05 * a; P.hx += s * 0.07 * a;
    P.prx -= 0.14 * a; P.prz -= s * 0.2 * a; P.cy -= s * 0.22 * a;
    P.ny -= s * 0.5 * a;
    P.bar += s * 0.42 * a;
    P[p + 'fx'] = s * (0.5 + 0.12 * L); P[p + 'fy'] = 0.16; P[p + 'fz'] = -0.34;
    P[p + 'fw'] = 1 - min(1, a * 1.3);
    setKnee(P, s, s * 1, 0.5, -0.5);
    P[p + 'fp'] = lerp(P[p + 'fp'], -0.35, a);
    P[s > 0 ? 'lkx' : 'rkx'] -= s * 0.3 * a;                                // outside knee into the frame
  }
  // ---- sprint: standing, hips over the bars, bike rocking under him in time with the cranks
  const sp = S.sprint;
  if (sp > 1e-3) {
    const r = sin(S.pedal);
    P.hy += 0.1 * sp + 0.02 * sp * abs(cos(S.pedal)); P.hz -= 0.12 * sp; P.prx -= 0.12 * sp;
    P.broll += 0.2 * sp * r;                       // right foot driving down -> bike swings left under him
    P.hx += 0.05 * sp * r; P.prz -= 0.12 * sp * r; P.cz += 0.1 * sp * r; P.ny -= 0.1 * sp * r;
    P.bar += 0.07 * sp * r;
  }
  // keep the eyes on the trail whatever the torso did
  P.nx -= (P.prx + P.sx + P.cx - tilt0) * 0.85;
  // standing heights must stay reachable from the pedals (no floating feet)
  if (P.lfw > 0.5 || P.rfw > 0.5) {
    const dz = P.hz - 0.22 - P.boz, reach = 0.985 * L;
    const maxHy = BK.BB.y - BK.crank + 0.145 + 0.05 + P.boy + sqrt(max(0, reach * reach - dz * dz));
    if (P.hy > maxHy) P.hy = maxHy;
  }
  return P;
}

// Hit reaction (pose.stagger 0..1, side = direction the body is knocked, +1 = to his right).
function staggerPose(P, C, st, s, time) {
  const w = sin(time * 17), w2 = sin(time * 11 + 1);
  P.hx += s * 0.15 * st; P.hy -= 0.06 * st; P.hz += 0.04 * st;
  P.prz -= s * (0.45 + 0.12 * w) * st; P.cz -= s * 0.32 * st; P.cx += 0.28 * st; P.cy += s * 0.35 * st;
  P.nz += s * (0.85 + 0.2 * w2) * st; P.nx += 0.1 * st; P.ny += s * 0.5 * st;   // head snaps the other way
  const hp = s > 0 ? 'lhw' : 'rhw';
  setHand(P, -s, -s * (0.85 + 0.08 * w2), 1.78 + 0.12 * w, 0.28, min(P[hp], 1 - st));  // arm flung out on the hit side
  setElbow(P, -s, -s * 0.3, -1, 0.5);
  const fp = s > 0 ? 'rfw' : 'lfw';
  setFoot(P, s, s * 0.62, 0.36 + 0.08 * w2, 0.05, min(P[fp], 1 - 0.85 * st));  // foot off to catch the wobble
  setKnee(P, s, s, 0.3, -0.4);
  P.bar += (0.38 * w - s * 0.2) * st; P.broll -= s * 0.14 * st;
  return P;
}

// ------------------------------------------------------------------ weapon swings
// Keyframed per weapon for an attack to the RIGHT (s = +1); mirrored for the left.
// Phases: 0 rest -> ~0.28 wind-up (anticipation) -> ~0.4 strike (snaps in, ease-out) ->
// ~0.6 follow-through (overshoot) -> 1 back on the bars. action.t runs 0..1 (race: 0.35 s).
// Fields: h lead hand [x,y,z] rider space, hg its grip weight; o other hand, og; f lead foot, fg;
// e lead elbow pole; k lead knee pole; body: cy twist (+ = away), cx chest pitch (+ = arch back),
// prz pelvis roll (+ = away), hx hip shift (+ = toward the target), hy, ny head yaw (- = toward the
// target), stk stick along the arm, fp lead foot pitch; ease 'out' = snap into that key.
const WEAPON_OF = { punch: 'Punch', kick: 'Kick', stick: 'Stick' };
export const WEAPON_NAMES = ['Shove', 'Punch', 'Kick', 'Stick', 'Bottle', 'Oil Can'];
const SWING_NAMES = new Set(WEAPON_NAMES);
function swingKeys(C, weapon) {
  const y0 = C.chest - 0.3, reach = C.armU + C.armF, L = C.legT + C.legS;
  // rest = on the grips (the other hand's x is negative in the s = +1 frame)
  const G = [BK.gripR.x, BK.gripR.y, BK.gripR.z], GO = [BK.gripL.x, BK.gripL.y, BK.gripL.z];
  const base = { h: G, hg: 1, o: GO, og: 1, f: [0.2, 0.48, 0.12], fg: 1, e: [1.0, 0.15, 0.5], k: [0.35, 0.1, -1],
    cy: 0, cx: 0, prz: 0, hx: 0, hy: 0, ny: 0, stk: 0, fp: 0.12, ease: '' };
  const K = (t, o) => ({ ...base, ...o, t });
  switch (weapon) {
    case 'Shove': return [
      K(0, {}),
      K(0.1, { hg: 0, og: 0, h: [0.45, 1.25 + y0, -0.1], o: [-0.15, 1.25 + y0, -0.2] }),
      K(0.28, { hg: 0, og: 0, h: [0.2, 1.42 + y0, 0.1], o: [0.02, 1.4 + y0, -0.06], e: [0.8, -0.2, 0.9], cy: 0.42, prz: 0.16, hx: -0.06, ny: -0.45 }),
      K(0.4, { hg: 0, og: 0, h: [0.38 + reach * 1.05, 1.46 + y0, -0.06], o: [0.25 + reach * 0.95, 1.38 + y0, -0.26], e: [0.4, -1, 0.3], cy: -0.38, prz: -0.42, hx: 0.16, hy: 0.04, ny: -0.7, ease: 'out' }),
      K(0.6, { hg: 0, og: 0, h: [0.42 + reach * 1.05, 1.42 + y0, 0.02], o: [0.3 + reach * 0.95, 1.34 + y0, -0.18], e: [0.4, -1, 0.3], cy: -0.48, prz: -0.38, hx: 0.14, ny: -0.7 }),
      K(0.86, { hg: 0.4, og: 0.5, cy: -0.1, prz: -0.06, hx: 0.03, ny: -0.2 }),
      K(1, {}),
    ];
    case 'Kick': return [
      K(0, {}),
      K(0.1, { fg: 0, f: [0.32, 0.75, 0.05], k: [0.5, 1, -0.6] }),
      K(0.28, { fg: 0, f: [0.5, 1.02, 0.08], k: [1, 0.8, -0.3], cy: 0.3, prz: 0.18, hx: -0.07, ny: -0.5, fp: 0.6 }),
      K(0.4, { fg: 0, f: [0.22 + L * 0.98, 0.84, 0.02], k: [0.2, 1, -0.3], cy: -0.2, prz: 0.5, hx: -0.1, hy: 0.05, ny: -0.75, fp: -0.7, ease: 'out' }),
      K(0.6, { fg: 0, f: [0.2 + L * 0.9, 0.78, 0.26], k: [0.2, 1, -0.3], cy: -0.28, prz: 0.42, hx: -0.08, ny: -0.6, fp: -0.5 }),
      K(0.86, { fg: 0.3, f: [0.32, 0.6, 0.15], k: [0.4, 0.6, -0.8], prz: 0.08, ny: -0.2 }),
      K(1, {}),
    ];
    case 'Stick': case 'Bottle': {
      const lo = weapon === 'Bottle' ? -0.06 : 0;
      return [
        K(0, {}),
        K(0.1, { hg: 0, h: [0.4, 1.55 + y0, 0.1], e: [0.8, 0.6, 0.6] }),
        K(0.28, { hg: 0, h: [0.2, 2.0 + y0 + lo, 0.32], e: [0.7, 0.9, 0.6], cy: 0.6, cx: 0.22, prz: 0.12, hx: -0.04, ny: -0.5, stk: 0 }),
        K(0.4, { hg: 0, h: [0.3 + reach * 1.05, 1.4 + y0 + lo, -0.1], e: [0.4, -0.5, 0.6], cy: -0.5, cx: -0.28, prz: -0.38, hx: 0.12, ny: -0.75, stk: 1, ease: 'out' }),
        K(0.6, { hg: 0, h: [0.5, 1.02 + y0, -0.52], e: [0.6, -0.6, 0.4], cy: -0.85, cx: -0.32, prz: -0.25, hx: 0.08, ny: -0.5, stk: 1 }),
        K(0.86, { hg: 0.3, h: [0.45, 1.3 + y0, -0.15], cy: -0.15, stk: 0.3, ny: -0.15 }),
        K(1, {}),
      ];
    }
    case 'Oil Can': return [
      K(0, {}),
      K(0.1, { hg: 0, h: [0.35, 1.65 + y0, 0.12], e: [0.7, 0.8, 0.6] }),
      K(0.3, { hg: 0, h: [0.12, 2.1 + y0, 0.28], e: [0.6, 1, 0.6], cy: 0.35, cx: 0.4, prz: 0.1, hy: 0.06, ny: -0.5 }),
      K(0.42, { hg: 0, h: [0.3 + reach * 0.95, 1.2 + y0, -0.22], e: [0.4, -0.6, 0.6], cy: -0.35, cx: -0.5, prz: -0.45, hx: 0.14, hy: -0.06, ny: -0.75, ease: 'out' }),
      K(0.62, { hg: 0, h: [0.6, 0.95 + y0, -0.4], e: [0.6, -0.6, 0.4], cy: -0.55, cx: -0.45, prz: -0.32, hx: 0.1, hy: -0.04, ny: -0.5 }),
      K(0.86, { hg: 0.3, h: [0.45, 1.3 + y0, -0.15], cy: -0.1, ny: -0.15 }),
      K(1, {}),
    ];
    case 'Punch': default: return [
      K(0, {}),
      K(0.1, { hg: 0, h: [0.36, 1.35 + y0, 0.0], e: [0.8, 0.2, 0.8] }),
      K(0.28, { hg: 0, h: [0.26, 1.52 + y0, 0.34], e: [0.6, 0.7, 0.9], cy: 0.5, prz: 0.14, hx: -0.05, ny: -0.5 }),
      K(0.4, { hg: 0, h: [0.32 + reach * 1.15, 1.46 + y0, -0.12], e: [0.3, -1, 0.3], cy: -0.6, prz: -0.32, hx: 0.1, hy: 0.03, ny: -0.75, ease: 'out' }),
      K(0.6, { hg: 0, h: [0.7, 1.38 + y0, -0.45], e: [0.4, -1, 0.2], cy: -0.78, prz: -0.22, hx: 0.07, ny: -0.55 }),
      K(0.86, { hg: 0.35, h: [0.45, 1.25 + y0, -0.2], cy: -0.12, ny: -0.15 }),
      K(1, {}),
    ];
  }
}
const SW_NUM = ['hg', 'og', 'fg', 'cy', 'cx', 'prz', 'hx', 'hy', 'ny', 'stk', 'fp'];
const SW_VEC = ['h', 'o', 'f', 'e', 'k'];
const _sw = { h: [0, 0, 0], o: [0, 0, 0], f: [0, 0, 0], e: [0, 0, 0], k: [0, 0, 0] };
function sampleSwing(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const A = keys[i], B = keys[i + 1];
  let u = clamp((t - A.t) / ((B.t - A.t) || 1), 0, 1);
  u = B.ease === 'out' ? 1 - (1 - u) ** 3 : u * u * (3 - 2 * u);
  for (const k of SW_NUM) _sw[k] = A[k] + (B[k] - A[k]) * u;
  for (const k of SW_VEC) for (let j = 0; j < 3; j++) _sw[k][j] = A[k][j] + (B[k][j] - A[k][j]) * u;
  return _sw;
}
function swingPose(P, C, keys, weapon, t, dir) {
  const s = dir >= 0 ? 1 : -1, k = sampleSwing(keys, t);
  setHand(P, s, s * k.h[0], k.h[1], k.h[2], k.hg);
  setHand(P, -s, s * k.o[0], k.o[1], k.o[2], k.og);
  setElbow(P, s, s * k.e[0], k.e[1], k.e[2]);
  if (weapon === 'Shove') setElbow(P, -s, s * -0.2, -1, 0.4);
  if (weapon === 'Kick') {
    setFoot(P, s, s * k.f[0], k.f[1], k.f[2], k.fg);
    setKnee(P, s, s * k.k[0], k.k[1], k.k[2]);
    P[s > 0 ? 'rfp' : 'lfp'] = k.fp;
  }
  P.cy += s * k.cy; P.cx += k.cx; P.prz += s * k.prz; P.hx += s * k.hx; P.hy += k.hy; P.ny += s * k.ny;
  P.nx -= k.cx * 0.7;
  P.stk = k.stk;
  const held = t < 0.97 ? 1 : 0;
  if (weapon === 'Stick') P[s > 0 ? 'stickR' : 'stickL'] = held;
  else if (weapon === 'Bottle') P[s > 0 ? 'bottle' : 'bottleL'] = held;
  else if (weapon === 'Oil Can') P[s > 0 ? 'canR' : 'canL'] = held;
  return P;
}

// ------------------------------------------------------------------ IK helpers
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3(), _g = new V3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _eu = new THREE.Euler();
const _X = new V3(1, 0, 0);
const _Y_SPIN = new THREE.Vector3(0, 1, 0);
const WHIP_AXIS = new V3(0, 1, 0.12).normalize(); // tail whip spins the frame about a near-vertical axis through the head tube

function fin(b) { b.updateMatrix(); b.rm.multiplyMatrices(b.parent.rm, b.matrix); b.rq.multiplyQuaternions(b.parent.rq, b.quaternion); }
function rigPos(b, out) { return out.setFromMatrixPosition(b.rm); }
// orient bone so local -Y points along dir and local -Z toward front (both rig space)
function aim(b, dir, front) {
  _e.copy(dir).normalize().negate();               // local +Y
  _f.copy(front).addScaledVector(_e, -front.dot(_e));
  if (_f.lengthSq() < 1e-8) { _f.set(0, 0, -1).addScaledVector(_e, _e.z); if (_f.lengthSq() < 1e-8) _f.set(1, 0, 0); }
  _f.normalize().negate();                         // local +Z
  _g.crossVectors(_e, _f);                         // local +X
  _m.makeBasis(_g, _e, _f);
  _q.setFromRotationMatrix(_m);
  b.quaternion.copy(b.parent.rq).invert().multiply(_q);
  fin(b);
}
// two-bone: root A, target T, lengths a,b, pole -> joint J (out), end E (out)
function solve2(A, T, a, b, pole, J, E) {
  _a.subVectors(T, A);
  let d = _a.length();
  const dir = _a.divideScalar(d || 1);
  d = clamp(d, abs(a - b) + 1e-3, (a + b) * 0.999);
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = sqrt(1 - ca * ca);
  _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (_b.lengthSq() < 1e-8) _b.set(0, 1, 0);
  _b.normalize();
  J.copy(A).addScaledVector(dir, a * ca).addScaledVector(_b, a * sa);
  E.copy(A).addScaledVector(dir, d);
}


// ------------------------------------------------------------------ wipeout fx (shared geometry / materials)
let FX = null;
function fxShared() {
  if (FX) return FX;
  const dust = new THREE.BoxGeometry(1, 1, 1);
  const sv = new Vox(0.05, 0, 0, 0);
  for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    if (abs(i) + abs(j) <= 2) sv.set(i, j, 0, abs(i) + abs(j) === 0 ? '#ffffff' : '#ffdc24');
  }
  FX = {
    dust, star: sv.mesh(),
    dustMat: new THREE.MeshLambertMaterial({ color: '#c9a27a' }),
    starMat: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  return FX;
}
const DUST_N = 48, STAR_N = 5;

// ------------------------------------------------------------------ rider instance
const IDENT_M = new THREE.Matrix4();
const IDENT_Q = new THREE.Quaternion();
const GRAV = 22;
const RIDER_PIVOT = new V3(0, 0.95, 0.15);   // rider-space point the tumbling body rotates about (pelvis)
const BIKE_PIVOT = new V3(0, 0.55, 0);
// sample points (body-local, relative to pivot) used for ground contact
const RIDER_PTS = [[0, 0.75, -0.1], [0, -0.85, 0.1], [0.55, 0.45, 0], [-0.55, 0.45, 0], [0, 0, 0.18], [0, 0, -0.18], [0.25, -0.5, 0], [-0.25, -0.5, 0]].map((p) => new V3(...p));
const BIKE_PTS = [[0, -0.19, 0.6], [0, -0.19, -0.62], [0, 0.17, 0.6], [0, 0.17, -0.62], [0, 0.52, -0.25], [0.4, 0.52, -0.22], [-0.4, 0.52, -0.22], [0, 0.43, 0.33], [0, -0.2, 0.13],
  [0.1, -0.19 + 0.36, 0.6 + 0.36], [0, -0.55, 0.6], [0, -0.55, -0.62], [0, -0.19, 0.96], [0, -0.19, -0.98], [0, -0.19, 0.24], [0, -0.19, -0.26]].map((p) => new V3(...p));

export function createRider(name) {
  if (!CHARS[name]) name = 'Mack';
  const shared = getShared(name);
  const C = shared.C;
  const offs = localOffsets(C);

  const object = new THREE.Group();
  object.name = 'rider:' + name;
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.copy(offs[n]); b.rm = new THREE.Matrix4(); b.rq = new THREE.Quaternion(); return b; });
  const Bn = Object.fromEntries(BONES.map((n, i) => [n, bones[i]]));
  for (const n of BONES) if (PARENT[n]) Bn[PARENT[n]].add(Bn[n]);
  object.add(Bn.rig);
  Bn.rig.rm = IDENT_M; Bn.rig.rq = IDENT_Q;

  // one rigid voxel mesh per body / bike part, parented to its bone
  const mat = bodyMaterial();
  const meshes = {};
  let drawCalls = 0;
  for (const [bn, list] of Object.entries(shared.geos)) {
    for (const g of list) {
      const m = new THREE.Mesh(g, mat);
      m.name = 'vox-' + bn; m.castShadow = true; m.receiveShadow = false;
      Bn[bn].add(m);
      meshes[bn] = m;
      if (!/stick|bottle|can/.test(bn)) drawCalls++;
    }
  }
  for (const k of PROPS) meshes[k].visible = false;

  const S = { speed: 0, tuck: 0, air: 0, lean: 0, steer: 0, leanRate: 0, pedal: PI / 2, time: 0, spinF: 0, spinR: 0, init: false,
    leanFB: 0, hop: 0, hopT: -1, slide: 0, sprint: 0, stagger: 0, stSide: 1 };
  const act = { type: null, t: 0, dir: 1, w: 0, weapon: null, keys: null, swing: false };
  const trk = { name: null, t: 0, w: 0 };
  const P = newPose(), Q = newPose();
  const gripLocL = BK.gripL.clone().sub(BK.H0), gripLocR = BK.gripR.clone().sub(BK.H0);
  const pedalTop = new V3(0, 0.145, 0.09);
  const pivotFlip = new V3(0, 0.85, 0.08);
  const v = { sh: new V3(), tgt: new V3(), grip: new V3(), J: new V3(), E: new V3(), pole: new V3(), front: new V3(), fist: new V3(), d: new V3(), hip: new V3() };
  const hl = 0.05 * C.handS;
  let snapNext = false;

  function setPose(pose = {}, dt = 1 / 60) {
    if (W.active) return;               // the wipeout drives the rig until endWipeout()
    if (snapNext) { dt = 10; snapNext = false; }
    dt = Math.max(0, Math.min(dt || 0, 10));
    const kf = (rate) => 1 - Math.exp(-rate * dt);
    const spd = +pose.speed || 0;
    S.time += Math.min(dt, 0.1);
    if (!S.init) { S.speed = spd; S.lean = +pose.lean || 0; S.steer = +pose.steer || 0; S.init = true; }
    const prevLean = S.lean;
    S.speed += (spd - S.speed) * kf(5);
    S.tuck += ((pose.tuck ? 1 : 0) - S.tuck) * kf(6);
    S.air += ((pose.air ? 1 : 0) - S.air) * kf(7);
    S.lean += ((+pose.lean || 0) - S.lean) * kf(12);
    S.steer += ((+pose.steer || 0) - S.steer) * kf(12);
    const lr = dt > 0 && dt < 0.2 ? (S.lean - prevLean) / dt : 0;
    S.leanRate += (clamp(lr, -3, 3) - S.leanRate) * kf(8);
    // crank angle follows pose.pedal exactly (any rate, any wrap): it is a continuous angle
    if (pose.pedal != null && isFinite(pose.pedal)) S.pedal = +pose.pedal;
    const dist = spd * Math.min(dt, 0.25);
    S.spinF -= dist / BK.R; S.spinR -= dist / BK.R;
    S.spinF %= TAU; S.spinR %= TAU;

    // v2.3 movement inputs (all optional; neutral when absent)
    const num = (x, lo, hi) => (isFinite(+x) ? clamp(+x, lo, hi) : 0);
    S.leanFB += (num(pose.leanFB, -1, 1) - S.leanFB) * kf(9);
    S.hopT = pose.hopT != null && isFinite(pose.hopT) && pose.hopT >= 0 ? +pose.hopT : -1;
    const hopIn = S.hopT >= 0 ? 0 : num(pose.hop, 0, 1);
    S.hop += (hopIn - S.hop) * kf(S.hopT >= 0 ? 30 : 14);
    S.slide += (num(pose.slide, -1, 1) - S.slide) * kf(9);
    S.sprint += ((pose.sprint ? 1 : 0) - S.sprint) * kf(7);
    const stIn = num(pose.stagger, 0, 1);
    if (stIn > 0.01 && pose.staggerSide) S.stSide = pose.staggerSide >= 0 ? 1 : -1;
    S.stagger += (stIn - S.stagger) * kf(stIn > S.stagger ? 30 : 7);

    const a = pose.action;
    if (a && a.type) {
      const sw = a.type === 'punch' || a.type === 'kick' || a.type === 'stick';
      const wpn = sw ? (a.weapon && SWING_NAMES.has(a.weapon) ? a.weapon : WEAPON_OF[a.type]) : (a.weapon || null);
      if (act.type !== a.type) act.w = a.type === 'crash' || act.w < 0.05 ? act.w : act.w * 0.5;
      act.type = a.type; act.t = clamp(+a.t || 0, 0, 1); act.dir = a.dir >= 0 ? 1 : -1;
      // Rebuild when the weapon changes or no keys were built yet (a throw with the same weapon
      // earlier leaves act.weapon set but act.keys empty).
      if (sw && (act.keysFor !== wpn || !act.keys)) { act.keys = swingKeys(C, wpn); act.keysFor = wpn; }
      act.weapon = wpn; act.swing = sw;
      act.w += (1 - act.w) * kf(a.type === 'crash' ? 14 : sw ? 45 : 25);
    } else act.w += (0 - act.w) * kf(act.type === 'crash' ? 10 : 9);
    const tr = pose.trick;
    if (tr && tr.name) {
      trk.name = tr.name; trk.t = clamp(+tr.t || 0, 0, 1);
      trk.w += (1 - trk.w) * kf(25);
    } else trk.w += (0 - trk.w) * kf(8);
    if (act.w < 0.002) act.w = 0;
    if (trk.w < 0.002) trk.w = 0;

    basePose(P, C, S);
    movePose(P, C, S);
    if (trk.w > 0) lerpPose(P, trickPose(copyPose(Q, P), C, trk.name, trk.t), trk.w);
    if (act.w > 0) {
      copyPose(Q, P);
      if (act.swing) swingPose(Q, C, act.keys, act.weapon, act.t, act.dir);
      else {
        actionPose(Q, C, act.type, act.t, act.dir, S.time);
        if (act.type === 'throw' && act.weapon === 'Oil Can') { Q.canR = Q.bottle; Q.bottle = 0; }
      }
      lerpPose(P, Q, act.w);
    }
    if (S.stagger > 0.003) staggerPose(P, C, S.stagger, S.stSide, S.time);
    apply(P);
  }

  function apply(P) {
    const { rig, bike, steer, wheelF, wheelR, crank, pedalL, pedalR, rider } = Bn;
    if (W.active) {
      rig.position.set(0, 0, 0); rig.quaternion.identity();
      // bodies live in world space; bones are expressed relative to the object origin
      bike.quaternion.copy(W.bike.q);
      bike.position.copy(W.bike.p).sub(W.origin).sub(_c.copy(BIKE_PIVOT).applyQuaternion(W.bike.q));
      fin(bike);
      steer.quaternion.setFromAxisAngle(BK.axis, W.bar); fin(steer);
    } else {
      rig.quaternion.setFromAxisAngle(_X, P.flip);
      if (P.spin) rig.quaternion.premultiply(_q.setFromAxisAngle(_Y_SPIN, P.spin));
      rig.position.copy(pivotFlip).sub(_c.copy(pivotFlip).applyQuaternion(rig.quaternion));
      _q2.setFromEuler(_eu.set(0, P.byaw, P.broll, 'YXZ'));
      _q.setFromAxisAngle(WHIP_AXIS, P.whip);
      bike.quaternion.multiplyQuaternions(_q2, _q);
      _c.copy(BK.H0).applyQuaternion(_q);
      bike.position.copy(BK.H0).sub(_c).applyQuaternion(_q2).add(_d.set(P.box, P.boy, P.boz));
      fin(bike);
      _q2.setFromAxisAngle(WHIP_AXIS, -P.whip); steer.quaternion.setFromAxisAngle(BK.axis, P.bar).premultiply(_q2); fin(steer);
    }
    wheelF.quaternion.setFromAxisAngle(_X, S.spinF); fin(wheelF);
    wheelR.quaternion.setFromAxisAngle(_X, S.spinR); fin(wheelR);
    crank.quaternion.setFromAxisAngle(_X, -S.pedal); fin(crank);
    pedalL.quaternion.setFromAxisAngle(_X, S.pedal); fin(pedalL);
    pedalR.quaternion.setFromAxisAngle(_X, S.pedal); fin(pedalR);
    if (W.active) {
      rider.quaternion.copy(W.rider.q);
      rider.position.copy(W.rider.p).sub(W.origin).sub(_c.copy(RIDER_PIVOT).applyQuaternion(W.rider.q));
    } else {
      rider.quaternion.setFromEuler(_eu.set(P.rrx, P.rry, P.rrz, 'YXZ'));
      _c.set(0, 0.9, 0.2);
      rider.position.copy(_c).sub(_d.copy(_c).applyQuaternion(rider.quaternion)).add(_e.set(P.rox, P.roy, P.roz));
    }
    fin(rider);

    const { pelvis, spine, chest, neck, head } = Bn;
    pelvis.position.set(P.hx, P.hy, P.hz);
    pelvis.quaternion.setFromEuler(_eu.set(P.prx, P.pry, P.prz, 'YXZ')); fin(pelvis);
    spine.quaternion.setFromEuler(_eu.set(P.sx, P.sy, P.sz, 'YXZ')); fin(spine);
    chest.quaternion.setFromEuler(_eu.set(P.cx, P.cy, P.cz, 'YXZ')); fin(chest);
    neck.quaternion.setFromEuler(_eu.set(P.nx * 0.45, P.ny * 0.4, P.nz * 0.4, 'YXZ')); fin(neck);
    head.quaternion.setFromEuler(_eu.set(P.nx * 0.55, P.ny * 0.6, P.nz * 0.6, 'YXZ')); fin(head);

    for (const s of [-1, 1]) {
      const L = s < 0 ? 'L' : 'R', p = s < 0 ? 'l' : 'r';
      const up = Bn['armU' + L], fo = Bn['armF' + L], ha = Bn['hand' + L];
      up.quaternion.identity(); fin(up);
      rigPos(up, v.sh);
      v.grip.copy(s < 0 ? gripLocL : gripLocR).applyMatrix4(steer.rm);
      v.fist.set(P[p + 'hx'], P[p + 'hy'], P[p + 'hz']).applyMatrix4(rider.rm);
      v.fist.lerp(v.grip, P[p + 'hw']);
      v.d.subVectors(v.sh, v.fist); v.d.y += 0.05; v.d.normalize();
      v.tgt.copy(v.fist).addScaledVector(v.d, hl);
      v.pole.set(P[p + 'ex'], P[p + 'ey'], P[p + 'ez']).applyQuaternion(rider.rq);
      solve2(v.sh, v.tgt, C.armU, C.armF, v.pole, v.J, v.E);
      v.front.copy(v.pole).negate();
      aim(up, _c.subVectors(v.J, v.sh), v.front);
      aim(fo, _c.subVectors(v.E, v.J), v.front);
      aim(ha, _c.subVectors(v.fist, v.E), v.front);
      const stick = Bn['stick' + L];
      const on = P['stick' + L] > 0.5;
      meshes['stick' + L].visible = on;
      // stick: points up out of the fist at rest; P.stk 1 = carries on along the arm (the strike)
      if (on) { _c.subVectors(v.fist, v.sh).normalize(); _c.y += 0.9 * (1 - P.stk); _c.normalize(); aim(stick, _c, v.front); } else fin(stick);
    }
    meshes.bottle.visible = P.bottle > 0.5;
    meshes.bottleL.visible = P.bottleL > 0.5;
    meshes.canL.visible = P.canL > 0.5;
    meshes.canR.visible = P.canR > 0.5;

    for (const s of [-1, 1]) {
      const L = s < 0 ? 'L' : 'R', p = s < 0 ? 'l' : 'r';
      const th = Bn['thigh' + L], sh = Bn['shin' + L], ft = Bn['foot' + L], pd = s < 0 ? pedalL : pedalR;
      th.quaternion.identity(); fin(th);
      rigPos(th, v.hip);
      v.grip.copy(pedalTop).applyMatrix4(pd.rm);
      v.tgt.set(P[p + 'fx'], P[p + 'fy'], P[p + 'fz']).applyMatrix4(rider.rm);
      v.tgt.lerp(v.grip, P[p + 'fw']);
      v.pole.set(P[p + 'kx'], P[p + 'ky'], P[p + 'kz']).applyQuaternion(rider.rq);
      solve2(v.hip, v.tgt, C.legT, C.legS, v.pole, v.J, v.E);
      aim(th, _c.subVectors(v.J, v.hip), v.pole);
      aim(sh, _c.subVectors(v.E, v.J), v.pole);
      _q.setFromEuler(_eu.set(P[p + 'fp'], 0, 0));
      _q2.copy(rider.rq).multiply(_q);
      _q.premultiply(bike.rq);
      _q2.slerp(_q, P[p + 'fw']);
      ft.quaternion.copy(sh.rq).invert().multiply(_q2);
      fin(ft);
    }
  }

  // ---------------------------------------------------------------- wipeout
  const body = () => ({ p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), invI: 3, e: 0.3, ground: false, rest: 0, settle: 0, settleQ: new THREE.Quaternion(), hold: 0, release: new V3(), releaseW: new V3() });
  const W = {
    active: false, t: 0, kind: '', origin: new V3(), rider: body(), bike: body(), heightAt: null, normalAt: null,
    bar: 0, wheelSpin: 0, seed: 1, stopped: 0, focus: { x: 0, y: 0, z: 0 }, dust: [], fx: null, side: 1,
  };
  W.bike.invI = 2.2; W.bike.e = 0.42;
  const _n = new V3(), _r = new V3(), _vc = new V3(), _imp = new V3(), _wp = new V3(), _tq = new THREE.Quaternion();
  function rnd() { W.seed = (W.seed * 16807) % 2147483647; return W.seed / 2147483647; }
  function ground(x, z) { return W.heightAt ? W.heightAt(x, z) : 0; }
  function normal(x, z) {
    if (W.normalAt) { W.normalAt(x, z, _n); if (!isFinite(_n.x) || _n.lengthSq() < 0.5) _n.set(0, 1, 0); return _n.normalize(); }
    const e = 0.25;
    _n.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
    return _n;
  }
  function ensureFx() {
    if (W.fx) return W.fx;
    const F = fxShared();
    const dust = new THREE.InstancedMesh(F.dust, F.dustMat, DUST_N);
    dust.count = 0; dust.frustumCulled = false; dust.castShadow = false;
    const stars = new THREE.InstancedMesh(F.star, F.starMat, STAR_N);
    stars.count = 0; stars.frustumCulled = false;
    Object.defineProperty(dust, 'castShadow', { get: () => false, set: () => {} });
    Object.defineProperty(stars, 'castShadow', { get: () => false, set: () => {} });
    object.add(dust, stars);
    W.fx = { dust, stars };
    return W.fx;
  }
  function puff(p, n, power) {
    for (let i = 0; i < n; i++) {
      if (W.dust.length >= DUST_N) W.dust.shift();
      const a = rnd() * TAU, s = (0.6 + rnd() * 1.4) * power;
      W.dust.push({ p: p.clone(), v: new V3(cos(a) * s, 0.8 + rnd() * 1.6 * power, sin(a) * s), life: 0, max: 0.45 + rnd() * 0.45, size: 0.07 + rnd() * 0.08 });
    }
  }

  function wipeout(opts = {}, heightAt, normalAt) {
    const kind = opts.kind || 'landing';
    W.heightAt = typeof heightAt === 'function' ? heightAt : null;
    W.normalAt = typeof normalAt === 'function' ? normalAt : null;
    object.updateMatrixWorld(true);
    const objQ = new THREE.Quaternion(), objP = new V3();
    object.matrixWorld.decompose(objP, objQ, _wp);
    const pos = opts.pos ? new V3(opts.pos.x, opts.pos.y, opts.pos.z) : objP.clone();
    const yaw = opts.yaw != null ? +opts.yaw : new THREE.Euler().setFromQuaternion(objQ, 'YXZ').y;
    const vel = opts.vel ? new V3(opts.vel.x || 0, opts.vel.y || 0, opts.vel.z || 0) : new V3(-sin(yaw), 0, -cos(yaw)).multiplyScalar(S.speed || 12);
    const fwd = new V3(-sin(yaw), 0, -cos(yaw)), right = new V3(cos(yaw), 0, -sin(yaw)), up = new V3(0, 1, 0);
    if (vel.length() > 24) vel.setLength(24); // keep the tumble near the camera at race speeds
    const spd = vel.length();
    W.seed = (W.seed + 7919 + Math.floor(spd * 100)) % 2147483647 || 1;
    W.side = opts.side ? Math.sign(opts.side) : (rnd() < 0.5 ? -1 : 1);
    const s = W.side;
    W.active = true; W.t = 0; W.kind = kind; W.stopped = 0; W.dust.length = 0; W.bp = null;
    W.origin.copy(pos);
    object.position.copy(pos); object.quaternion.identity(); object.scale.set(1, 1, 1);
    const R = W.rider, B = W.bike;
    for (const b of [R, B]) { b.ground = false; b.rest = 0; b.settle = 0; b.hold = 0; }
    R.q.copy(objQ); B.q.copy(objQ);
    R.p.copy(RIDER_PIVOT).applyQuaternion(objQ).add(pos);
    B.p.copy(BIKE_PIVOT).applyQuaternion(objQ).add(pos);
    const rv = (x) => right.clone().multiplyScalar(x), fv = (x) => fwd.clone().multiplyScalar(x), uv = (x) => up.clone().multiplyScalar(x);
    switch (kind) {
      case 'collider': // splat into the tree, stick for a beat, then peel off backwards and drop
        R.v.copy(fv(-0.4)).add(uv(0.2)); R.w.copy(right).multiplyScalar(2.5); R.hold = 0.4; R.release = fv(-3.2).add(uv(2.2)); R.releaseW = right.clone().multiplyScalar(7).addScaledVector(fwd, s * 1.5);
        R.p.add(fv(0.45)); R.q.premultiply(_tq.setFromAxisAngle(right, -0.35));
        B.v.copy(vel).multiplyScalar(-0.18).add(uv(3.2)).add(rv(s * 1.2)); B.w.copy(right).multiplyScalar(9).addScaledVector(up, s * 5);
        break;
      case 'oob': // tumble off the edge sideways, lots of roll
        R.v.copy(vel).multiplyScalar(0.8).add(rv(s * 5)).add(uv(3)); R.w.copy(fwd).multiplyScalar(-s * 8).addScaledVector(right, -4);
        B.v.copy(vel).multiplyScalar(0.7).add(rv(s * 3.5)).add(uv(2.5)); B.w.copy(fwd).multiplyScalar(-s * 9).addScaledVector(up, 5);
        break;
      case 'hit': // knocked sideways off the bike
        R.v.copy(vel).multiplyScalar(0.72).add(rv(s * 7)).add(uv(3.2)); R.w.copy(fwd).multiplyScalar(-s * 10).addScaledVector(up, s * 3);
        B.v.copy(vel).multiplyScalar(0.9).add(rv(-s * 1.5)).add(uv(1)); B.w.copy(fwd).multiplyScalar(s * 6);
        break;
      case 'trick': // landed mid-trick: slammed onto the back
        R.q.premultiply(_tq.setFromAxisAngle(right, 0.9));
        R.v.copy(vel).multiplyScalar(0.8).add(uv(1.2)); R.w.copy(right).multiplyScalar(6).addScaledVector(fwd, s * 2);
        B.v.copy(vel).multiplyScalar(0.75).add(uv(3.5)); B.w.copy(right).multiplyScalar(7).addScaledVector(up, s * 4);
        break;
      case 'bail': { // jumps off on purpose: kicks the bike away, lands on his feet, stumbles, rolls once
        R.q.setFromAxisAngle(up, yaw);
        R.v.copy(vel).multiplyScalar(0.6); R.v.y = vel.y * 0.85 + 4.2; R.v.add(rv(s * 2.2)); R.w.set(0, 0, 0);
        B.v.copy(vel).multiplyScalar(0.85).add(uv(1.0)).add(rv(-s * 3.2)); B.w.copy(fwd).multiplyScalar(s * 8).addScaledVector(right, -4).addScaledVector(up, s * 3);
        W.bp = { phase: 'air', t0: 0, yaw, right: right.clone(), freeT: 0 };
        break;
      }
      case 'landing': default: // over the bars: forward somersault, bike endos behind
        R.v.copy(vel).multiplyScalar(0.88).add(uv(4.2)).add(rv(s * 0.8)); R.w.copy(right).multiplyScalar(-9).addScaledVector(fwd, s * 1.5);
        B.v.copy(vel).multiplyScalar(0.55).add(uv(2.4)); B.w.copy(right).multiplyScalar(-11).addScaledVector(up, s * 2);
        break;
    }
    W.wheelSpin = spd / BK.R; W.bar = 0;
    const F = ensureFx(); F.dust.visible = true; F.stars.visible = true; F.stars.count = 0;
    puff(B.p.clone().setY(ground(B.p.x, B.p.z) + 0.05), 10, 1.2);
    act.w = 0; trk.w = 0;
    stepWipe(0);
  }

  function stepBody(b, pts, dt, isRider) {
    if (b.hold > 0) { b.hold -= dt; b.p.y -= 0.35 * dt; if (b.hold <= 0) { b.v.copy(b.release); b.w.copy(b.releaseW); } return; }
    b.v.y -= GRAV * dt;
    b.p.addScaledVector(b.v, dt);
    const wl = b.w.length();
    if (wl > 1e-6) { _tq.setFromAxisAngle(_wp.copy(b.w).divideScalar(wl), wl * dt); b.q.premultiply(_tq).normalize(); }
    // deepest contact point
    let best = 0, bp = null;
    for (const lp of pts) {
      _r.copy(lp).applyQuaternion(b.q);
      const x = b.p.x + _r.x, y = b.p.y + _r.y, z = b.p.z + _r.z;
      const d = ground(x, z) - y;
      if (d > best) { best = d; bp = lp; }
    }
    b.ground = false;
    if (bp) {
      b.ground = true;
      _r.copy(bp).applyQuaternion(b.q);
      const n = normal(b.p.x + _r.x, b.p.z + _r.z);
      b.p.addScaledVector(n, best * (n.y > 0.2 ? 1 / n.y : 1));
      _vc.crossVectors(b.w, _r).add(b.v);
      const vn = _vc.dot(n);
      if (vn < 0) {
        const j = -(1 + b.e) * vn;
        b.v.addScaledVector(n, j * 0.75);
        _imp.copy(n).multiplyScalar(j);
        b.w.addScaledVector(_wp.crossVectors(_r, _imp), b.invI * 0.35);
        if (-vn > 2.5) puff(_wp.copy(b.p).add(_r), Math.min(10, Math.floor(-vn * 1.2)), Math.min(1.6, -vn / 5));
        // tangential friction at the contact (sliding / rolling)
        _vc.crossVectors(b.w, _r).add(b.v);
        const vt = _imp.copy(_vc).addScaledVector(n, -_vc.dot(n));
        const mu = isRider ? 0.55 : 0.35;
        const k = Math.min(1, (mu * j) / (vt.length() + 1e-4));
        b.v.addScaledVector(vt, -k * 0.6);
        b.w.addScaledVector(_wp.crossVectors(_r, vt), -k * b.invI * 0.25);
      }
      // ground drag: sliding bodies lose speed, tumbles slow down
      // plus Coulomb friction along the ground (keeps bodies from coasting down the 30% grade forever)
      const sl = isRider ? 2.4 : 1.6;
      b.v.x *= Math.exp(-sl * dt); b.v.z *= Math.exp(-sl * dt);
      _vc.copy(b.v).addScaledVector(n, -b.v.dot(n));
      const vtl = _vc.length(), dv = (isRider ? 9 : 6) * dt;
      if (vtl > 1e-4) b.v.addScaledVector(_vc, -Math.min(1, dv / vtl));
      b.w.multiplyScalar(Math.exp(-(isRider ? 2.2 : 1.2) * dt));
    }
  }

  function stepWipe(dt) {
    const R = W.rider, B = W.bike;
    if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
      for (let i = 0; i < n; i++) {
        W.t += h;
        for (const [b, pts, isR] of [[R, RIDER_PTS, true], [B, BIKE_PTS, false]]) {
          if (b.settle >= 1) continue;
          if (isR && W.bp && W.bp.phase !== 'free') { stepBail(R, h); continue; }
          stepBody(b, pts, h, isR);
          const slow = b.v.length() < (isR ? 2.2 : 1.6) && b.ground;
          const bailDone = isR && W.bp && W.t - W.bp.freeT > 0.1;
          if ((W.t > 0.95 && slow) || W.t > 1.5 || (b.settle > 0) || bailDone) {
            if (b.settle === 0) settleTarget(b, isR);
            b.settle = Math.min(1, b.settle + h * 3.2);
            b.v.multiplyScalar(Math.exp(-9 * h)); b.w.multiplyScalar(Math.exp(-12 * h));
            b.q.slerp(b.settleQ, 1 - Math.exp(-7 * h));
            const gy = ground(b.p.x, b.p.z) + (isR ? 0.16 : 0.08);
            b.p.y += (gy - b.p.y) * (1 - Math.exp(-8 * h));
          }
        }
      }
      if (R.settle > 0.3 && !W.stopped) W.stopped = W.t;
      W.wheelSpin *= Math.exp(-0.8 * dt);
      S.spinF += W.wheelSpin * dt; S.spinR += W.wheelSpin * 0.8 * dt;
      S.pedal += W.wheelSpin * 0.15 * dt;
      W.bar = sin(W.t * 7) * 0.6 * Math.exp(-W.t);
      S.time += dt;
    }
    // ragdoll-ish limbs driven by the tumble rate
    basePose(P, C, S);
    const st = clamp(R.settle, 0, 1);
    const a = clamp(R.w.length() / 9, 0.35, 1) * (1 - st);
    const f = W.t * 15, T = W.t;
    P.hx = RIDER_PIVOT.x; P.hy = RIDER_PIVOT.y; P.hz = RIDER_PIVOT.z;
    P.prx = 0.15 * sin(f * 0.7) * a; P.pry = 0; P.prz = 0.2 * sin(f * 0.5) * a;
    P.sx = 0.2 * sin(f * 0.9) * a; P.sy = 0; P.sz = 0; P.cx = 0.25 * sin(f * 1.1 + 1) * a; P.cy = 0.2 * sin(f * 0.8) * a; P.cz = 0;
    P.nx = 0.5 * sin(f * 1.3) * a + st * 0.1; P.ny = 0.6 * sin(f * 0.9 + 2) * a + st * 1.2 * W.side; P.nz = 0;
    const sp = (x, y, z, t) => [lerp(x, t[0], st), lerp(y, t[1], st), lerp(z, t[2], st)];
    const hL = sp(-0.6 - 0.2 * sin(f), 1.45 + 0.45 * sin(f * 1.3) * a, -0.1 + 0.45 * cos(f * 0.9) * a, [-0.72, 1.55, 0.05]);
    const hR = sp(0.6 + 0.2 * sin(f + 2), 1.45 + 0.45 * sin(f * 1.2 + 2.1) * a, -0.1 + 0.45 * cos(f * 1.1 + 1) * a, [0.72, 1.6, 0.0]);
    // settled: face down, legs long and splayed (feet near the body plane, so no "scorpion" curl)
    const fL = sp(-0.28 - 0.15 * sin(f * 0.8), 0.32 + 0.35 * sin(f * 1.1 + 1) * a, 0.15 + 0.4 * cos(f * 0.8) * a, [-0.34, 0.02, 0.04]);
    const fR = sp(0.28 + 0.15 * sin(f * 0.9 + 1), 0.32 + 0.35 * sin(f * 1.05 + 3) * a, 0.15 + 0.4 * cos(f * 0.85 + 2) * a, [0.4, 0.06, 0.02]);
    setHand(P, -1, ...hL, 0); setHand(P, 1, ...hR, 0);
    setFoot(P, -1, ...fL, 0); setFoot(P, 1, ...fR, 0);
    setElbow(P, -1, -1, 0.3, 0.2); setElbow(P, 1, 1, 0.3, 0.2);
    setKnee(P, -1, lerp(-0.3, -1, st), 0, lerp(-1, -0.2, st)); setKnee(P, 1, lerp(0.3, 1, st), 0, lerp(-1, -0.2, st));
    P.lfp = P.rfp = -0.9 * st;
    if (W.bp && W.bp.phase !== 'free') bailPose(P, W.bp, W.t);
    P.stickL = P.stickR = P.bottle = P.bottleL = P.canL = P.canR = P.stk = 0;
    // the collider splat: squashed flat against the tree for a beat
    if (W.kind === 'collider' && R.hold > 0) { setHand(P, -1, -0.45, 1.75, -0.25, 0); setHand(P, 1, 0.45, 1.75, -0.25, 0); P.ny = 0; }
    apply(P);
    W.focus.x = R.p.x; W.focus.y = R.p.y; W.focus.z = R.p.z;
    updateFx(dt);
    void T;
  }

  // ---- 'bail': scripted rider body until the roll is done, then the normal tumble / settle takes over
  const _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _Y = new V3(0, 1, 0);
  const BAIL_STAND = 0.9, BAIL_STUMBLE = 0.24, BAIL_ROLL = 0.42;
  function bailQ(pitch) { _bq.setFromAxisAngle(_Y, W.bp.yaw); _bq2.setFromAxisAngle(_X, pitch); return _bq.multiply(_bq2); }
  function bailSlide(R, h, dec) {
    const hv = Math.hypot(R.v.x, R.v.z);
    if (hv > 1e-4) { const k = Math.max(0, hv - dec * h) / hv; R.v.x *= k; R.v.z *= k; }
    R.p.x += R.v.x * h; R.p.z += R.v.z * h;
  }
  function stepBail(R, h) {
    const bp = W.bp;
    if (bp.phase === 'air') {
      R.v.y -= GRAV * (W.t > 0.3 ? 2.5 : 1) * h; R.p.addScaledVector(R.v, h);   // heavier after the pop so long drops still land in time
      R.q.slerp(bailQ(-0.15), 1 - Math.exp(-8 * h));
      const g = ground(R.p.x, R.p.z);
      if (R.v.y < 0 && R.p.y - g <= BAIL_STAND) {
        R.p.y = g + BAIL_STAND; R.v.y = 0; bp.phase = 'stumble'; bp.t0 = W.t;
        puff(_wp.copy(R.p).setY(g + 0.05), 8, 1);
      }
    } else if (bp.phase === 'stumble') {
      const u = (W.t - bp.t0) / BAIL_STUMBLE;
      bailSlide(R, h, 7);
      R.p.y = ground(R.p.x, R.p.z) + BAIL_STAND - 0.14 * sstep(0, 1, u) + 0.05 * abs(sin(u * PI * 2.5));
      R.q.copy(bailQ(-0.2 - 0.7 * sstep(0, 1, u)));
      if (u >= 1) { bp.phase = 'roll'; bp.t0 = W.t; puff(_wp.copy(R.p).setY(ground(R.p.x, R.p.z) + 0.05), 6, 0.8); }
    } else {
      const u = Math.min(1, (W.t - bp.t0) / BAIL_ROLL);
      bailSlide(R, h, 6);
      R.p.y = ground(R.p.x, R.p.z) + lerp(BAIL_STAND - 0.14, 0.42, sstep(0, 0.25, u)) + 0.1 * sin(PI * u);
      R.q.copy(bailQ(-0.9 - TAU * sstep(0, 1, u)));
      if (u >= 1) {
        bp.phase = 'free'; bp.freeT = W.t; R.v.y = 0.6; R.w.copy(bp.right).multiplyScalar(-4.5);
        puff(_wp.copy(R.p).setY(ground(R.p.x, R.p.z) + 0.05), 6, 0.8);
      }
    }
  }
  function bailPose(P, bp, t) {
    const lt = t - bp.t0;
    P.pry = 0; P.prz = 0; P.sy = 0; P.sz = 0; P.cy = 0; P.cz = 0; P.ny = 0; P.nz = 0;
    if (bp.phase === 'air') {
      const k = sstep(0, 0.14, t);              // legs shove the bike away, then reach for the ground
      setFoot(P, -1, -0.2, lerp(0.22, 0.06, k), lerp(0.4, -0.08, k), 0); setFoot(P, 1, 0.22, lerp(0.28, 0.1, k), lerp(0.45, 0.14, k), 0);
      setKnee(P, -1, -0.2, 0, -1); setKnee(P, 1, 0.2, 0, -1);
      setHand(P, -1, -0.72, 1.8 + 0.1 * sin(t * 20), -0.12, 0); setHand(P, 1, 0.72, 1.76 + 0.1 * sin(t * 20 + 2), -0.12, 0);
      setElbow(P, -1, -1, -0.3, 0.3); setElbow(P, 1, 1, -0.3, 0.3);
      P.prx = -0.12; P.sx = 0; P.cx = 0.12; P.nx = 0.05;
    } else if (bp.phase === 'stumble') {
      const ph = lt * 28;                        // quick stumbling steps, arms windmilling
      setFoot(P, -1, -0.16, 0.06 + 0.24 * max(0, sin(ph)), -0.32 * cos(ph), 0);
      setFoot(P, 1, 0.16, 0.06 + 0.24 * max(0, -sin(ph)), 0.32 * cos(ph), 0);
      setKnee(P, -1, -0.15, 0, -1); setKnee(P, 1, 0.15, 0, -1);
      setHand(P, -1, -0.62, 1.55 + 0.3 * sin(ph), -0.3 * cos(ph), 0); setHand(P, 1, 0.62, 1.55 - 0.3 * sin(ph), 0.3 * cos(ph), 0);
      P.prx = -0.15; P.sx = -0.1; P.cx = -0.15; P.nx = 0.55;
    } else {                                     // tucked ball for the roll
      setFoot(P, -1, -0.15, 0.55, -0.12, 0); setFoot(P, 1, 0.15, 0.55, -0.12, 0);
      setKnee(P, -1, -0.2, 0.2, -1); setKnee(P, 1, 0.2, 0.2, -1);
      setHand(P, -1, -0.22, 0.85, -0.38, 0); setHand(P, 1, 0.22, 0.85, -0.38, 0);
      setElbow(P, -1, -1, 0, 0); setElbow(P, 1, 1, 0, 0);
      P.prx = -0.45; P.sx = -0.4; P.cx = -0.4; P.nx = -0.5;
    }
    P.lfp = P.rfp = 0;
  }

  function settleTarget(b, isR) {
    const n = normal(b.p.x, b.p.z).clone();
    if (isR) {
      // lie face down: body up axis (+Y, toward the head) along the slide direction, back (+Z) to the sky
      const head = new V3(0, 1, 0).applyQuaternion(b.q);
      let dir = b.v.clone(); if (dir.lengthSq() < 0.25) dir = head.clone();
      dir.addScaledVector(n, -dir.dot(n)); if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0).addScaledVector(n, -n.x);
      dir.normalize();
      const zAx = n, yAx = dir, xAx = new V3().crossVectors(yAx, zAx).normalize();
      yAx.crossVectors(zAx, xAx).normalize();
      b.settleQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
    } else {
      // bike lies on its side: frame X axis toward the sky (whichever side is nearer)
      const xw = new V3(1, 0, 0).applyQuaternion(b.q);
      const xAx = n.clone().multiplyScalar(xw.dot(n) >= 0 ? 1 : -1);
      let zAx = new V3(0, 0, 1).applyQuaternion(b.q); zAx.addScaledVector(xAx, -zAx.dot(xAx));
      if (zAx.lengthSq() < 1e-4) zAx = new V3(0, 0, 1).addScaledVector(xAx, -xAx.z);
      zAx.normalize();
      const yAx = new V3().crossVectors(zAx, xAx).normalize();
      b.settleQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx, zAx));
    }
  }

  const _im = new THREE.Matrix4(), _is = new V3(), _ip = new V3(), _iq = new THREE.Quaternion();
  function updateFx(dt) {
    const F = W.fx; if (!F) return;
    let n = 0;
    for (let i = W.dust.length - 1; i >= 0; i--) {
      const d = W.dust[i];
      d.life += dt;
      if (d.life > d.max) { W.dust.splice(i, 1); continue; }
      d.v.multiplyScalar(Math.exp(-3 * dt)); d.v.y -= 1.5 * dt; d.p.addScaledVector(d.v, dt);
    }
    for (const d of W.dust) {
      const k = d.life / d.max, s = d.size * (k < 0.3 ? 0.5 + k / 0.3 * 0.7 : 1.2 * (1 - (k - 0.3) / 0.7));
      _ip.copy(d.p).sub(W.origin); _iq.setFromEuler(_eu.set(d.life * 3, d.life * 2, 0)); _is.setScalar(Math.max(0.001, s));
      F.dust.setMatrixAt(n++, _im.compose(_ip, _iq, _is));
    }
    F.dust.count = n; F.dust.instanceMatrix.needsUpdate = true;
    // comic stars circling the head once the rider has stopped
    let m = 0;
    if (W.stopped) {
      Bn.head.updateWorldMatrix(true, false);
      _ip.set(0, 0.18, 0).applyMatrix4(Bn.head.matrixWorld).sub(W.origin); _ip.y += 0.38;
      const tt = W.t - W.stopped, grow = clamp(tt * 4, 0, 1);
      for (let i = 0; i < STAR_N; i++) {
        const a = tt * 3.2 + (i / STAR_N) * TAU;
        _wp.set(_ip.x + cos(a) * 0.32, _ip.y + 0.12 + sin(a * 2) * 0.04, _ip.z + sin(a) * 0.32);
        _iq.setFromEuler(_eu.set(0, -a, tt * 4)); _is.setScalar(grow * (i % 2 ? 0.8 : 1.1));
        F.stars.setMatrixAt(m++, _im.compose(_wp, _iq, _is));
      }
    }
    F.stars.count = m; F.stars.instanceMatrix.needsUpdate = true;
  }

  function endWipeout() {
    if (!W.active) return;
    W.active = false;
    if (W.fx) { W.fx.dust.count = 0; W.fx.stars.count = 0; W.fx.dust.visible = false; W.fx.stars.visible = false; }
    W.dust.length = 0;
    Bn.rig.position.set(0, 0, 0); Bn.rig.quaternion.identity();
    Bn.bike.position.set(0, 0, 0); Bn.bike.quaternion.identity();
    Bn.rider.position.set(0, 0, 0); Bn.rider.quaternion.identity();
    act.w = 0; trk.w = 0; S.init = false; snapNext = true;
    setPose({ speed: 0, pedal: S.pedal }, 10);
    snapNext = true;
  }

  // settle into the rest pose
  setPose({ speed: 0, pedal: PI / 2 }, 10);

  const model = {
    object,
    setPose,
    wipeout,
    update(dt) { if (W.active) stepWipe(Math.max(0, Math.min(+dt || 0, 0.1))); },
    endWipeout,
    get wipeoutActive() { return W.active; },
    get wipeoutFocus() { return W.focus; },
    dispose() {
      if (object.parent) object.parent.remove(object);
      if (W.fx) { W.fx.dust.dispose(); W.fx.stars.dispose(); }
      releaseShared(name);
    },
    // debug / tests
    name,
    info: { triangles: shared.tris, bones: bones.length, drawCalls, voxel: VOXEL },
    bones: Bn,
    _wipe: W,
  };
  return model;
}

// ------------------------------------------------------------------ impact burst (v2.3 combat feel)
// createImpactBurst(scene) -> { mesh, spawn(pos {x,y,z}, color, power 0..1), update(dt), dispose() }
// Voxel cubes flung out from a hit: 24 per burst (mix of the given colour, white and gold sparks),
// gravity, spin, shrink-out fade. Pooled: up to BURST_MAX bursts alive (the oldest is recycled),
// one InstancedMesh = 1 draw call, no allocation after creation. Call update(dt) every frame.
const BURST_N = 24, BURST_MAX = 4;
export function createImpactBurst(scene) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const total = BURST_N * BURST_MAX;
  const mesh = new THREE.InstancedMesh(geo, mat, total);
  mesh.name = 'impactBurst';
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 2;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const white = new THREE.Color('#fffdeb'), gold = new THREE.Color('#ffdc24'), tmpC = new THREE.Color(), base = new THREE.Color();
  const hide = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < total; i++) { mesh.setColorAt(i, white); mesh.setMatrixAt(i, hide); }
  mesh.count = 0;
  if (scene) scene.add(mesh);
  const P = new Float32Array(total * 3), Vv = new Float32Array(total * 3), A = new Float32Array(total * 3);
  const life = new Float32Array(total).fill(1e9), maxL = new Float32Array(total), size = new Float32Array(total);
  let next = 0, seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new V3(), sc = new V3();
  let alive = 0;

  function spawn(pos, color = '#ffffff', power = 0.5) {
    const pw = clamp(+power || 0, 0, 1);
    base.set(color || '#ffffff');
    const slot = next; next = (next + 1) % BURST_MAX;
    const spd = 3 + 5.5 * pw, sz = 0.055 + 0.05 * pw;
    for (let k = 0; k < BURST_N; k++) {
      const i = slot * BURST_N + k, j = i * 3;
      // directions on a sphere, biased up; first few are big slow chunks, the rest fast sparks
      const u = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - u * u);
      const chunk = k < 6, s = spd * (chunk ? 0.45 + rnd() * 0.3 : 0.7 + rnd() * 0.6);
      P[j] = pos.x; P[j + 1] = pos.y; P[j + 2] = pos.z;
      Vv[j] = r * cos(a) * s; Vv[j + 1] = u * s * 0.8 + 1.0 + 1.2 * pw; Vv[j + 2] = r * sin(a) * s;
      A[j] = rnd() * TAU; A[j + 1] = rnd() * TAU; A[j + 2] = (rnd() - 0.5) * 30;
      life[i] = 0; maxL[i] = (chunk ? 0.5 : 0.3) + rnd() * 0.25 + 0.15 * pw;
      size[i] = sz * (chunk ? 1.4 + rnd() * 0.4 : 0.6 + rnd() * 0.5);
      const pick = k % 4;
      mesh.setColorAt(i, pick === 3 ? white : pick === 2 && k > 6 ? gold : tmpC.copy(base).multiplyScalar(0.7 + rnd() * 0.5));
      mesh.setMatrixAt(i, m4.compose(p.set(pos.x, pos.y, pos.z), q.identity(), sc.setScalar(size[i] * 0.6)));

    }
    mesh.instanceColor.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
    mesh.count = total; alive = BURST_N * BURST_MAX;
  }

  function update(dt) {
    dt = Math.max(0, Math.min(+dt || 0, 0.1));
    if (!alive) return;
    let any = 0;
    for (let i = 0; i < total; i++) {
      if (life[i] >= maxL[i]) { mesh.setMatrixAt(i, hide); continue; }
      life[i] += dt;
      const j = i * 3, k = life[i] / maxL[i];
      Vv[j + 1] -= 16 * dt;
      const drag = Math.exp(-2.2 * dt); Vv[j] *= drag; Vv[j + 2] *= drag;
      P[j] += Vv[j] * dt; P[j + 1] += Vv[j + 1] * dt; P[j + 2] += Vv[j + 2] * dt;
      A[j] += A[j + 2] * dt; A[j + 1] += A[j + 2] * 0.7 * dt;
      // pop in fast, hold, shrink out (fade)
      const s = k >= 1 ? 0 : size[i] * (k < 0.12 ? 0.6 + k / 0.12 * 0.6 : 1.2 * (1 - sstep(0.45, 1, k)));
      q.setFromEuler(e.set(A[j], A[j + 1], 0));
      mesh.setMatrixAt(i, m4.compose(p.set(P[j], P[j + 1], P[j + 2]), q, sc.setScalar(Math.max(1e-4, s))));
      if (k < 1) any++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    alive = any;
    if (!any) mesh.count = 0;
  }

  return {
    mesh, spawn, update,
    get active() { return alive; },
    dispose() { if (mesh.parent) mesh.parent.remove(mesh); mesh.dispose(); geo.dispose(); mat.dispose(); },
  };
}
