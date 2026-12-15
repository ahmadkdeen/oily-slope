// HARBOR DROP: urban downhill through a hillside port town. Chapel lookout -> scrub singletrack and olive
// terraces -> old town (cobbles, stair sets, alleys, laundry lines, rooftop gaps) -> market plaza and asphalt
// streets -> waterfront docks finish with boats and cranes. Owner: town track engineer.
// TrackDef API: see the top of js3d/world.js and CONTRACT3D.md "TrackDef API".
//
// Everything town-specific is built here with the engine's extension points:
//  - stair sets: ctx.addTrailOverlay (exact flat treads + risers) + own stair meshes and railings
//  - rooftop gaps: ctx.addDeck roofs over a trick branch, ctx.addJump markers at the roof edges
//  - buildings: instanced boxes (two roof variants) with a window shader, walls = ctx.addWall chains
//  - streets: textured strips (cobbles, plaza tiles, asphalt with lane lines) over the flattened trail
//  - harbour: terrain.shape quay + sea, cranes, containers, bobbing boats (instanced, animated in update)
// Determinism: only ctx.rnd / own seeded hash streams, never Math.random.

const TAU = Math.PI * 2;
// small seeded stream for this file (independent of the world's shared rnd so layout tweaks do not reshuffle it)
function mulb(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// facade paints (Mediterranean / Latin port town) and accents
const PAINT = ['#f2d27a', '#f08a5d', '#e8a0b4', '#8fc9e0', '#a7d18e', '#f5efe0', '#e3734f', '#f3b562', '#d9c2f0', '#6fb7b0', '#ffd9a8', '#f7f2e6', '#c9e4f0', '#f4c2a1'];
const STRIPES = [['#e8433a', '#fff8ec'], ['#1f8a5b', '#fff8ec'], ['#2b62b5', '#fff8ec'], ['#f2b632', '#fff8ec'], ['#d8417a', '#fff8ec'], ['#f07a2a', '#2b62b5']];
const CLOTH = ['#ffffff', '#ff4060', '#ffdc24', '#54c8ff', '#7bea38', '#9064de', '#fe9621', '#f4f0e0', '#2b62b5', '#ff9fc0'];

// index of the ROOFTOPS entry in branches[] (terrain.shape runs before the branch runtime exists)
const ROOF_BI = 2;

export default {
  id: 'town',
  name: 'HARBOR DROP',
  theme: 'town',
  blurb: 'Stair sets, alleys and rooftop gaps through a hillside port town, ending at the docks.',

  course: {
    // yaw = heading at the END of the segment (deg, + = left). Grades are rescaled to totalDrop (about 30 %).
    segments: [
      /* 0 */ { L: 70, yaw: 0, gr: 0.12, hw: 7, cs: 0, z: 0, wall: 5, f: { start: 1, fence: 1 } },                 // chapel lookout
      /* 1 */ { L: 90, yaw: 26, gr: 0.42, hw: 4.5, cs: 0.3, z: 0, wall: 7, f: { tape: 1 } },                         // scrub singletrack
      /* 2 */ { L: 80, yaw: -12, gr: 0.45, hw: 6.5, cs: 0, z: 0, wall: 8, f: { tape: 1 } },
      /* 3 */ { L: 80, yaw: -8, gr: 0.4, hw: 6, cs: 0, z: 0, wall: 6, f: { kick: [[0.85, 0, 'kicker']], tape: 1 } },
      /* 4 */ { L: 100, yaw: 34, gr: 0.46, hw: 5, cs: 0.35, z: 0, wall: 5, f: { tape: 1, drop: [0.8, 2.2] } },       // terrace wall drop
      /* 5 */ { L: 140, yaw: 8, gr: 0.3, hw: 15, cs: 0, z: 0, f: { meadow: 1, kick: [[0.3, 'a', 'hip'], [0.68, 'b', 'kicker']], fence: 1 } }, // olive terraces
      /* 6 */ { L: 90, yaw: -25, gr: 0.48, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: {} },                          // town gate, cobbles
      /* 7 */ { L: 120, yaw: -60, gr: 0.3, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: {} },                          // RUA ALTA traverse
      /* 8 */ { L: 64, yaw: 60, gr: 0.18, hw: 7.5, cs: 0, z: 1, wall: 3, sh: 3, f: { sw: 1, hay: 1 } },            // hairpin
      /* 9 */ { L: 120, yaw: 62, gr: 0.3, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: { sw: 1 } },                    // RUA BAIXA traverse
      /* 10 */ { L: 70, yaw: 5, gr: 0.42, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: {} },
      /* 11 */ { L: 60, yaw: 0, gr: 0.58, hw: 5.5, cs: 0, z: 1, wall: 2.5, sh: 3, f: {} },                         // main stair set
      /* 12 */ { L: 90, yaw: 0, gr: 0.4, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: { kick: [[0.45, 0, 'kicker']] } },
      /* 13 */ { L: 100, yaw: -22, gr: 0.45, hw: 6, cs: 0, z: 1, wall: 2.5, sh: 3, f: {} },
      /* 14 */ { L: 130, yaw: -12, gr: 0.28, hw: 15, cs: 0, z: 2, wall: 4, sh: 3, f: { meadow: 1, kick: [[0.3, 'a', 'kicker'], [0.66, 'b', 'double']] } }, // market plaza
      /* 15 */ { L: 100, yaw: -50, gr: 0.42, hw: 6, cs: 0, z: 2, wall: 2.5, sh: 3, f: {} },                     // market street (awnings)
      /* 16 */ { L: 90, yaw: -72, gr: 0.28, hw: 6.5, cs: 0, z: 2, wall: 2.5, sh: 3, f: { hay: 1 } },
      /* 17 */ { L: 64, yaw: 60, gr: 0.18, hw: 8, cs: 0, z: 2, wall: 3, sh: 3, f: { sw: 1, hay: 1 } },            // banked hairpin (wall ride)
      /* 18 */ { L: 100, yaw: 40, gr: 0.4, hw: 6.5, cs: 0, z: 2, wall: 2.5, sh: 3, f: { kick: [[0.4, 0, 'kicker']] } },
      /* 19 */ { L: 100, yaw: -20, gr: 0.4, hw: 6.5, cs: -0.3, z: 2, wall: 2.5, sh: 3, f: { drop: [0.6, 2.0] } },     // harbour wall drop
      /* 20 */ { L: 100, yaw: -10, gr: 0.44, hw: 7, cs: 0, z: 3, wall: 2.5, sh: 3, f: { kick: [[0.35, 0, 'quarter']] } },
      /* 21 */ { L: 80, yaw: -60, gr: 0.22, hw: 8, cs: 0, z: 3, wall: 3, sh: 4, f: { hay: 1 } },
      /* 22 */ { L: 150, yaw: -70, gr: 0.04, hw: 7, cs: 0, z: 3, wall: 3, sh: 4, f: { kick: [[0.15, 0, 'kicker']] } }, // waterfront
      /* 23 */ { L: 90, yaw: -70, gr: 0.012, hw: 12, cs: 0, z: 3, wall: 5, sh: 4, f: { finish: 1, fence: 1 } },       // docks finish
    ],
    totalDrop: 690,
    finishY: 2.4,
    finishBack: 35,
    kickClear: 60,
    jitter: { yaw: 4, len: 0.06 },
    bank: { gain: 32, max: 0.6 },
  },

  zones: [
    { id: 'lookout', valley: 0.35, palette: { g1: '#b8a85c', g2: '#8f8a48', d1: '#a8744a', d2: '#c49064', r1: '#d4c4a4', r2: '#b29e7e' },
      surface: { trail: 'dirt', ground: 'grass', rock: 'rock' },
      scenery: { mix: { olive: 5, cypress: 3, bush: 3, rock: 1.5 }, line: 0.9, far: 1, sparse: 0.05 } },
    { id: 'oldtown', valley: 0.12, palette: { g1: '#cfbca2', g2: '#bba487', d1: '#8f877e', d2: '#a39a8f', r1: '#cdbb9e', r2: '#ab977a' },
      surface: { trail: 'cobble', ground: 'cobble', rock: 'rock' },
      scenery: { mix: { cypress: 1 }, line: 0, far: 0, sparse: 0 } },
    { id: 'market', valley: 0.1, palette: { g1: '#d6c7ab', g2: '#c2b192', d1: '#56555d', d2: '#66656d', r1: '#cdbb9e', r2: '#ab977a' },
      surface: { trail: 'asphalt', ground: 'concrete', rock: 'rock' },
      scenery: { mix: { palm: 1 }, line: 0, far: 0, sparse: 0 } },
    { id: 'harbour', valley: 0.06, palette: { g1: '#c9c3b6', g2: '#b6b0a3', d1: '#5e5e66', d2: '#6e6e76', r1: '#8f8a82', r2: '#6f6a64' },
      surface: { trail: 'asphalt', ground: 'concrete', rock: 'rock' },
      scenery: { mix: { palm: 1 }, line: 0, far: 0, sparse: 0 } },
  ],
  // Track surface values (race.js v2.5 merges world.surfaces for every non-core name). roll m/s^2, grip m/s^2, slip 1/s, bumpy 0..1.
  surfaces: {
    dirt: { roll: 0.12, grip: 31, slip: 14, color: '#a8744a', dust: '#d2b08a' },
    rock: { roll: 0.18, grip: 26, slip: 11, color: '#cdbb9e', dust: '#e0d4bc' },
    wood: { roll: 0.10, grip: 26, slip: 11, color: '#a8743f', dust: '#d8b48a' },
    grass: { roll: 0.70, grip: 21, slip: 7, color: '#b8a85c', dust: '#d8cc90' },
    water: { roll: 2.50, grip: 12, slip: 3, color: '#1f8fb8', dust: '#e8f8ff' },
    cobble: { roll: 0.22, grip: 26, slip: 11, bumpy: 0.4, color: '#9a9187', dust: '#c9c2b6' },
    asphalt: { roll: 0.07, grip: 33, slip: 15, bumpy: 0, color: '#55545c', dust: '#a2a2a8' },
    concrete: { roll: 0.09, grip: 30, slip: 14, bumpy: 0, color: '#bdb7aa', dust: '#d8d3c8' },
    stairs: { roll: 0.45, grip: 23, slip: 10, bumpy: 1, color: '#d2c6b0', dust: '#e4dccb' },
    roof: { roll: 0.12, grip: 24, slip: 10, bumpy: 0.1, color: '#c4623a', dust: '#e0a080' },
  },
  surfaceNames: { deck: 'wood', ramp: 'concrete' },
  beach: null,

  branches: [
    { id: 'terraces', kind: 'alt', name: 'OLIVE TERRACES', from: [1, 0.15], to: [3, 0.5], lat: -20, shape: 'path', radius: 16,
      path: [[[1, 0.45], -14], [[1, 0.85], -20], [[2, 0.5], -20], [[3, 0.0], -13], [[3, 0.3], -5]], hw: 3.5, wall: 2.5, sh: 3, risk: 0.35 },
    { id: 'saints', kind: 'shortcut', name: 'SAINTS STAIRS', from: [7, 0.55], to: [9, 0.5], hw: 4, wall: 1.6, sh: 2, risk: 0.8, drop: [0.3, 2.2], surface: 'stairs' },
    { id: 'rooftops', kind: 'trick', name: 'ROOFTOPS', from: [10, 0.55], to: [13, 0.5], lat: -27, hw: 4, wall: 1.5, sh: 3, risk: 0.6, radius: 16 },
    { id: 'laundry', kind: 'shortcut', name: 'LAUNDRY ALLEY', from: [15, 0.35], to: [18, 0.15], shape: 'path', radius: 14,
      path: [[[15, 0.65], -9], [[16, 0.35], -22]], hw: 3.2, wall: 1.2, sh: 2, risk: 0.45, drop: [0.55, 2.4], surface: 'cobble' },
    { id: 'cargo', kind: 'trick', name: 'CARGO JUMPS', from: [21, 0.75], to: [23, 0.3], lat: 27, hw: 6, wall: 3, sh: 4, risk: 0.5, surface: 'concrete', ramps: ['kicker', 'double', 'hip', 'quarter'] },
    { id: 'seawall', kind: 'alt', name: 'SEA WALL', from: [22, 0.1], to: [23, 0.5], lat: -15, hw: 3, wall: 2, sh: 3, risk: 0.35, surface: 'concrete' },
  ],

  terrain: {
    noise: 7, detail: 1.1, valleyMax: 260, ridge: 90, aboveStart: 380, belowFinish: -9, peak: { above: 140, full: 260, amount: 0.5 },
    shape(x, z, h, q, qb, ctx) {
      const C = ctx.C, k = q.k, zf = C.ZF[k], d = q.d, sm = ctx.smooth;
      const T = ctx.town || (ctx.town = townPrep(ctx));
      // town streets: no dirt chatter, no kerb lip (smooth paving)
      if (zf > 0.55 && q.over === 0) {
        const hw = C.HW[k], sh = C.SH[k];
        const w = 1 - sm(hw, hw + sh, d);
        if (w > 0) {
          const fb = qb.found ? sm(5, 12, qb.d) : 1;
          const n = ctx.noise;
          const ch = n.n2(x * 0.45, z * 0.45) * 0.07 + n.n2(x * 0.033 + 3, z * 0.033 + 9) * 0.45;
          const lip = 0.4 * sm(hw - 2.2, hw - 0.2, d) * (1 - C.MD[k]);
          h -= w * fb * (ch + lip);
        }
      }
      // ROOFTOPS street: a level building plot each side instead of raw earth banks above the cut.
      // Runs before the branch runtime exists, so the street height is estimated from its constant grade.
      if (qb.found && qb.over === 0 && qb.bi === ROOF_BI) {
        const edge = 4 + 0.4;
        const s0 = ctx.sOf(10, 0.55), s1 = ctx.sOf(13, 0.5);
        const f = Math.min(1, Math.max(0, qb.bt / ((s1 - s0) * 1.14))); // leg length is about 1.14x the main-line span
        const w = sm(edge, edge + 1.5, qb.d) * (1 - sm(edge + 15, edge + 24, qb.d)) * sm(0.06, 0.12, f) * (1 - sm(0.88, 0.94, f)) * sm(ctx.WALL[k] + 1, ctx.WALL[k] + 4, d);
        if (w > 0) {
          const yA = ctx.Y[Math.round(s0)], yB = ctx.Y[Math.round(s1)];
          const target = yA + (yB - yA) * f + 0.5;
          if (h > target) h += (target - h) * w;
        }
      }
      // olive terraces on the lookout hillside: flat steps with stone retaining walls
      if (zf < 0.8) {
        const hw = C.HW[k], sh = C.SH[k];
        let w = sm(hw + sh, hw + sh + 6, d) * (1 - sm(0.45, 0.8, zf)) * (1 - sm(150, 200, d));
        if (qb.found) w *= sm(6, 14, qb.d);
        if (q.over < 0) w *= 1 - sm(0, 20, -q.over);
        if (w > 0) {
          const st = 2.6, f = h / st, fi = Math.floor(f), fr = f - fi;
          const ht = (fi + sm(0.8, 1.0, fr)) * st;
          h += (ht - h) * w;
        }
      }
      // harbour: flat dockyard off the trail, sea beyond the quay
      if (zf > 2.3) {
        const hw = C.HW[k];
        const yk = C.Y[k];
        const wf = sm(2.3, 2.8, zf) * sm(hw, hw + 4, d) * (1 - sm(35, 75, d));
        h += (yk + 0.25 - h) * wf;
        if (q.s > T.seaS0) {
          const qe = T.quayLat(q.s);
          const fade = sm(T.seaS0, T.seaS0 + 14, q.s);
          if (q.lat < -qe) h += (-4.5 - h) * sm(qe, qe + 1.2, -q.lat) * fade;
        }
        if (q.over > 0) h += (-4.5 - h) * sm(5, 6.5, q.over);
      }
      return h;
    },
    // town: paving near the streets, gardens and dry scrub between the houses further out
    color(x, z, h, ny, c, q, ctx) {
      const C = ctx.C, k = q.k, zf = C.ZF[k];
      if (zf < 0.55 || zf > 2.55 || h < 0.5) return;
      const w = ctx.smooth(C.WALL[k] + 3, C.WALL[k] + 22, q.d) * ctx.smooth(0.55, 0.9, zf) * (1 - ctx.smooth(2.3, 2.55, zf));
      if (w <= 0 || ctx.inBranchCorridor(x, z, 2)) return;
      const n = ctx.noise.n2(x * 0.08, z * 0.08);
      const TS = ctx.townScrub || (ctx.townScrub = [ctx.col('#8c9852'), ctx.col('#b0a868'), ctx.col('#000000')]);
      const g = TS[2].copy(TS[0]).lerp(TS[1], 0.5 + 0.5 * n);
      c.lerp(g, w * 0.85 * (ny > 0.75 ? 1 : 0.4));
    },
  },

  sky: {
    horizon: '#f6e6cf', zenith: '#3b78c9', below: '#2a8fb8', background: '#d6dfdf',
    fog: { color: '#cbd8dc', near: 260, far: 2400 },
    sun: { dir: [0.5, 0.5, 0.62], color: '#ffd8a0', intensity: 2.75 },
    hemi: { sky: '#ffe6c8', ground: '#8a6a4c', intensity: 1.2 },
    exposure: 1.05,
    clouds: true,
    ring: { top: '#a48aa0', mid: '#c4a49a', bot: '#ecd0ae', snow: '#f6efe6', snowLine: 330, gap: true },
  },

  water: { level: 0, surface: 'water', color: '#1784b4', specular: '#fff2d8', shininess: 110, opacity: 0.95, lagoon: null, shore: false },
  colors: { sand: '#d9cdb4', wetSand: '#9a907e', foam: '#f4fbff', peak: '#efe6d8' },

  scenery: {
    kinds: {
      cypress: {
        geo: ({ THREE, paint, merge }) => merge([
          paint(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 5, 1, true).translate(0, 0.6, 0), '#5a4430'),
          paint(new THREE.ConeGeometry(0.95, 6.8, 7, 1, true).translate(0, 4.2, 0), '#2a5428'),
          paint(new THREE.ConeGeometry(0.62, 3.2, 7, 1, true).translate(0, 6.6, 0), '#356a31'),
        ]),
        mat: 'veg', r: 0.35, collider: 'tree', line: [0.9, 0.5], far: [1.0, 0.6], branch: [0.9, 0.3], prep: clearRunoff,
      },
      olive: {
        geo: ({ THREE, paint, merge, jitterGeo }) => merge([
          paint(new THREE.CylinderGeometry(0.14, 0.24, 1.6, 5, 1, true).translate(0, 0.8, 0), '#6a5a44'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(1.3, 0), 0.45, 7).scale(1.2, 0.75, 1.1).translate(0, 2.2, 0), '#7f9159'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(0.9, 0), 0.45, 9).translate(0.8, 2.5, 0.4), '#98a96e'),
          paint(jitterGeo(new THREE.IcosahedronGeometry(0.8, 0), 0.45, 11).translate(-0.7, 2.0, -0.5), '#6f824e'),
        ]),
        mat: 'veg', r: 0.4, collider: 'tree', line: [0.8, 0.5], far: [0.9, 0.5], branch: [0.8, 0.3], prep: clearRunoff,
      },
    },
    lineMul: (zf, k, ctx) => (zf > 0.55 ? 0 : 1),
    farMul: (zf) => (zf > 0.55 ? 0 : 1),
    branchCount: (br, zf, ctx) => (zf > 0.55 ? 0 : (ctx.rnd() < 0.7 ? 2 : 1)),
  },

  dressing: {
    fence: { post: ['#f4efe4', '#e6dfd0'], rail: '#2c6f8a' },
    bale: { body: '#2f6fd6', band: '#fff8ec' }, // blue crash pads on the berms
    startArchS: 14,
    tents: [
      { s: 24, side: -1, pad: 4, color: '#ff4060' },
      { s: 36, side: 1, pad: 4, color: '#ffdc24' },
      { at: 'finish', s: -22, side: 1, pad: 3, color: '#54ffef' },
      { at: 'finish', s: 8, side: 1, pad: 3, color: '#ff4060' },
    ],
    startFlags: { count: 6, s0: 6, step: 9 },
    finishFlags: { count: 8, ds0: -60, step: 10 },
  },

  crowd: { start: 30, finish: 40, ramp: 0, branchRamp: 0, hay: 0, canyon: 0, bridge: 0, meadow: 0 },

  hooks: {
    setup(ctx) { townSetup(ctx); },
    props(ctx) { townProps(ctx); },
    update(dt, t, focus, ctx) {
      const B = ctx.town && ctx.town.boats;
      if (!B) return;
      for (const b of B.list) {
        const y = Math.sin(t * b.f + b.ph) * 0.18, rz = Math.sin(t * b.f * 0.8 + b.ph) * 0.05, rx = Math.sin(t * b.f * 0.6 + b.ph * 2) * 0.03;
        B.E.set(rx, b.ry, rz, 'YXZ');
        B.M.compose(B.V.set(b.x, b.y + y, b.z), B.Q.setFromEuler(B.E), B.S.set(b.s, b.s, b.s));
        b.mesh.setMatrixAt(b.i, B.M);
      }
      for (const m of B.meshes) m.instanceMatrix.needsUpdate = true;
    },
    // the market plaza is tiled paving (concrete grip), not asphalt
    surface(x, z, name, q, ctx) {
      if (name === 'asphalt' && q.s > ctx.sOf(14, 0) && q.s < ctx.sOf(15, 0)) return 'concrete';
      return name;
    },
    // the harbour basin is out of bounds (falling off the quay)
    outOfBounds(x, z, c, oob, ctx) {
      const T = ctx.town;
      if (T && c.s > T.seaS0 - 30 && ctx.groundAt(x, z) < 0.8) return true;
      // the scrub hillside above town is open: running wide (e.g. off the OLIVE TERRACES rejoin) is not a wipeout
      if (oob && c.branch == null && c.k != null && ctx.ZF[c.k] < 0.5 && c.d != null && c.d < ctx.WALL[c.k] + 18 && c.over === 0) return false;
      return !!oob;
    },
  },
};

