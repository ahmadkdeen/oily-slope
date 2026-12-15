// SUNSET COAST: pines -> red canyon cliffs -> palms -> beach finish. The original Downhill Dynasty course.
// TrackDef reference implementation (see the TrackDef API at the top of js3d/world.js and CONTRACT3D.md).
// Owner: world agent. Everything here is coast-specific; the engine (world.js) holds no coast data.
//
// Determinism note: the scenery picker functions and the props hook draw from ctx.rnd, the world's shared
// seeded stream. Changing the number or order of rnd() calls here changes every later random placement.

export default {
  id: 'coast',
  name: 'SUNSET COAST',
  theme: 'coast',
  blurb: 'Pine forest, red canyon cliffs and palm groves down to a sunny beach finish.',

  course: {
    // yaw in degrees (+ = left = toward -X), gr = grade (rescaled so the total is totalDrop), hw = half width,
    // cs = cross-slope, z = zone. v2.2 steep mountain: average about 32 %, chutes 45 to 55 %.
    segments: [
      { L: 70, yaw: 0, gr: 0.14, hw: 8, cs: 0, z: 0, f: { start: 1, fence: 1 } },
      { L: 90, yaw: 28, gr: 0.42, hw: 6, cs: 0.35, z: 0, f: { tape: 1 } },
      { L: 80, yaw: -22, gr: 0.36, hw: 6.5, cs: -0.3, z: 0, f: { rollers: 1, tape: 1 } },
      { L: 70, yaw: -8, gr: 0.4, hw: 6, cs: -0.2, z: 0, f: { kick: [[0.55, 0]], tape: 1 } },
      { L: 90, yaw: 38, gr: 0.48, hw: 7, cs: 0.4, z: 0, f: { tape: 1 } },
      { L: 150, yaw: 8, gr: 0.26, hw: 20, cs: 0.08, z: 0, f: { meadow: 1, kick: [[0.32, 'a'], [0.66, 'b']], fence: 1 } },
      { L: 130, yaw: -30, gr: 0.5, hw: 5, cs: 0, z: 0, f: { gully: 3.5 } },
      { L: 50, yaw: -30, gr: 0.3, hw: 6, cs: -0.25, z: 0, f: { drop: [0.55, 2.6] } },
      { L: 110, yaw: -72, gr: 0.24, hw: 6, cs: 0, z: 0, f: { sw: 1, fenceDown: 1 } },
      { L: 72, yaw: 72, gr: 0.16, hw: 7.5, cs: 0, z: 0, f: { sw: 1, hay: 1 } },
      { L: 110, yaw: 72, gr: 0.24, hw: 6, cs: 0, z: 1, f: { sw: 1, kick: [[0.22, 0]], fenceDown: 1 } },
      { L: 72, yaw: -72, gr: 0.16, hw: 7.5, cs: 0, z: 1, f: { sw: 1, hay: 1 } },
      { L: 75, yaw: -15, gr: 0.4, hw: 6, cs: 0, z: 1, f: { sw: 1 } },
      { L: 100, yaw: 18, gr: 0.45, hw: 5.5, cs: 0, z: 1, f: { canyon: 1 } },
      { L: 100, yaw: -12, gr: 0.45, hw: 5.5, cs: 0, z: 1, f: { canyon: 1, drop: [0.72, 2.2] } },
      { L: 50, yaw: -12, gr: 0.06, hw: 3.2, cs: 0, z: 1, f: { bridge: 1 } },
      { L: 100, yaw: 20, gr: 0.45, hw: 6.5, cs: -0.35, z: 1, f: { rollers: 1, kick: [[0.2, 1.5]] } },
      { L: 120, yaw: -25, gr: 0.4, hw: 7, cs: 0.3, z: 2, f: { tape: 1, hay: 1 } },
      { L: 140, yaw: 10, gr: 0.28, hw: 20, cs: -0.08, z: 2, f: { meadow: 1, kick: [[0.35, 'b'], [0.7, 'a']], fence: 1 } },
      { L: 100, yaw: 45, gr: 0.55, hw: 6, cs: 0.35, z: 2, f: { hay: 1, tape: 1, kick: [[0.7, 0]] } },
      { L: 90, yaw: -10, gr: 0.42, hw: 7, cs: -0.25, z: 2, f: { drop: [0.95, 2.0] } },
      { L: 100, yaw: -35, gr: 0.3, hw: 8, cs: 0.2, z: 2, f: { tape: 1 } },
      { L: 100, yaw: -5, gr: 0.16, hw: 12, cs: 0, z: 3, f: { fence: 1, beach: 1 } },
      { L: 80, yaw: 0, gr: 0.012, hw: 14, cs: 0, z: 3, f: { finish: 1, fence: 1, beach: 1 } },
    ],
    totalDrop: 700,
    finishY: 2.4,
    finishBack: 35,
    kickClear: 90,
    mainRamps: ['kicker', 'double', 'hip', 'kicker', 'step-up', 'double', 'gap', 'kicker'],
  },

  zones: [
    { id: 'pines', valley: 0.45, palette: { g1: '#4c9e30', g2: '#2e7a2a', d1: '#8f5c37', d2: '#ae7849', r1: '#8a8796', r2: '#67637a' } },
    { id: 'cliffs', valley: 0.7, palette: { g1: '#8aa53e', g2: '#5e8a34', d1: '#b3673b', d2: '#c98352', r1: '#c4673b', r2: '#8f412b' } },
    { id: 'palms', valley: 0.35, palette: { g1: '#5cc63a', g2: '#3a9e33', d1: '#bf8854', d2: '#d4a26c', r1: '#ab8b72', r2: '#84705e' } },
    { id: 'beach', valley: 0.06, palette: { g1: '#7ccc4a', g2: '#5aae3c', d1: '#e0bd7e', d2: '#ecd096', r1: '#b39c82', r2: '#8d7c66' } },
  ],

  // race.js SURFACES already holds these six names (values mirrored here for reference / world.surfaces)
  surfaces: {
    dirt: { roll: 0.12, grip: 31, slip: 14, color: '#8f5c37', dust: '#c9a27a' },
    rock: { roll: 0.18, grip: 26, slip: 11, color: '#8a8796', dust: '#bdb8c4' },
    wood: { roll: 0.10, grip: 26, slip: 11, color: '#a8743f', dust: '#d8b48a' },
    grass: { roll: 0.70, grip: 21, slip: 7, color: '#4c9e30', dust: '#9fcf7a' },
    sand: { roll: 0.55, grip: 17, slip: 5, color: '#f6dc98', dust: '#f6e2b0', ramp: '#d9b77a' },
    water: { roll: 2.50, grip: 12, slip: 3, color: '#2aa0d0', dust: '#e8f8ff' },
  },

  // the beach segments turn to sand past zone 2.4; sand colouring blends in over zones 2.35..2.9 and on low shores
  beach: { surface: 'sand', minZone: 2.4, colorZone: [2.35, 2.9], shoreZone: [1.8, 2.6], shoreH: [7, 3] },

  // from/to: [segment index, fraction of the segment, offset m]
  branches: [
    { id: 'jumppark', kind: 'trick', name: 'JUMP PARK', from: [5, 0, -14], to: [6, 0, 54], lat: -29, hw: 7, wall: 6, sh: 6, risk: 0.5, open: true, ramps: ['double', 'step-up', 'hip', 'gap'] },
    { id: 'ridge', kind: 'alt', name: 'RIDGE RUN', from: [6, 0.52], to: [7, 0.3], lat: 16, hw: 4, wall: 3, sh: 4, risk: 0.4 },
    { id: 'goat', kind: 'shortcut', name: 'GOAT TRACK', from: [8, 0.55], to: [10, 0.42], hw: 3.5, wall: 2.5, sh: 3, risk: 0.7, drop: [0.4, 2.2] },
    { id: 'cliffdrop', kind: 'shortcut', name: 'CLIFF DROP', from: [10, 0.8], to: [12, 0.85], hw: 4, wall: 3, sh: 3, risk: 0.9, drop: [0.3, 4.0] },
    { id: 'boardwalk', kind: 'alt', name: 'BOARDWALK', from: [17, 0.04], to: [17, 0.96], lat: -19, hw: 3.2, wall: 3, sh: 4, risk: 0.3, deck: true },
    { id: 'sandchute', kind: 'alt', name: 'SAND CHUTE', from: [17, 0.1], to: [17, 0.92], lat: 18, hw: 5, wall: 4, sh: 5, risk: 0.4, surface: 'sand' },
    { id: 'airstrip', kind: 'trick', name: 'AIR STRIP', from: [18, 0, -14], to: [19, 0, 50], lat: 29, hw: 7, wall: 6, sh: 6, risk: 0.5, open: true, ramps: ['kicker', 'double', 'gap', 'quarter'] },
    { id: 'dunes', kind: 'trick', name: 'DUNE JUMPS', from: [21, 0.02], to: [23, 0.12], lat: -26, hw: 7, wall: 6, sh: 6, risk: 0.5, open: true, surface: 'sand', ramps: ['kicker', 'double', 'hip', 'step-up'] },
    { id: 'tiki', kind: 'alt', name: 'TIKI LINE', from: [21, 0.4], to: [23, 0.05], lat: 24, hw: 5, wall: 4, sh: 5, risk: 0.3, surface: 'sand' },
  ],

  terrain: { noise: 8, detail: 1.4, valleyMax: 320, ridge: 110, aboveStart: 420, belowFinish: -9, peak: { above: 120, full: 220, amount: 0.8 } },

  sky: {
    horizon: '#cdeeff', zenith: '#1c64d8', below: '#2aa0d0', background: '#bfe4f6',
    fog: { color: '#bfe4f6', near: 110, far: 900 },
    sun: { dir: [0.38, 0.78, 0.5], color: '#fff0d2', intensity: 2.7 },
    hemi: { sky: '#cfeaff', ground: '#7a6040', intensity: 1.25 },
    exposure: 1.05,
    clouds: true,
    ring: { top: '#7f93cf', mid: '#9fb6e2', bot: '#c4e3f6', snow: '#eef4ff', snowLine: 250, gap: true },
  },

  water: { level: 0, surface: 'water', color: '#0596d0', specular: '#ffffff', shininess: 120, opacity: 0.94, lagoon: { color: '#54ffef', opacity: 0.22 }, shore: true },

  colors: { sand: '#f6dc98', wetSand: '#cfa96a', foam: '#f4fbff', peak: '#f0f4ff' },

  // Scenery: built-in kinds pine/palm/rock/bush, with coast's own zone rules (pines high, palms low,
  // rocks in the cliffs band, sparse trees on the beach).
  scenery: {
    picker(zf, k, ctx) {
      const { smooth, rnd } = ctx, BEACH = ctx.C.BEACH;
      const pPine = smooth(1.6, 0.6, zf), pPalm = smooth(1.3, 2.0, zf);
      return (r) => (r < pPalm * (BEACH[k] > 0.5 ? 1 : 0.85) ? 'palm' : r < pPalm + pPine ? 'pine' : (zf > 0.6 && zf < 1.8 ? (rnd() < 0.6 ? 'rock' : 'pine') : 'bush'));
    },
    lineMul: (zf, k, ctx) => (zf > 2.6 ? 0.25 : ctx.C.CY[k] > 0.5 ? 0.15 : 1),
    farMul: (zf) => (zf > 2.6 ? 0.3 : 1),
    branchCount: (br, zf, ctx) => (br.open || zf > 2.5 ? (ctx.rnd() < 0.2 ? 1 : 0) : 2),
    branchKind(zf, ctx) {
      const { rnd } = ctx;
      return zf > 1.5 ? (rnd() < 0.75 ? 'palm' : 'bush') : zf > 0.7 ? (rnd() < 0.5 ? 'rock' : 'pine') : (rnd() < 0.85 ? 'pine' : 'bush');
    },
  },

  dressing: {
    fence: { post: ['#e8e0c8', '#fffdeb'], rail: '#d94a3a' },
    bale: { body: '#e8c35a', band: '#b8862e' },
    startArchS: 14,
    tents: [
      { s: 20, side: -1, pad: 5, color: '#ff4060' },
      { s: 30, side: 1, pad: 5, color: '#ffdc24' },
      { s: 42, side: -1, pad: 6, color: '#54ffef' },
      { at: 'finish', s: -30, side: -1, pad: 4, color: '#ff4060' },
      { at: 'finish', s: -15, side: 1, pad: 4, color: '#9064de' },
      { at: 'finish', s: 12, lat: (c) => -(c.HW[Math.floor(c.finishS)] + 9), color: '#ffdc24' },
    ],
    startFlags: { count: 6, s0: 6, step: 9 },
    finishFlags: { count: 8, ds0: -60, step: 10 },
  },

  crowd: { start: 40, finish: 70, ramp: 9, branchRamp: 6, hay: 10, canyon: 12, bridge: 7, meadow: 14 },

  hooks: {
    // beach umbrellas near the finish and the striped lighthouse on the headland (Oily cover style)
    props(ctx) {
      const { THREE, rnd, pt, clamp, col, paint, merge, FLAGC, N, finishS, WALL, X, Z } = ctx;
      const LASTK = N - 2;
      const umb = [];
      for (let i = 0; i < 40; i++) {
        const s = finishS - 80 + rnd() * 120;
        const k = clamp(Math.floor(s), 0, LASTK);
        const side = rnd() < 0.5 ? -1 : 1;
        const lat = side * (WALL[k] + 3 + rnd() * 40);
        const p = pt(Math.min(s, N - 2), lat);
        if (p.y < 0.6) continue;
        umb.push({ x: p.x, y: p.y, z: p.z, ry: rnd() * 6, s: 1, s0: s, c: col(FLAGC[i % 6]), rz: (rnd() - 0.5) * 0.3 });
      }
      const umbGeo = merge([
        paint(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5).translate(0, 1.15, 0), '#ffffff'),
        paint(new THREE.ConeGeometry(1.5, 0.55, 8, 1, true).translate(0, 2.35, 0), '#ffffff'),
      ]);
      ctx.buildInstanced(umb, umbGeo, ctx.materials.palm, { receive: false });

      let best = null;
      for (let a = 0; a < 40; a++) {
        const x = X[N - 1] + (a % 2 ? 1 : -1) * (150 + rnd() * 200), z = Z[N - 1] - rnd() * 120 + 40;
        const h = ctx.rawGround(x, z);
        if (h > 8 && (!best || h > best.h)) best = { x, z, h };
      }
      if (best) {
        for (let i = 0; i < 6; i++) ctx.addPart(paint(new THREE.CylinderGeometry(2.0 - i * 0.18, 2.2 - i * 0.18, 3, 12).translate(best.x, best.h + 1.5 + i * 3, best.z), i % 2 ? '#fffdeb' : '#ff4060'));
        ctx.addPart(paint(new THREE.CylinderGeometry(1.2, 1.2, 2, 10).translate(best.x, best.h + 19, best.z), '#ffdc24'));
        ctx.addPart(paint(new THREE.ConeGeometry(1.6, 1.8, 10).translate(best.x, best.h + 20.9, best.z), '#191535'));
      }
    },
  },
};