// ================================================================================================ shared prep
// lazily created on first use (terrain.shape runs before hooks.setup)
// the singletrack in the scrub: CPUs cut the bends, so keep a clear run-off strip beside it (no tree / rock colliders)


function inRunoff(x, z, ctx) {
  const _LR = inRunoff.q || (inRunoff.q = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 });
  ctx.locate(x, z, _LR);
  if (_LR.over !== 0 || _LR.s > ctx.sOf(5, 0.95) || _LR.s < 20) return false;
  // the OLIVE TERRACES rejoin: keep the whole wedge between the two lines open
  if (_LR.s > ctx.sOf(2, 0.4) && _LR.s < ctx.sOf(3, 0.75) && _LR.d < ctx.HW[_LR.k] + 18) return true;
  return _LR.d < ctx.HW[_LR.k] + 8 && !ctx.inBranchCorridor(x, z, 0.5);
}
function clearRunoff(it, ctx) { if (inRunoff(it.x, it.z, ctx)) { it.s = 0.001; it.y -= 30; } }
function townPrep(ctx) {
  const { sOf, HW, smooth } = ctx;
  const seaS0 = sOf(21, 0.62);
  return {
    seaS0,
    // quay edge: metres left of the centreline where the water starts
    quayLat: (s) => { const k = Math.max(0, Math.min(HW.length - 1, Math.floor(s))); return HW[k] + 13 - 2 * smooth(sOf(23, 0), sOf(23, 0.4), s) + 6 * smooth(sOf(23, 0.0), sOf(23, 0.3), s); },
  };
}

// ================================================================================================ setup (physics)
function townSetup(ctx) {
  const T = ctx.town || (ctx.town = townPrep(ctx));
  const { sOf, mainY, mainPt, branchById, branchFrame, smooth, clamp } = ctx;

  // ---- main stair set (segment 11): flat treads, P m deep, exact heights via a trail overlay
  {
    const P = 0.5;
    const a = sOf(11, 0.06), b = sOf(11, 0.94);
    const n = Math.floor((b - a) / P);
    const to = a + n * P;
    const hw = ctx.HW[Math.round(a)] + 0.2;
    const dy = (t) => { const i = Math.floor(t / P); const v = mainY(a + i * P) - mainY(a + t); return v > 0 ? v : 0; };
    ctx.addTrailOverlay({ from: a, to, halfWidth: hw, surface: 'stairs', dy: (t) => dy(t) });
    T.mainStairs = { a, to, P, hw, dy };
  }
  // ---- SAINTS STAIRS shortcut: two stair flights either side of its wall drop
  {
    const br = branchById.saints, F = {};
    const by = (bt) => branchFrame(br, bt, F).by;
    const P = 0.5, flights = [];
    const dropBt = br.drop[0] * (br.n - 1);
    for (const [a0, b0] of [[br.sepBt + 2, dropBt - 9], [dropBt + 4, br.sepEnd - 4]]) {
      if (b0 - a0 < 6) continue;
      const n = Math.floor((b0 - a0) / P), to = a0 + n * P;
      const dy = (t) => { const i = Math.floor(t / P); const v = by(a0 + i * P) - by(a0 + t); return v > 0 ? v : 0; };
      ctx.addTrailOverlay({ branch: 'saints', from: a0, to, halfWidth: br.hw + 0.2, surface: 'stairs', dy: (t) => dy(t) });
      flights.push({ a: a0, to, P, dy });
    }
    T.saintsStairs = flights;
  }
  // ---- ROOFTOPS trick line: a loading ramp up, four roofs with gaps between, a landing ramp down
  {
    const br = branchById.rooftops, F = {};
    // longest straight run of the branch
    let best = [0, 0];
    const yawAt = (bt) => branchFrame(br, bt, F).yaw;
    for (let a = 0; a < br.n - 1; a++) {
      const y0 = yawAt(a); let b = a;
      while (b + 1 < br.n && Math.abs(yawAt(b + 1) - y0) < 0.03) b++;
      if (b - a > best[1] - best[0]) best = [a, b];
      a = Math.max(a, b - 1);
    }
    const R = 4.4, ROOF = 16, GAP = 6, RAMP = 22, LAND = 18, LIP = 0.35, half = 4.6;
    const total = RAMP + 4 * ROOF + 4 * GAP + LAND;
    const e0 = clamp(best[0] + (best[1] - best[0] - total) / 2, best[0], best[1]);
    const line = (bt) => branchFrame(br, bt, F).by;
    const LBq = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
    const bi = ctx.branches.indexOf(br);
    const onBr = (x, z) => { ctx.locateB(x, z, LBq); return LBq.found && LBq.bi === bi && LBq.over === 0; };
    const roofs = [];
    const lipF = (bt, r) => LIP * smooth(r.b - 3, r.b - 0.2, bt);
    const bbox = (a, b, hh) => {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let bt = a; bt <= b + 0.01; bt += 1) { branchFrame(br, bt, F); x0 = Math.min(x0, F.x); x1 = Math.max(x1, F.x); z0 = Math.min(z0, F.z); z1 = Math.max(z1, F.z); }
      return { x0: x0 - hh - 1, x1: x1 + hh + 1, z0: z0 - hh - 1, z1: z1 + hh + 1 };
    };
    // loading ramp (wood): smooth rise from the street to roof level
    const ra = e0, rb = e0 + RAMP;
    ctx.addDeck({ ...bbox(ra, rb, 3.4), surface: 'wood', height: (x, z) => {
      if (!onBr(x, z) || LBq.bt < ra || LBq.bt > rb || Math.abs(LBq.perp) > 3.3) return NaN;
      return line(LBq.bt) + R * smooth(ra, rb, LBq.bt);
    } });
    for (let i = 0; i < 4; i++) {
      const a = rb + i * (ROOF + GAP), b = a + ROOF, r = { a, b };
      roofs.push(r);
      ctx.addDeck({ ...bbox(a, b, half), surface: 'roof', height: (x, z) => {
        if (!onBr(x, z) || LBq.bt < a || LBq.bt > b || Math.abs(LBq.perp) > half) return NaN;
        return line(LBq.bt) + R + lipF(LBq.bt, r);
      } });
      // launch marker at the roof edge (listed in world.jumps as a 'gap')
      branchFrame(br, b, F);
      const j = ctx.addJump({ x: F.x, z: F.z, yaw: F.yaw, s: br.fromS + (br.toS - br.fromS) * b / br.length, branch: 'rooftops', lip: LIP, len: 3, width: 8, clear: 24 });
      j.kind = 'gap';
      j.gap = GAP;
      // parapet walls along both roof edges
      for (const sd of [-1, 1]) {
        const p0 = branchFrame(br, a + 0.3, {}), p1 = branchFrame(br, b - 0.3, {});
        const o = (half - 0.05) * sd;
        ctx.addWall(p0.x + Math.cos(p0.yaw) * o, p0.z - Math.sin(p0.yaw) * o, p1.x + Math.cos(p1.yaw) * o, p1.z - Math.sin(p1.yaw) * o, 0.3, 'wall');
      }
    }
    // landing ramp down to the street
    const la = rb + 4 * (ROOF + GAP), lb = la + LAND;
    ctx.addDeck({ ...bbox(la, lb, 3.6), surface: 'wood', height: (x, z) => {
      if (!onBr(x, z) || LBq.bt < la || LBq.bt > lb || Math.abs(LBq.perp) > 3.5) return NaN;
      return line(LBq.bt) + (R - 0.4) * (1 - smooth(la, lb, LBq.bt));
    } });
    T.roofs = { br, R, ROOF, GAP, half, LIP, roofs, ra, rb, la, lb, line, lipF };
  }
}

// ================================================================================================ props (visuals)
function townProps(ctx) {
  const { THREE, col, paint, merge, placed, smooth, clamp, lerp, sOf, mainPt, mainY, groundAt, branchById, branchFrame, X, Z, YAW, HW, WALL, ZF, N, finishS } = ctx;
  const T = ctx.town;
  const R = mulb(ctx.seed * 7717 + 3);
  const LASTK = N - 2;
  const LQ = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  const LBq = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  // drop the scenery colliders in the singletrack run-off (olive/cypress there are hidden by their prep; bushes are soft)
  for (let i = ctx.colliders.length - 1; i >= 0; i--) { const c = ctx.colliders[i]; if ((c.kind === 'tree' || c.kind === 'bush' || c.kind === 'rock') && inRunoff(c.x, c.z, ctx)) ctx.colliders.splice(i, 1); }
  const F = {};
  const pick = (a) => a[Math.floor(R() * a.length) % a.length];

  // ---------------------------------------------------------------- textures
  const canvasTex = (w, h, draw, srgb = true) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  // window cell (3.2 m x 3.1 m): R plaster shade / glass shade, G window mask, B shutter mask
  const winTex = canvasTex(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data, r = mulb(91);
    const nz = new Float32Array(16 * 16); for (let i = 0; i < nz.length; i++) nz[i] = r();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = 1 - y / h; // v up
      const n = nz[(Math.floor(y / 8) % 16) * 16 + (Math.floor(x / 8) % 16)];
      let R0 = 0.82 + 0.18 * n, G0 = 0, B0 = 0;
      const inWinY = v > 0.3 && v < 0.78;
      if (inWinY && u > 0.37 && u < 0.63) {
        G0 = 1; R0 = 0.2 + 0.6 * (v - 0.3) + (Math.abs(u - 0.5) < 0.012 || Math.abs(v - 0.6) < 0.012 ? 0.9 : 0);
        if (u < 0.385 || u > 0.615 || v > 0.765 || v < 0.315) { G0 = 0; R0 = 1; } // white frame
      } else if (inWinY && ((u > 0.24 && u < 0.37) || (u > 0.63 && u < 0.76))) {
        B0 = 1; R0 = 0.75 + 0.25 * ((Math.floor(v * 40) % 2));
      } else if (v > 0.26 && v < 0.3 && u > 0.22 && u < 0.78) R0 = 0.62; // sill
      else if (v < 0.04) R0 = 0.7; // floor band
      d[(y * w + x) * 4] = R0 * 255; d[(y * w + x) * 4 + 1] = G0 * 255; d[(y * w + x) * 4 + 2] = B0 * 255; d[(y * w + x) * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
  const cobbleTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5d5750'; g.fillRect(0, 0, w, h);
    const r = mulb(17), rows = 8, cols = 8, cw = w / cols, rh = h / rows;
    for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
      const x = (i + (j % 2) * 0.5) * cw, y = j * rh;
      const t = r(); const c = t < 0.33 ? [150, 142, 132] : t < 0.66 ? [172, 162, 148] : [128, 122, 116];
      const k = 0.85 + r() * 0.3;
      g.fillStyle = `rgb(${c[0] * k | 0},${c[1] * k | 0},${c[2] * k | 0})`;
      g.beginPath(); g.roundRect(x + 2, y + 2, cw - 4, rh - 4, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.roundRect(x + 4, y + 3, cw - 10, rh * 0.35, 5); g.fill();
    }
  });
  const tileTex = canvasTex(256, 256, (g, w, h) => {
    const r = mulb(23), n = 4, c = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = 0.92 + r() * 0.12, base = (i + j) % 2 ? [226, 205, 170] : [204, 132, 98];
      g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; g.fillRect(i * c, j * c, c, c);
    }
    g.strokeStyle = 'rgba(90,70,55,0.55)'; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * c, 0); g.lineTo(i * c, h); g.stroke(); g.beginPath(); g.moveTo(0, i * c); g.lineTo(w, i * c); g.stroke(); }
  });
  const asphaltTex = canvasTex(256, 512, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data, r = mulb(29);
    for (let i = 0; i < w * h; i++) { const v = 78 + r() * 26; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v + 6; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    g.fillStyle = '#ece8dc'; g.fillRect(w * 0.035, 0, w * 0.02, h); g.fillRect(w * 0.945, 0, w * 0.02, h);
    g.fillStyle = '#f2c230'; g.fillRect(w * 0.49, 0, w * 0.02, h * 0.45);
    g.fillStyle = 'rgba(40,40,46,0.35)'; g.fillRect(w * 0.2, 0, w * 0.1, h); g.fillRect(w * 0.7, 0, w * 0.1, h);
  });
  const concreteTex = canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data, r = mulb(31);
    for (let i = 0; i < w * h; i++) { const v = 178 + r() * 20; d[i * 4] = v; d[i * 4 + 1] = v - 3; d[i * 4 + 2] = v - 10; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(90,85,78,0.6)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
    g.fillStyle = 'rgba(60,55,50,0.18)'; g.beginPath(); g.ellipse(w * 0.3, h * 0.6, 30, 18, 0.4, 0, TAU); g.fill();
  });
  const stripMat = (map) => new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const MAT = { cobble: stripMat(cobbleTex), tile: stripMat(tileTex), asphalt: stripMat(asphaltTex), concrete: stripMat(concreteTex) };
  const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  // building material: instance colour tints the walls only (aWall), windows/shutters from winTex in metres
  function bldMaterial(merged) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: merged ? THREE.DoubleSide : THREE.FrontSide });
    if (merged) m.defines = { MERGED_BLD: 1 };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWin = { value: winTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWall; attribute vec2 aWinUv; varying float vWall; varying vec2 vWin; varying vec3 vShut;')
        .replace('#include <color_vertex>', `#include <color_vertex>
          #if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR)
            vColor.xyz = mix(color.xyz, color.xyz * instanceColor.xyz, aWall);
          #endif`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            float hid = 0.0;
            #ifdef MERGED_BLD
              vWin = aWinUv;
              hid = floor(aWinUv.x * 0.05) + floor(position.x * 0.1);
            #else
              vec3 sc = vec3(1.0);
              #ifdef USE_INSTANCING
                sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
                hid = float(gl_InstanceID);
              #endif
              vec3 lp = position * sc;
              vWin = vec2(dot(lp.xz, vec2(-objectNormal.z, objectNormal.x)) + 1.6, lp.y);
            #endif
            vWall = aWall;
            float hs = fract(sin(hid * 12.9898 + 4.1) * 43758.5453);
            vShut = hs < 0.3 ? vec3(0.03, 0.2, 0.1) : hs < 0.55 ? vec3(0.02, 0.1, 0.33) : hs < 0.75 ? vec3(0.01, 0.25, 0.25) : hs < 0.9 ? vec3(0.19, 0.07, 0.02) : vec3(0.4, 0.04, 0.03);
          }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uWin; varying float vWall; varying vec2 vWin; varying vec3 vShut;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vWall > 0.5) {
            vec4 w = texture2D(uWin, vWin * vec2(0.3125, 0.3226));
            vec3 c = diffuseColor.rgb * (0.72 + 0.28 * w.r);
            c = mix(c, vShut * (0.7 + 0.45 * w.r), w.b);
            c = mix(c, vec3(0.035, 0.045, 0.07) + vec3(0.12, 0.14, 0.18) * w.r, w.g);
            diffuseColor.rgb = c;
          }`);
    };
    return m;
  }
  const bldMatI = bldMaterial(false), bldMatM = bldMaterial(true);

  // ---------------------------------------------------------------- simple non-indexed mesh builder
  function MB() { return { p: [], c: [], w: [], uv: [] }; }
  const tmpC = new THREE.Color();
  function tri(mb, a, b, c, colr, wall = 0, uva, uvb, uvc) {
    mb.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { mb.c.push(colr.r, colr.g, colr.b); mb.w.push(wall); }
    if (uva) mb.uv.push(...uva, ...uvb, ...uvc); else mb.uv.push(0, 0, 0, 0, 0, 0);
  }
  function quad(mb, a, b, c, d, colr, wall = 0, uv) {
    if (uv) { tri(mb, a, b, c, colr, wall, uv[0], uv[1], uv[2]); tri(mb, a, c, d, colr, wall, uv[0], uv[2], uv[3]); }
    else { tri(mb, a, b, c, colr, wall); tri(mb, a, c, d, colr, wall); }
  }
  function box(mb, cx, cy, cz, sx, sy, sz, ry, colr, rx = 0) {
    const g = placed(new THREE.BoxGeometry(sx, sy, sz), cx, cy, cz, ry, 1, 1, 1, rx).toNonIndexed();
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) tri(mb, [p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]], colr);
  }
  function mbMesh(mb, mat, { cast = true, receive = true, cull = true, bld = false } = {}) {
    if (!mb.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(mb.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(mb.c, 3));
    if (bld) { g.setAttribute('aWall', new THREE.Float32BufferAttribute(mb.w, 1)); g.setAttribute('aWinUv', new THREE.Float32BufferAttribute(mb.uv, 2)); }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast; m.receiveShadow = receive;
    ctx.add(m, cull);
    return m;
  }
  const C = (hex) => col(hex);

  // ---------------------------------------------------------------- occupancy grid (keeps buildings apart)
  const OCC = new Set();
  const ok = (x, z) => (Math.round(x / 2) * 100003 + Math.round(z / 2));
  const rectSamples = (cx, cz, yaw, W, D, fn) => {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let u = -W / 2; u <= W / 2 + 0.01; u += Math.min(1.8, W / 2)) for (let v = -D / 2; v <= D / 2 + 0.01; v += Math.min(1.8, D / 2)) if (fn(cx + fx * u + rx * v, cz + fz * u + rz * v) === false) return false;
    return true;
  };
  const occFree = (cx, cz, yaw, W, D) => rectSamples(cx, cz, yaw, W, D, (x, z) => !OCC.has(ok(x, z)));
  const occMark = (cx, cz, yaw, W, D) => rectSamples(cx, cz, yaw, W, D, (x, z) => { OCC.add(ok(x, z)); });
  const corners = (cx, cz, yaw, W, D) => {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + fx * a * W / 2 + rx * b * D / 2, cz + fz * a * W / 2 + rz * b * D / 2]);
  };
  // no building may stand on any trail corridor (main or branch)
  const clearOfTrails = (x, z, padMain, padB) => {
    ctx.locate(x, z, LQ);
    if (LQ.over === 0 && LQ.d < WALL[LQ.k] + padMain) return false;
    if (LQ.over !== 0 && LQ.d < HW[LQ.k] + 6) return false;
    if (ctx.inBranchCorridor(x, z, padB)) return false;
    return true;
  };
  // exclusion circles (finish dock, gate pillars, sign spots)
  const EXCL = [];
  const excluded = (x, z) => EXCL.some((e) => (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r);

  // ---------------------------------------------------------------- buildings
  const houses = { hip: [], flat: [] };
  const facadeWalls = [];
  function addHouse(cx, cz, yaw, W, D, storeys, s0, paintHex, kind) {
    const cs = corners(cx, cz, yaw, W, D);
    let lo = Infinity, hi = -Infinity;
    for (const [x, z] of cs) { const g = groundAt(x, z); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const gC = groundAt(cx, cz); lo = Math.min(lo, gC); hi = Math.max(hi, gC);
    const y0 = lo - 0.8, H = hi - y0 + storeys * 3.1;
    const it = { x: cx, y: y0, z: cz, ry: yaw, s: 1, sx: D, sy: H, sz: W, s0, c: C(paintHex) };
    (kind || (R() < 0.6 ? 'hip' : 'flat')) === 'hip' ? houses.hip.push(it) : houses.flat.push(it);
    occMark(cx, cz, yaw, W, D);
    return { it, lo, hi, top: y0 + H };
  }
  // a row of buildings along a trail: frameFn(t) -> {x, z, yaw}; facade at lateral `fl(t)` on `side`
  const rows = []; // records for awnings / laundry: { t, side, x, z, yaw, W, gFront, trail }
  function facadeRow(trail, frameFn, t0, t1, side, fl, opts = {}) {
    let t = t0;
    while (t < t1 - 4) {
      const W = (opts.wMin || 6) + R() * (opts.wVar || 6), D = (opts.dMin || 8) + R() * (opts.dVar || 6);
      const tm = t + W / 2;
      const f = frameFn(tm);
      const lat = side * (fl(tm) + D / 2);
      const rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
      const cx = f.x + rx * lat, cz = f.z + rz * lat;
      const cs = corners(cx, cz, f.yaw, W, D);
      let good = occFree(cx, cz, f.yaw, W, D) && !excluded(cx, cz) && groundAt(cx, cz) > 1.2;
      if (good) for (const [x, z] of [...cs, [cx, cz]]) if (!clearOfTrails(x, z, -0.1, 0.0)) { good = false; break; }
      if (good && opts.check && !opts.check(cx, cz, tm)) good = false;
      if (good) {
        const storeys = (opts.sMin || 2) + Math.floor(R() * (opts.sVar || 3));
        const hs = addHouse(cx, cz, f.yaw, W, D, storeys, opts.s0 ? opts.s0(tm) : tm, pick(PAINT));
        // facade wall collider chain (just inside the front face)
        const fo = side * (fl(tm) + 0.45);
        const fa = frameFn(t + 0.3), fb = frameFn(t + W - 0.3);
        const ax = fa.x + Math.cos(fa.yaw) * fo, az = fa.z - Math.sin(fa.yaw) * fo, bx = fb.x + Math.cos(fb.yaw) * fo, bz = fb.z - Math.sin(fb.yaw) * fo;
        if (opts.walls !== false) facadeWalls.push([ax, az, bx, bz]);
        rows.push({ trail, t: tm, t0: t, W, side, yaw: f.yaw, fx: f.x + rx * side * fl(tm), fz: f.z + rz * side * fl(tm), gFront: groundAt(f.x + rx * side * fl(tm), f.z + rz * side * fl(tm)), top: hs.top });
        t += W + (R() < 0.18 ? 2.5 + R() * 3 : 0.15);
      } else t += 2.5;
    }
  }
  const mainFrame = (s) => { const [x, z, yaw] = mainPt(clamp(s, 0, N - 1.001)); return { x, z, yaw }; };
  const wallAt = (s) => WALL[clamp(Math.floor(s), 0, LASTK)];

  // exclusions: finish dock open, branch sign spots on the branch side
  { const [fx, fz] = mainPt(finishS); EXCL.push({ x: fx, z: fz, r: 55 }); }
  for (const br of ctx.branches) {
    for (let back = 18; back <= 62; back += 8) { const [x, z] = ctx.mainOff(br.fromS - back, br.side * (HW[clamp(Math.floor(br.fromS - back), 0, LASTK)] + 2.6)); EXCL.push({ x, z, r: 4 }); }
  }
  // town gate (stone arch over the street at the top of the old town)
  const gateS = sOf(6, 0.1);
  { for (const sd of [-1, 1]) { const [x, z] = ctx.mainOff(gateS, sd * (HW[Math.floor(gateS)] + 1.1)); EXCL.push({ x, z, r: 3 }); } }

  // rooftop line buildings first (custom sloped prisms with roof slabs)
  const bm = MB(), deco = MB(), roofMB = MB();
  {
    const RT = T.roofs, br = RT.br;
    const fr = (bt) => branchFrame(br, bt, {});
    const prismWalls = (a, b, half, topFn, paintHex) => {
      // corners along the branch at bt a/b, lateral +-half; walls from y0 up to topFn(bt)
      const P0 = fr(a), P1 = fr(b);
      const cp = (P, sd) => [P.x + Math.cos(P.yaw) * half * sd, P.z - Math.sin(P.yaw) * half * sd];
      const c00 = cp(P0, -1), c01 = cp(P0, 1), c10 = cp(P1, -1), c11 = cp(P1, 1);
      let lo = Infinity; for (const c of [c00, c01, c10, c11]) lo = Math.min(lo, groundAt(c[0], c[1]));
      const y0 = lo - 1.0, ta = topFn(a), tb = topFn(b), pc = C(paintHex);
      const L = b - a, Wd = half * 2;
      const wq = (p, q, tp, tq, u0, u1) => quad(bm, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], tq, q[1]], [p[0], tp, p[1]], pc, 1, [[u0, 0], [u1, 0], [u1, tq - y0], [u0, tp - y0]]);
      wq(c00, c10, ta, tb, 0, L); wq(c01, c11, ta, tb, 0, L); wq(c00, c01, ta, ta, 0, Wd); wq(c10, c11, tb, tb, 0, Wd);
      occMark((P0.x + P1.x) / 2, (P0.z + P1.z) / 2, P0.yaw, L, Wd);
    };
    const slab = (a, b, half, topFn, colFn, step = 0.5) => {
      for (let bt = a; bt < b - 1e-6; bt += step) {
        const b2 = Math.min(b, bt + step), P = fr(bt), Q = fr(b2);
        const ya = topFn(bt) + 0.03, yb = topFn(b2) + 0.03;
        const pl = [P.x - Math.cos(P.yaw) * half, ya, P.z + Math.sin(P.yaw) * half], pr = [P.x + Math.cos(P.yaw) * half, ya, P.z - Math.sin(P.yaw) * half];
        const ql = [Q.x - Math.cos(Q.yaw) * half, yb, Q.z + Math.sin(Q.yaw) * half], qr = [Q.x + Math.cos(Q.yaw) * half, yb, Q.z - Math.sin(Q.yaw) * half];
        quad(roofMB, pl, pr, qr, ql, colFn(bt));
      }
    };
    const tileA = C('#c4623a'), tileB = C('#b2532e'), woodA = C('#a8743f'), woodB = C('#8e6036'), lipC = C('#ffdc24');
    // loading ramp (wood) with side fascia
    const rampTop = (bt) => RT.line(bt) + RT.R * smooth(RT.ra, RT.rb, bt);
    slab(RT.ra, RT.rb, 3.3, rampTop, (bt) => (Math.floor(bt * 2) % 2 ? woodA : woodB));
    prismWalls(RT.ra + RT.ROOF * 0.25, RT.rb, 3.3, (bt) => rampTop(bt) - 0.05, '#8e6036');
    RT.roofs.forEach((r, i) => {
      const top = (bt) => RT.line(bt) + RT.R + RT.lipF(bt, r);
      slab(r.a, r.b, RT.half, top, (bt) => (bt > r.b - 0.6 ? lipC : Math.floor(bt * 2) % 2 ? tileA : tileB));
      prismWalls(r.a, r.b, RT.half, (bt) => top(bt) - 0.02, pick(PAINT));
      // parapets
      for (const sd of [-1, 1]) for (let bt = r.a; bt < r.b - 0.01; bt += 2) {
        const P = fr(bt + 1), y = top(bt + 1), pitch = Math.atan(top(bt + 2) - top(bt));
        box(deco, P.x + Math.cos(P.yaw) * RT.half * sd, y + 0.25, P.z - Math.sin(P.yaw) * RT.half * sd, 0.3, 0.55, 2.1, P.yaw, C('#efe6d6'), -pitch);
      }
      // potted plants / water tank as roof clutter near the downhill corners (outside the riding width)
      const P = fr(r.a + 3); box(deco, P.x + Math.cos(P.yaw) * (RT.half + 0.6), top(r.a + 3) - 0.6, P.z - Math.sin(P.yaw) * (RT.half + 0.6), 0.9, 1.6, 0.9, P.yaw, C('#2f7d5b'));
    });
    const landTop = (bt) => RT.line(bt) + (RT.R - 0.4) * (1 - smooth(RT.la, RT.lb, bt));
    slab(RT.la, RT.lb, 3.5, landTop, (bt) => (Math.floor(bt * 2) % 2 ? woodA : woodB));
    prismWalls(RT.la, RT.lb - 4, 3.5, (bt) => landTop(bt) - 0.05, '#8e6036');
  }

  // main line facades through the town (zones 1..3), both sides
  const townS0 = sOf(6, 0.02), townS1 = N - 2;
  const zOpts = (s) => {
    const zf = ZF[clamp(Math.floor(s), 0, LASTK)];
    return zf < 1.5 ? { sMin: 3, sVar: 2 } : zf < 2.5 ? { sMin: 3, sVar: 3 } : { sMin: 2, sVar: 3, wMin: 9, wVar: 8, dMin: 10 };
  };
  for (const side of [-1, 1]) {
    // run in pieces so the storey mix follows the zone
    for (let s = townS0; s < townS1; s += 120) {
      const o = zOpts(s + 60);
      facadeRow('main', mainFrame, s, Math.min(townS1, s + 120), side, (t) => wallAt(t) + 0.9, o);
    }
  }
  // branch alleys: facades along shortcut / alt corridors in town
  for (const id of ['saints', 'laundry', 'cargo', 'rooftops']) {
    const br = branchById[id];
    const fl = () => br.hw + br.wall + (id === 'rooftops' ? 0.8 : 0.3);
    const frameFn = (bt) => { branchFrame(br, clamp(bt, 0, br.length), F); return { x: F.x, z: F.z, yaw: F.yaw }; };
    const s0 = (bt) => br.fromS + (br.toS - br.fromS) * bt / br.length;
    const o = id === 'cargo' ? { sMin: 2, sVar: 2, wMin: 12, wVar: 8, dMin: 12, dVar: 6 } : id === 'rooftops' ? { sMin: 2, sVar: 2 } : { sMin: 2, sVar: 3 };
    for (const side of id === 'cargo' ? [br.side] : [-1, 1]) facadeRow(id, frameFn, br.sepBt + 1, br.sepEnd - 1, side, fl, { ...o, s0, walls: id !== 'rooftops' || undefined });
  }
  // facade colliders
  for (const [ax, az, bx, bz] of facadeWalls) ctx.addWall(ax, az, bx, bz, 0.5, 'wall');

  // far town: fill the hillside around the town streets with houses (no colliders)
  const farTrees = [];
  {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let s = Math.floor(sOf(5, 0.6)); s < N; s += 5) { x0 = Math.min(x0, X[s]); x1 = Math.max(x1, X[s]); z0 = Math.min(z0, Z[s]); z1 = Math.max(z1, Z[s]); }
    const G = 11;
    for (let gz = z0 - 200; gz < z1 + 200; gz += G) for (let gx = x0 - 200; gx < x1 + 200; gx += G) {
      const x = gx + (R() - 0.5) * 5, z = gz + (R() - 0.5) * 5;
      const r0 = R();
      ctx.locate(x, z, LQ);
      if (LQ.over !== 0) continue;
      const k = LQ.k, zf = ZF[k];
      if (zf < 0.62 || LQ.d > 215 || LQ.d < WALL[k] + 15) continue;
      if (r0 < 0.12) { if (LQ.d > WALL[k] + 6 && !ctx.inBranchCorridor(x, z, 4) && groundAt(x, z) > 2.5 && occFree(x, z, 0, 3, 3) && clearOfTrails(x, z, 2, 3)) farTrees.push({ x, y: groundAt(x, z) - 0.1, z, ry: R() * 6, s: 0.9 + R() * 0.4, s0: LQ.s, kind: zf < 1.6 ? (R() < 0.5 ? 'cypress' : 'olive') : (R() < 0.6 ? 'palm' : 'olive') }); continue; }
      if (LQ.s > sOf(21, 0.4) && LQ.d < 80) continue;
      const W = 7 + R() * 5, D = 7 + R() * 5, yaw = YAW[k] + (R() - 0.5) * 0.25;
      if (ctx.inBranchCorridor(x, z, 14) || excluded(x, z)) continue;
      if (groundAt(x, z) < 2.5 || !occFree(x, z, yaw, W + 2, D + 2)) continue;
      let good = true;
      for (const [cx, cz] of corners(x, z, yaw, W, D)) if (!clearOfTrails(cx, cz, 2, 3) || groundAt(cx, cz) < 2) { good = false; break; }
      if (!good) continue;
      addHouse(x, z, yaw, W, D, 2 + Math.floor(R() * 3), LQ.s, pick(PAINT));
    }
  }
  // instanced house geometry: unit box (0..1 high), hip roof or flat terrace roof; aWall marks tinted walls
  function houseGeo(kind) {
    const mb = MB(), white = C('#ffffff');
    const e = 0.5;
    const walls = [
      [[-e, 0, e], [e, 0, e], [e, 1, e], [-e, 1, e]], [[e, 0, e], [e, 0, -e], [e, 1, -e], [e, 1, e]],
      [[e, 0, -e], [-e, 0, -e], [-e, 1, -e], [e, 1, -e]], [[-e, 0, -e], [-e, 0, e], [-e, 1, e], [-e, 1, -e]],
    ];
    const top = kind === 'flat' ? 1.035 : 1;
    for (const w of walls) { for (const v of w) if (v[1] === 1) v[1] = top; quad(mb, ...w, white, 1); }
    if (kind === 'hip') {
      const ee = 0.54, rh = 0.14, rc = C('#c8653d'), rc2 = C('#b5562f'), ap = [0, 1 + rh, 0];
      tri(mb, [-ee, 1, ee], [ee, 1, ee], ap, rc); tri(mb, [ee, 1, ee], [ee, 1, -ee], ap, rc2);
      tri(mb, [ee, 1, -ee], [-ee, 1, -ee], ap, rc); tri(mb, [-ee, 1, -ee], [-ee, 1, ee], ap, rc2);
      quad(mb, [-ee, 1, -ee], [ee, 1, -ee], [ee, 1, ee], [-ee, 1, ee], C('#8a4a2c')); // eave underside
    } else {
      const tc = C('#e6dccb');
      quad(mb, [-e, 1, e], [e, 1, e], [e, 1, -e], [-e, 1, -e], tc);
      // stair hut / water tank on the terrace
      const hc = C('#f4ede0');
      for (const [a, b, c, d] of [[[0.1, 1, 0.3], [0.35, 1, 0.3], [0.35, 1.09, 0.3], [0.1, 1.09, 0.3]], [[0.35, 1, 0.3], [0.35, 1, 0.05], [0.35, 1.09, 0.05], [0.35, 1.09, 0.3]],
        [[0.35, 1, 0.05], [0.1, 1, 0.05], [0.1, 1.09, 0.05], [0.35, 1.09, 0.05]], [[0.1, 1, 0.05], [0.1, 1, 0.3], [0.1, 1.09, 0.3], [0.1, 1.09, 0.05]]]) quad(mb, a, b, c, d, hc);
      quad(mb, [0.1, 1.09, 0.3], [0.35, 1.09, 0.3], [0.35, 1.09, 0.05], [0.1, 1.09, 0.05], C('#d8cebd'));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(mb.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(mb.c, 3));
    g.setAttribute('aWall', new THREE.Float32BufferAttribute(mb.w, 1));
    g.computeVertexNormals();
    return g;
  }
  ctx.buildInstanced(houses.hip, houseGeo('hip'), bldMatI, { bucket: 160, receive: true });
  ctx.buildInstanced(houses.flat, houseGeo('flat'), bldMatI, { bucket: 160, receive: true });
  mbMesh(bm, bldMatM, { bld: true });
  mbMesh(roofMB, vcMat);

  // ---------------------------------------------------------------- street surfaces (textured strips)
  // frames(t) along a trail; strip from t0 to t1 across +-halfFn(t); uv: 'tile' (metres / tile) or 'width' (0..1 across)
  function strip(frameFn, t0, t1, halfFn, mat, { tile = 1.6, mode = 'tile', vLen = 8, yOff = 0.035, nL = 8, step = 1, hFn = null } = {}) {
    for (let c0 = t0; c0 < t1 - 0.5; c0 += 150) {
      const c1 = Math.min(t1, c0 + 150);
      const pos = [], uv = [], idx = [];
      let rowsN = 0;
      for (let t = c0; ; t += step) {
        const tt = Math.min(t, c1);
        const f = frameFn(tt), hw = halfFn(tt), rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
        for (let i = 0; i <= nL; i++) {
          const lat = -hw + 2 * hw * i / nL, x = f.x + rx * lat, z = f.z + rz * lat;
          pos.push(x, (hFn ? hFn(x, z) : groundAt(x, z)) + yOff, z);
          if (mode === 'width') uv.push(i / nL, tt / vLen); else uv.push(lat / tile, tt / tile);
        }
        if (rowsN) { const b = (rowsN - 1) * (nL + 1); for (let i = 0; i < nL; i++) idx.push(b + i, b + i + nL + 1, b + i + 1, b + i + 1, b + i + nL + 1, b + i + nL + 2); }
        rowsN++;
        if (tt >= c1) break;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) { const ia = g.index.array; for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; } g.computeVertexNormals(); }
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      ctx.add(m, true);
    }
  }
  const hwMain = (s) => HW[clamp(Math.floor(s), 0, LASTK)] + 0.3;
  const MS = T.mainStairs;
  strip(mainFrame, sOf(6, 0), MS.a - 0.3, hwMain, MAT.cobble, { tile: 1.6 });
  strip(mainFrame, MS.to + 0.3, sOf(14, 0.02), hwMain, MAT.cobble, { tile: 1.6 });
  strip(mainFrame, sOf(14, 0.02), sOf(15, 0), hwMain, MAT.tile, { tile: 2.6, nL: 12 });
  strip(mainFrame, sOf(15, 0), N - 1.5, hwMain, MAT.asphalt, { mode: 'width', vLen: 9 });
  // branch surfaces in town
  for (const [id, mat, tile] of [['laundry', MAT.cobble, 1.6], ['seawall', MAT.concrete, 4], ['cargo', MAT.concrete, 4]]) {
    const br = branchById[id];
    const frameFn = (bt) => { branchFrame(br, bt, F); return { x: F.x, z: F.z, yaw: F.yaw }; };
    strip(frameFn, 2, br.length - 2, () => br.hw + 0.3, mat, { tile, yOff: 0.05, nL: 6 });
  }
  // rooftop branch street (in the gaps between the roofs)
  { const br = T.roofs.br; const frameFn = (bt) => { branchFrame(br, bt, F); return { x: F.x, z: F.z, yaw: F.yaw }; }; strip(frameFn, 2, br.length - 2, () => br.hw + 0.3, MAT.cobble, { tile: 1.6, yOff: 0.05, nL: 6 }); }

  // ---------------------------------------------------------------- stair meshes + railings
  const stairMB = MB(), railMB = MB();
  const treadC = C('#ddd2bd'), treadC2 = C('#d2c6ae'), riserC = C('#a99c86'), edgeC = C('#8a7d68'), noseC = C('#f4ecdc'), sideC = C('#bfb29a'), railC = C('#2a2c33');
  function stairs(frameFn, t0, t1, P, half, dyFn, rails = true) {
    const nL = 4;
    const row = (t, dy) => {
      const f = frameFn(t), rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw), r = [];
      for (let i = 0; i <= nL; i++) { const lat = -half + 2 * half * i / nL, x = f.x + rx * lat, z = f.z + rz * lat; r.push([x, groundAt(x, z) + dy + 0.015, z]); }
      return r;
    };
    const L = t1 - t0, n = Math.round(L / P);
    let prevB = null;
    for (let i = 0; i < n; i++) {
      const ta = t0 + i * P, tb = ta + P - 0.004;
      const A = row(ta, dyFn(ta - t0 + 0.001)), B = row(tb, dyFn(tb - t0));
      // tread, with a dark band at its front edge so the steps read from behind (risers face away)
      const lerp3 = (p, q2, u) => [p[0] + (q2[0] - p[0]) * u, p[1] + (q2[1] - p[1]) * u, p[2] + (q2[2] - p[2]) * u];
      const M = A.map((a, q) => lerp3(a, B[q], 0.78));
      for (let q = 0; q < nL; q++) { quad(stairMB, A[q], A[q + 1], M[q + 1], M[q], i % 2 ? treadC : treadC2); quad(stairMB, M[q], M[q + 1], B[q + 1], B[q], edgeC); }
      if (prevB) for (let q = 0; q < nL; q++) quad(stairMB, prevB[q], prevB[q + 1], A[q + 1], A[q], riserC);
      // nosing strip
      for (let q = 0; q < nL; q++) { const b1 = B[q], b2 = B[q + 1]; quad(stairMB, b1, b2, [b2[0], b2[1] - 0.06, b2[2]], [b1[0], b1[1] - 0.06, b1[2]], noseC); }
      // cheek walls
      for (const q of [0, nL]) { const a = A[q], b = B[q]; quad(stairMB, a, b, [b[0], b[1] - 0.7, b[2]], [a[0], a[1] - 0.7, a[2]], sideC); }
      prevB = B;
    }
    if (!rails) return;
    for (const sd of [-1, 1]) {
      let prev = null;
      for (let t = t0; t <= t1 + 0.01; t += 1.8) {
        const tt = Math.min(t, t1), f = frameFn(tt), lat = sd * (half + 0.25);
        const x = f.x + Math.cos(f.yaw) * lat, z = f.z - Math.sin(f.yaw) * lat, y = groundAt(x, z) + dyFn(Math.max(0, tt - t0 - 0.01));
        box(railMB, x, y + 0.5, z, 0.07, 1.0, 0.07, f.yaw, railC);
        if (prev) {
          const dx = x - prev[0], dz = z - prev[2], dyv = y - prev[1], Lh = Math.hypot(dx, dz);
          box(railMB, (x + prev[0]) / 2, (y + prev[1]) / 2 + 1.0, (z + prev[2]) / 2, 0.07, 0.07, Math.hypot(Lh, dyv), Math.atan2(-dx, -dz), railC, Math.atan2(-dyv, Lh) * -1);
          ctx.addWall(prev[0], prev[2], x, z, 0.22, 'rail', 1.0);
        }
        prev = [x, y, z];
      }
    }
  }
  stairs(mainFrame, MS.a, MS.to, MS.P, MS.hw, MS.dy);
  {
    const br = branchById.saints;
    const frameFn = (bt) => { branchFrame(br, bt, F); return { x: F.x, z: F.z, yaw: F.yaw }; };
    for (const fl of T.saintsStairs) stairs(frameFn, fl.a, fl.to, fl.P, br.hw + 0.2, fl.dy, true);
  }
  mbMesh(stairMB, vcMat);
  mbMesh(railMB, vcMat);

  // ---------------------------------------------------------------- awnings, laundry lines, gate, lamps
  const awnMB = MB(), clothMB = MB();
  for (const r of rows) {
    const s = r.trail === 'main' ? r.t : -1;
    const market = r.trail === 'main' && ((s > sOf(14, 0) && s < sOf(16, 0.6)) || (s > sOf(20, 0.6) && s < sOf(22, 0.9)));
    if (!(market ? R() < 0.85 : R() < 0.22) || !(r.trail === 'main' || r.trail === 'laundry')) continue;
    // awning on the front face: from y+3.3 at the wall sloping to y+2.8 at 1.8 m out
    const f = r.trail === 'main' ? mainFrame(r.t) : null;
    if (!f) continue;
    const rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw), fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    const W = r.W - 1.2, out = -r.side * 1.8, y = r.gFront;
    const pair = pick(STRIPES).map(C), nS = 7;
    for (let i = 0; i < nS; i++) {
      const u0 = -W / 2 + W * i / nS, u1 = -W / 2 + W * (i + 1) / nS;
      const P = (u, o, h) => [r.fx + fx * u + rx * o, y + h, r.fz + fz * u + rz * o];
      quad(awnMB, P(u0, -r.side * 0.05, 3.35), P(u1, -r.side * 0.05, 3.35), P(u1, out, 2.8), P(u0, out, 2.8), pair[i % 2]);
      quad(awnMB, P(u0, out, 2.8), P(u1, out, 2.8), P(u1, out, 2.5), P(u0, out, 2.5), pair[(i + 1) % 2]);
    }
  }
  mbMesh(awnMB, vcMat, { cast: true });
  // laundry lines across the old-town streets and alleys (between facades that exist on both sides)
  function laundry(trail, frameFn, t0, t1, fl, every, prob) {
    for (let t = t0; t < t1; t += every) {
      if (R() > prob) continue;
      const have = (sd) => rows.some((r) => r.trail === trail && r.side === sd && Math.abs(r.t - t) < r.W / 2 - 0.5);
      if (!have(-1) || !have(1)) continue;
      const f = frameFn(t), rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
      const w = fl(t), xa = f.x - rx * w, za = f.z - rz * w, xb = f.x + rx * w, zb = f.z + rz * w;
      const y = Math.max(groundAt(xa, za), groundAt(xb, zb)) + 5.6 + R() * 1.8;
      const dx = xb - xa, dz = zb - za, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
      box(clothMB, (xa + xb) / 2, y, (za + zb) / 2, 0.03, 0.03, L, Math.atan2(-dx, -dz), C('#3a3a3a'));
      const nC = 3 + Math.floor(R() * 5);
      for (let i = 0; i < nC; i++) {
        const u = L * (0.12 + 0.76 * (i + R() * 0.5) / nC), cw = 0.45 + R() * 0.5, ch = 0.5 + R() * 0.5;
        const sag = -0.35 * Math.sin(Math.PI * u / L);
        const cx = xa + ux * u, cz = za + uz * u, cy = y + sag;
        const c = C(pick(CLOTH));
        quad(clothMB, [cx - ux * cw / 2, cy, cz - uz * cw / 2], [cx + ux * cw / 2, cy, cz + uz * cw / 2], [cx + ux * cw / 2, cy - ch, cz + uz * cw / 2], [cx - ux * cw / 2, cy - ch, cz - uz * cw / 2], c);
      }
    }
  }
  laundry('main', mainFrame, sOf(6, 0.2), sOf(14, 0), (t) => wallAt(t) + 0.3, 8, 0.6);
  laundry('main', mainFrame, sOf(15, 0), sOf(17, 0), (t) => wallAt(t) + 0.3, 10, 0.35);
  for (const id of ['laundry', 'saints']) {
    const br = branchById[id];
    const frameFn = (bt) => { branchFrame(br, bt, F); return { x: F.x, z: F.z, yaw: F.yaw }; };
    laundry(id, frameFn, br.sepBt + 3, br.sepEnd - 3, () => br.hw + br.wall + 0.3, id === 'laundry' ? 5 : 8, id === 'laundry' ? 0.9 : 0.5);
  }
  mbMesh(clothMB, vcMat, { cast: false });

  // town gate: stone arch over the street with a banner beam
  {
    const f = mainFrame(gateS), hw = HW[Math.floor(gateS)] + 1.1, rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
    const stone = C('#d8c8a8'), stone2 = C('#c4b290');
    let top = -Infinity;
    for (const sd of [-1, 1]) top = Math.max(top, groundAt(f.x + rx * hw * sd, f.z + rz * hw * sd));
    top += 6.8;
    for (const sd of [-1, 1]) {
      const x = f.x + rx * hw * sd, z = f.z + rz * hw * sd, g = groundAt(x, z);
      box(deco, x, (g - 1 + top) / 2, z, 1.6, top - g + 1, 1.6, f.yaw, stone);
      ctx.addCollider(x, z, 0.95, 'wall');
    }
    box(deco, f.x, top + 0.7, f.z, hw * 2 + 1.6, 1.4, 1.7, f.yaw, stone2);
    box(deco, f.x, top + 1.7, f.z, 2.4, 0.9, 1.2, f.yaw, stone);
    // camera ceiling under the beam
    ctx.addCeiling({ x0: f.x - hw - 1, x1: f.x + hw + 1, z0: f.z - hw - 1, z1: f.z + hw + 1, height: (x, z) => { const u = (x - f.x) * -Math.sin(f.yaw) + (z - f.z) * -Math.cos(f.yaw); return Math.abs(u) < 0.9 ? top : NaN; } });
  }
  // wall lanterns on facades (no colliders)
  for (const r of rows) {
    if (R() > 0.35) continue;
    const f = r.trail === 'main' ? mainFrame(r.t) : null; if (!f) continue;
    const ox = -r.side * 0.35 * Math.cos(f.yaw), oz = r.side * 0.35 * Math.sin(f.yaw);
    box(deco, r.fx + ox, r.gFront + 3.9, r.fz + oz, 0.25, 0.4, 0.25, f.yaw, C('#2a2c33'));
    box(deco, r.fx + ox, r.gFront + 3.75, r.fz + oz, 0.18, 0.2, 0.18, f.yaw, C('#ffe9a0'));
  }

  // ---------------------------------------------------------------- plaza: market stalls, cafe umbrellas, potted palms
  const palms = [];
  {
    const s0 = sOf(14, 0.08), s1 = sOf(14, 0.92);
    for (let s = s0; s < s1; s += 9) {
      for (const sd of [-1, 1]) {
        if (R() < 0.35) continue;
        const k = Math.floor(s), lat = sd * (HW[k] + 2.0 + R() * 0.8);
        const [x, z] = ctx.mainOff(s, lat);
        if (ctx.inKickZone(x, z) && Math.abs(lat) < HW[k] + 1) continue;
        if (ctx.inBranchCorridor(x, z, 1)) continue;
        const g = groundAt(x, z), yaw = YAW[k];
        const pair = pick(STRIPES).map(C);
        if (R() < 0.6) {
          // stall: counter + 4 poles + striped canopy
          box(deco, x, g + 0.45, z, 2.4, 0.9, 1.6, yaw, C('#8e6036'));
          for (const [a, b] of [[-1.1, -0.7], [1.1, -0.7], [-1.1, 0.7], [1.1, 0.7]]) box(deco, x + Math.cos(yaw) * b - Math.sin(yaw) * a, g + 1.2, z - Math.sin(yaw) * b - Math.cos(yaw) * a, 0.06, 2.4, 0.06, yaw, C('#f4f0e0'));
          for (let i = 0; i < 4; i++) box(deco, x - Math.sin(yaw) * (-0.9 + i * 0.6), g + 2.45, z - Math.cos(yaw) * (-0.9 + i * 0.6), 0.6, 0.08, 1.9, yaw, pair[i % 2]);
          for (let i = 0; i < 5; i++) box(deco, x + Math.cos(yaw) * ((R() - 0.5) * 1.2) - Math.sin(yaw) * ((R() - 0.5) * 1.8), g + 1.0, z - Math.sin(yaw) * ((R() - 0.5) * 1.2) - Math.cos(yaw) * ((R() - 0.5) * 1.8), 0.35, 0.22, 0.3, yaw, C(pick(['#ff9a2a', '#ffdc24', '#7bea38', '#ff4060', '#e85a3a'])));
          ctx.addCollider(x, z, 1.2, 'wall');
        } else {
          // cafe umbrella + table
          box(deco, x, g + 1.2, z, 0.06, 2.4, 0.06, yaw, C('#f4f0e0'));
          box(deco, x, g + 0.72, z, 0.9, 0.06, 0.9, yaw, C('#f4f0e0'));
          const cone = placed(new THREE.ConeGeometry(1.4, 0.5, 8, 1, true), x, g + 2.5, z).toNonIndexed().attributes.position.array;
          for (let i = 0; i < cone.length; i += 9) tri(deco, [cone[i], cone[i + 1], cone[i + 2]], [cone[i + 3], cone[i + 4], cone[i + 5]], [cone[i + 6], cone[i + 7], cone[i + 8]], pair[(i / 9) % 2]);
          ctx.addCollider(x, z, 0.6, 'post');
        }
      }
    }
    // fountain-side palms at the plaza corners
    for (const fr of [0.05, 0.95]) for (const sd of [-1, 1]) {
      const s = sOf(14, fr), k = Math.floor(s), [x, z] = ctx.mainOff(s, sd * (HW[k] + 3.2));
      if (!ctx.inBranchCorridor(x, z, 1) && occFree(x, z, 0, 2, 2)) palms.push({ x, y: groundAt(x, z) - 0.1, z, ry: R() * 6, s: 1.1, s0: s });
    }
  }

  // ---------------------------------------------------------------- the chapel and lookout at the start
  const cypressExtra = [];
  {
    // beside the start straight on the right, nave along the course, bell tower on the course side
    const cx = X[36] + WALL[36] + 12, cz = Z[36], yaw = 0;
    const g = Math.min(groundAt(cx - 6, cz - 12), groundAt(cx + 6, cz - 12), groundAt(cx - 6, cz + 12), groundAt(cx + 6, cz + 12)) - 1;
    const white = C('#f6f1e6'), roof = C('#c4623a'), dark = C('#3a2a22'), gold = C('#e8c050');
    const ch = MB();
    box(ch, cx, g + 6, cz, 12, 12, 24, yaw, white);
    // gable roof
    const ry0 = g + 12, rp = g + 16.5;
    quad(ch, [cx - 6.6, ry0, cz - 12.4], [cx, rp, cz - 12.4], [cx, rp, cz + 12.4], [cx - 6.6, ry0, cz + 12.4], roof);
    quad(ch, [cx + 6.6, ry0, cz - 12.4], [cx, rp, cz - 12.4], [cx, rp, cz + 12.4], [cx + 6.6, ry0, cz + 12.4], C('#b5562f'));
    tri(ch, [cx - 6, ry0, cz - 12.02], [cx + 6, ry0, cz - 12.02], [cx, rp - 0.3, cz - 12.02], white);
    // door, rose window
    box(ch, cx, g + 3.6, cz - 12.05, 2.4, 4.2, 0.2, yaw, dark);
    box(ch, cx, g + 9.0, cz - 12.05, 2.0, 2.0, 0.2, yaw, C('#2b62b5'));
    // bell tower
    const tx = cx - 8.5, tz = cz - 9;
    box(ch, tx, g + 11, tz, 5, 22, 5, yaw, white);
    for (const [ox, oz] of [[0, -2.55], [2.55, 0], [0, 2.55], [-2.55, 0]]) box(ch, tx + ox, g + 18.5, tz + oz, Math.abs(ox) > 0 ? 0.2 : 2, 3.2, Math.abs(oz) > 0 ? 0.2 : 2, yaw, dark);
    box(ch, tx, g + 22.4, tz, 5.6, 0.8, 5.6, yaw, C('#e8dcc8'));
    const dome = placed(new THREE.SphereGeometry(2.4, 10, 6, 0, TAU, 0, Math.PI / 2), tx, g + 22.8, tz).toNonIndexed().attributes.position.array;
    for (let i = 0; i < dome.length; i += 9) tri(ch, [dome[i], dome[i + 1], dome[i + 2]], [dome[i + 3], dome[i + 4], dome[i + 5]], [dome[i + 6], dome[i + 7], dome[i + 8]], C('#3aa0c8'));
    box(ch, tx, g + 26.2, tz, 0.15, 1.8, 0.15, yaw, gold);
    box(ch, tx, g + 26.5, tz, 0.9, 0.15, 0.15, yaw, gold);
    mbMesh(ch, vcMat, { cull: false });
    // cypress avenue on the left of the start, lookout railing in front of the chapel
    for (let i = 0; i < 6; i++) {
      const [x, z] = ctx.mainOff(4 + i * 11, -(WALL[4] + 2 + R() * 2));
      cypressExtra.push({ x, y: groundAt(x, z) - 0.1, z, ry: R() * 6, s: 1.1 + R() * 0.3, s0: 4 + i * 11 });
    }
    for (let i = 0; i < 6; i++) { const [x, z] = ctx.mainOff(70 + i * 3, WALL[70] + 3 + i * 2.2); cypressExtra.push({ x, y: groundAt(x, z) - 0.1, z, ry: R() * 6, s: 1.2, s0: 70 }); }
  }

  // ---------------------------------------------------------------- harbour: quay edge, rails, cranes, containers, boats, lighthouse
  const harb = MB();
  {
    // quay coping + bollards + rail posts along the water edge (rails are colliders: no riding into the basin)
    let prev = null;
    for (let s = T.seaS0 + 2; s < N - 1; s += 2) {
      const ql = T.quayLat(s);
      const [x, z] = ctx.mainOff(s, -(ql - 0.4)), yaw = YAW[Math.floor(s)];
      const y = groundAt(x, z);
      box(harb, x, y - 0.05, z, 0.8, 0.3, 2.05, yaw, C('#e8e2d4'));
      if (Math.round(s) % 12 === 0) box(harb, x, y + 0.35, z, 0.35, 0.7, 0.35, yaw, C('#2a2c33'));
      if (prev) ctx.addWall(prev[0], prev[1], x, z, 0.3, 'rail', 1.0);
      if (Math.round(s) % 4 === 0) { box(harb, x, y + 0.55, z, 0.06, 1.1, 0.06, yaw, C('#f4f0e0')); }
      prev = [x, z];
    }
    // rail tube along the posts
    for (let s = T.seaS0 + 2; s < N - 5; s += 4) {
      const ql = T.quayLat(s), [x, z] = ctx.mainOff(s, -(ql - 0.4)), [x2, z2] = ctx.mainOff(s + 4, -(T.quayLat(s + 4) - 0.4));
      const y = groundAt(x, z), y2 = groundAt(x2, z2);
      box(harb, (x + x2) / 2, (y + y2) / 2 + 1.05, (z + z2) / 2, 0.06, 0.06, Math.hypot(x2 - x, z2 - z), Math.atan2(-(x2 - x), -(z2 - z)), C('#2c6f8a'));
    }
    // gantry cranes on the quay, out on the water side
    const crane = (s, lat, colr) => {
      const [x, z] = ctx.mainOff(s, lat), yaw = YAW[Math.floor(s)], g = Math.max(1.5, groundAt(x, z));
      const c = C(colr), fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      for (const [a, b] of [[-5, -4.5], [5, -4.5], [-5, 4.5], [5, 4.5]]) { box(harb, x + fx * a + rx * b, g + 12, z + fz * a + rz * b, 0.9, 24, 0.9, yaw, c); ctx.addCollider(x + fx * a + rx * b, z + fz * a + rz * b, 0.6, 'wall'); }
      for (const b of [-4.5, 4.5]) box(harb, x + rx * b, g + 23.5, z + rz * b, 0.9, 1.4, 11, yaw, c);
      box(harb, x - rx * 8, g + 25, z - rz * 8, 34, 1.4, 1.4, yaw, c);
      box(harb, x + rx * 6, g + 26.5, z + rz * 6, 4, 2.6, 4, yaw, C('#f4f0e0'));
      box(harb, x - rx * 14, g + 18, z - rz * 14, 0.08, 14, 0.08, yaw, C('#2a2c33'));
      box(harb, x - rx * 14, g + 10.5, z - rz * 14, 2.6, 1.0, 6.2, yaw, C(pick(['#e8433a', '#2b62b5', '#1f8a5b'])));
    };
    crane(sOf(22, 0.3), -(T.quayLat(sOf(22, 0.3)) - 5), '#f2b632');
    crane(sOf(22, 0.75), -(T.quayLat(sOf(22, 0.75)) - 5), '#e8433a');
    crane(sOf(23, 0.55), -(T.quayLat(sOf(23, 0.55)) - 5), '#f2b632');
    // container stacks inland of the waterfront (between the main road and the cargo line)
    const cont = [];
    for (let s = sOf(21, 0.7); s < sOf(23, 0.2); s += 6.6) {
      for (const latB of [HW[Math.floor(s)] + 5.5, HW[Math.floor(s)] + 9.0]) {
        if (R() < 0.3) continue;
        const [x, z] = ctx.mainOff(s, latB), yaw = YAW[Math.floor(s)];
        if (ctx.inBranchCorridor(x, z, 1.5) || !clearOfTrails(x, z, 1.0, 1.5) || !occFree(x, z, yaw, 6.1, 2.5)) continue;
        const g = groundAt(x, z), nS = 1 + Math.floor(R() * 3);
        for (let q = 0; q < nS; q++) cont.push({ x, y: g + q * 2.6, z, ry: yaw + (q % 2) * 0.04, s: 1, s0: s, c: C(pick(['#e8433a', '#2b62b5', '#1f8a5b', '#f2b632', '#f07a2a', '#7a4ab5', '#d8d4cc'])) });
        occMark(x, z, yaw, 6.1, 2.5);
      }
    }
    const contGeo = merge([
      paint(new THREE.BoxGeometry(2.44, 2.59, 6.06).translate(0, 1.295, 0), '#ffffff'),
      ...[-2.4, -1.2, 0, 1.2, 2.4].map((zz) => paint(new THREE.BoxGeometry(2.5, 2.4, 0.12).translate(0, 1.295, zz), '#d8d8d8')),
    ]);
    if (cont.length) ctx.buildInstanced(cont, contGeo, ctx.materials.rock, { receive: true });
    // lighthouse on the breakwater head
    {
      const s = N - 1, [x, z] = ctx.mainOff(s - 10, -(T.quayLat(s - 10) + 38));
      box(harb, x, -1, z, 9, 6, 9, 0, C('#8f8a82'));
      for (let i = 0; i < 5; i++) box(harb, x, 2 + 1.6 + i * 3.2, z, 3.2 - i * 0.25, 3.2, 3.2 - i * 0.25, 0, i % 2 ? C('#f6f1e6') : C('#e8433a'));
      box(harb, x, 19.2, z, 2.2, 2, 2.2, 0, C('#ffdc24'));
      box(harb, x, 20.6, z, 2.8, 0.6, 2.8, 0, C('#191535'));
      // breakwater mole from the quay
      const [qx, qz] = ctx.mainOff(s - 10, -(T.quayLat(s - 10) + 1));
      const dx = x - qx, dz = z - qz, L = Math.hypot(dx, dz);
      box(harb, (x + qx) / 2, 0.3, (z + qz) / 2, 4, 3.2, L, Math.atan2(-dx, -dz), C('#9a948a'));
    }
    // boats: three instanced hull types, bobbing in update()
    const hullGeo = (len, w, h, hullC, deckC, cab) => {
      const parts = [
        paint(new THREE.BoxGeometry(w, h, len * 0.75).translate(0, h / 2 - 0.3, len * 0.12), hullC),
        paint(new THREE.CylinderGeometry(w / 2, w / 2, h, 3, 1).rotateY(Math.PI / 6).scale(1, 1, len * 0.42 / (w / 2)).translate(0, h / 2 - 0.3, -len * 0.25), hullC),
        paint(new THREE.BoxGeometry(w * 0.92, 0.12, len * 0.85).translate(0, h - 0.28, 0), deckC),
      ];
      if (cab) parts.push(paint(new THREE.BoxGeometry(w * 0.6, cab, len * 0.28).translate(0, h - 0.25 + cab / 2, len * 0.15), '#f6f1e6'), paint(new THREE.BoxGeometry(w * 0.64, 0.12, len * 0.32).translate(0, h - 0.2 + cab, len * 0.15), '#2b62b5'));
      return merge(parts);
    };
    const types = [
      { geo: hullGeo(7, 2.4, 1.2, '#ffffff', '#c89a62', 1.3), list: [] },
      { geo: merge([hullGeo(9, 2.8, 1.3, '#ffffff', '#d8c8a8', 0), paint(new THREE.CylinderGeometry(0.07, 0.09, 11, 5).translate(0, 6.3, 0.5), '#f4f0e0'), paint(new THREE.BoxGeometry(0.05, 9.5, 3.4).translate(0, 6.4, 2.3), '#fffdf4')]), list: [] },
      { geo: hullGeo(30, 8, 3.2, '#ffffff', '#c8c0b0', 3.2), list: [] },
    ];
    const boatC = ['#ff4060', '#2b62b5', '#1f8a5b', '#f2b632', '#54c8ff', '#f07a2a', '#ffffff'];
    const placeBoat = (ti, s, latOut, sc = 1) => {
      const ql = T.quayLat(Math.min(s, N - 2)), [x, z] = ctx.mainOff(Math.min(s, N - 2), -(ql + latOut));
      if (groundAt(x, z) > -1) return;
      const yaw = YAW[Math.floor(Math.min(s, N - 2))] + (ti === 2 ? 0 : Math.PI / 2 + (R() - 0.5) * 0.3);
      types[ti].list.push({ x, y: 0, z, ry: yaw, s: sc, c: C(pick(boatC)), f: 0.9 + R() * 0.8, ph: R() * 6 });
    };
    for (let s = T.seaS0 + 12; s < N - 4; s += 11) { placeBoat(R() < 0.7 ? 0 : 1, s, 5.5 + R() * 1.5); if (R() < 0.4) placeBoat(0, s + 5, 9 + R() * 3); }
    placeBoat(2, sOf(22, 0.55), 30); placeBoat(1, sOf(23, 0.2), 22); placeBoat(1, sOf(22, 0.2), 26);
    const boats = { list: [], meshes: [], M: new THREE.Matrix4(), Q: new THREE.Quaternion(), V: new THREE.Vector3(), S: new THREE.Vector3(), E: new THREE.Euler() };
    for (const ty of types) {
      if (!ty.list.length) continue;
      const im = new THREE.InstancedMesh(ty.geo, ctx.materials.rock, ty.list.length);
      ty.list.forEach((b, i) => { b.mesh = im; b.i = i; boats.E.set(0, b.ry, 0); boats.M.compose(boats.V.set(b.x, b.y, b.z), boats.Q.setFromEuler(boats.E), boats.S.set(b.s, b.s, b.s)); im.setMatrixAt(i, boats.M); im.setColorAt(i, b.c); boats.list.push(b); });
      im.castShadow = true; im.computeBoundingSphere();
      im.frustumCulled = false;
      ctx.add(im, false);
      boats.meshes.push(im);
    }
    T.boats = boats;
    // waterfront palms on the inland side
    for (let s = sOf(21, 0.6); s < N - 6; s += 13) {
      const k = Math.floor(s), [x, z] = ctx.mainOff(s, WALL[k] + 1.6);
      if (ctx.inBranchCorridor(x, z, 1) || !occFree(x, z, 0, 2, 2)) continue;
      palms.push({ x, y: groundAt(x, z) - 0.1, z, ry: R() * 6, s: 1.05 + R() * 0.2, s0: s });
    }
  }
  mbMesh(harb, vcMat);
  mbMesh(deco, vcMat);
  const pl = palms.filter(Boolean);
  if (pl.length) ctx.buildInstanced(pl, ctx.geos.palmGeo(), ctx.materials.palm, {});
  const cyp = [...cypressExtra, ...farTrees.filter((t) => t.kind === 'cypress')], oli = farTrees.filter((t) => t.kind === 'olive'), fpal = farTrees.filter((t) => t.kind === 'palm');
  if (cyp.length) ctx.buildInstanced(cyp, ctx.KINDS.cypress.geo(ctx), ctx.materials.veg, { bucket: 200 });
  if (oli.length) ctx.buildInstanced(oli, ctx.KINDS.olive.geo(ctx), ctx.materials.veg, { bucket: 200 });
  if (fpal.length) ctx.buildInstanced(fpal, ctx.geos.palmGeo(true), ctx.materials.palm, { bucket: 200, cast: false });

  // ---------------------------------------------------------------- spectators on the sidewalks
  const crowd = ctx.spectators;
  const person = (x, z, faceX, faceZ, s0) => { const y = groundAt(x, z); crowd.push({ x, y: y - 0.05, z, ry: Math.atan2(-(faceX - x), -(faceZ - z)) + (R() - 0.5) * 0.5, s: 0.95 + R() * 0.15, s0 }); };
  for (const j of ctx.jumps) {
    if (j.branch || !j.pieces.length) continue;
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) {
      const s = j.s - 6 + R() * 18, k = clamp(Math.floor(s), 0, LASTK), lat = sd * (HW[k] + 0.7 + R() * 0.6);
      const [x, z] = ctx.mainOff(s, lat);
      if (ctx.inKickZone(x, z) && Math.abs(lat) < HW[k]) continue;
      const [cx, cz] = mainPt(s);
      person(x, z, cx, cz, s);
    }
  }
  for (let s = MS.a - 6; s < MS.to + 6; s += 1.4) for (const sd of [-1, 1]) {
    if (R() < 0.45) continue;
    const k = Math.floor(s), [x, z] = ctx.mainOff(s, sd * (HW[k] + 0.85 + R() * 0.4)), [cx, cz] = mainPt(s);
    person(x, z, cx, cz, s);
  }
  // plaza crowd at the edges
  for (let i = 0; i < 40; i++) {
    const s = sOf(14, 0.1 + R() * 0.8), k = Math.floor(s), sd = R() < 0.5 ? -1 : 1, [x, z] = ctx.mainOff(s, sd * (HW[k] + 0.6 + R() * 1.2));
    if (ctx.inBranchCorridor(x, z, 0.5)) continue;
    const [cx, cz] = mainPt(s); person(x, z, cx, cz, s);
  }
}
