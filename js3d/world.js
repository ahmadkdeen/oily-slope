// Downhill Dynasty 3D: world ENGINE (terrain, course, branches, ramps, colliders, scenery, sky, sea, lights,
// queries). Owner: world agent. See CONTRACT3D.md for the API. Track content lives in js3d/tracks/<id>.js.
//
// ================================================================================================ TrackDef API
// A track module (js3d/tracks/<id>.js) `export default` a TrackDef. Copy js3d/tracks/_template.js to start;
// js3d/tracks/coast.js is the full reference. Every field except id/name/course/zones is optional: missing
// fields take the engine defaults (ENGINE_DEFAULTS below). All colours are sRGB hex strings.
//
// {
//   id, name, theme, blurb,
//   course: {                       // main centreline, integrated at exactly 1 m per sample (sample index == s)
//     segments: [{                  // in order from the start; heading must stay within +-80 deg (z keeps falling)
//       L,                          //   length m (seed jitter +-jitter.len/2)
//       yaw,                        //   heading at the END of the segment, degrees, + = left (toward -X)
//       gr,                         //   grade (drop per metre); all grades are rescaled so the total is totalDrop
//       hw,                         //   trail half width m (3..15)
//       cs,                         //   cross-slope of the mountain at this segment (m/m, + = right side higher)
//       z,                          //   zone index into `zones`
//       sh, wall,                   //   optional: shoulder blend width m; wall = metres from trail edge to the
//                                   //   out-of-bounds wall (defaults from the features below)
//       f: {                        //   features (all optional):
//         start, finish,            //     cosmetic markers (start widens the wall)
//         kick: [[frac, lat, kind?]],//    main-line ramp at frac of the segment, lateral m (or 'a'/'b' = on the
//                                   //     meadow braid lines), kind from RAMP KINDS (default: course.mainRamps
//                                   //     cycled). Heading is frozen 12 m before to kickClear m after each lip.
//         drop: [frac, h],          //     step drop of h m at frac
//         rollers, sw,              //     rollers (0.75 m bumps); switchback (no yaw jitter, inner fence)
//         meadow,                   //     open wide section with braided dirt lines and no tree wall
//         gully: depth,             //     dished gully / halfpipe banks
//         canyon,                   //     22 to 31 m rock walls right at the trail edge
//         bridge,                   //     wooden bridge deck (surface 'wood') over a ravine with a creek (one per track)
//         beach,                    //     flat, low-noise ground, sand colouring (see `beach`)
//         fence, fenceDown, tape, hay,// dressing: fences both sides, downhill-side fence, tape, bales on berms
//       } }],
//     totalDrop, finishY,           //   metres of drop start->finish line; height of the finish line
//     finishBack: 35,               //   finish line = course end - finishBack
//     kickClear: 90,                //   straight collider-free landing length after main-line lips
//     mainRamps: [kinds],           //   cycled for kick entries without an explicit kind
//     jitter: { yaw: 8, len: 0.1 }, //   seed variation: degrees, length fraction
//     bank: { gain: 30, max: 0.6 }, rollers: { amp: 0.75, period: 17 },
//     braids: { a(s), b(s) },       //   lateral m of the two meadow braid lines
//   },
//   zones: [{                       // indexed by segment.z; blended along s
//     id,                           //   name reported by frameAt().zone
//     valley,                       //   steepness of the valley walls beyond the course walls (0.05..0.7)
//     palette: { g1, g2, d1, d2, r1, r2 },   // ground (grass/snow) pair, trail pair, rock pair
//     surface: { trail, ground, rock },      // surface names (default dirt/grass/rock)
//     scenery: { mix: { kind: weight }, line, far, sparse },  // default scatter (see scenery)
//   }],
//   surfaces: { name: { roll, grip, slip, color, dust, ramp? } },  // exported as world.surfaces (race.js tuning)
//   beach: { surface, minZone, colorZone:[a,b], shoreZone:[a,b], shoreH:[a,b] } | null,
//   branches: [{                    // extra trails between two main-line points (CONTRACT v2.1)
//     id, kind: 'shortcut'|'trick'|'alt', name, risk,
//     from: [seg, frac, offsetM], to: [seg, frac, offsetM],   // or plain main-line s numbers
//     shape: 'chord'|'leg'|'follow'|'path' (default by kind: shortcut chord, trick leg, alt follow),
//     lat,                          //   lateral offset m of the leg / follow line
//     path: [[s, lat], ...],        //   shape 'path': control points in main-line terms (ends pinned to lat 0)
//     radius,                       //   corner fillet radius (chord 14, leg 18, path 12)
//     profile: 'grade'|'ground',    //   constant grade (trick default) or smoothed natural ground
//     hw, wall, sh, open,           //   half width, wall distance, shoulder; open = sparse trees (meadow)
//     drop: [frac, h],              //   built drop (adds a 'drop' ramp)
//     deck: true,                   //   raised boardwalk deck between the separation points (surface deck)
//     surface,                      //   trail surface name (default zone trail)
//     ramps: [kinds],               //   auto-spaced along the longest straight (trick lines need 4+)
//   }],
//   terrain: { noise, detail, valleyMax, ridge, aboveStart, belowFinish,
//              peak: { above, full, amount },          // pale caps above the start height
//              shape(x, z, h, q, qb, ctx) -> h,        // custom shaping, cached into the 1 m heightfield;
//                                                      // q = main locate {s,k,lat,d,perp,over}, qb = branch
//                                                      // locate {found,bi,bt,d,perp,over}; use only course
//                                                      // data from ctx (X, Z, HW, sOf, noise), not heightAt
//              color(x, z, h, ny, c, q, ctx) },        // custom vertex colour (c is a THREE.Color to edit)
//   sky: { horizon, zenith, below, background, fog: { color, near, far },
//          sun: { dir: [x,y,z], color, intensity }, hemi: { sky, ground, intensity }, exposure,
//          clouds: true|false, ring: { top, mid, bot, snow, snowLine, gap } | false },
//   water: { level, surface, color, specular, shininess, opacity, emissive, emissiveIntensity,
//            lagoon: { color, opacity } | null, shore: true } | null,      // sea / lake / lava plane
//   colors: { sand, wetSand, foam, peak },
//   scenery: {
//     kinds: { name: { geo(ctx) -> BufferGeometry (vertex colours), lo?(ctx), mat: 'veg'|'palm'|'rock'|Material,
//                      r, collider, steep, finishOk, line:[a,b], far:[a,b], branch:[a,b], prep(item, ctx) } },
//     prepOrder: [kinds],           //   order of the per-kind prep passes (default: registry order)
//     picker(zf, k, ctx) -> (r) => kind,  lineMul(zf, k, ctx), farMul(zf, k, ctx),
//     sparseKind(r0, pick, ctx), branchCount(br, zf, ctx), branchKind(zf, ctx),   // all optional overrides
//   },
//   dressing: { fence: { post: [a, b], rail }, bale: { body, band }, startArchS, tents: [...],
//               startFlags: { count, s0, step }, finishFlags: { count, ds0, step } },
//   crowd: { start, finish, ramp, branchRamp, hay, canyon, bridge, meadow } | false,
//   hooks: {
//     setup(ctx),                   // after terrain/branches/ramps exist, before any visuals: add decks,
//                                   // trail overlays, ceilings, colliders (ctx.addDeck/addTrailOverlay/...)
//     props(ctx),                   // custom scenery builders (meshes, instanced props, colliders) after the
//                                   // standard dressing; use ctx.rnd for determinism
//     update(dt, t, focus, ctx),    // per-frame animation (steam, lava glow); ctx.uTime is the shared time
//     surface(x, z, name, q, ctx) -> name,       // override surfaceAt (ice on a lake, lava, cobbles)
//     outOfBounds(x, z, q, oob, ctx) -> bool,    // override courseAt().outOfBounds (lava channels, rooftops)
//   },
// }
//
// RAMP KINDS: kicker, double, hip, step-up, gap, quarter, drop (all built into heightAt).
// Things a heightfield cannot express (overhangs, roofs, stairs crisper than 1 m) use OVERLAYS, which
// heightAt/normalAt/surfaceAt/frameAt respect exactly (no 1 m caching): ctx.addDeck (world-space region with
// a height function: rooftops, docks, platforms), ctx.addTrailOverlay (height offset along a stretch of the
// main line or a branch: stair sets, cobble bumps), ctx.addCeiling (overhead geometry such as a tunnel roof:
// world.ceilingAt for cameras, never walkable). Walls and rails are chains of circle colliders (ctx.addWall).
// ================================================================================================
//
// Coordinate system: metres, +Y up, course runs toward -Z. yaw 0 faces -Z, forward = (-sin yaw, 0, -cos yaw),
// right of travel = (cos yaw, 0, -sin yaw). lateral > 0 = right of travel.
//
// How the terrain works:
//  1. The centreline is integrated from a list of segments (length, end heading, grade, half width, features)
//     at exactly 1 m per sample, so sample index == s.
//  2. The heading never exceeds +-80 degrees, so z decreases monotonically along the course. That lets us
//     define the mountain's base slope as a function of z only, g(z), chosen so g(z(s)) equals the smoothed
//     designed trail elevation. Switchback sections therefore produce a steep fall line automatically.
//  3. Off-course terrain = g(z) + noise + valley walls rising with distance from the course (+ canyon walls,
//     gully banks, a ravine under the bridge). The trail cross-section (banked berms, dish, rollers, drops)
//     is blended in within halfWidth + shoulder of the nearest centreline point.
//  4. A 2 m nearest-sample raster gives O(1) nearest-centreline lookups; heights are cached lazily on a
//     1 m grid and interpolated with the same triangle split as the render mesh, so physics == visuals.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- small utils
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(e0, e1, x) {
  let t = (x - e0) / (e1 - e0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNoise(seed) {
  const r = mulberry32(seed * 7919 + 13);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) vals[i] = r() * 2 - 1;
  function n2(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const X = xi & 255, Z = zi & 255;
    const a = vals[perm[X + perm[Z]]], b = vals[perm[X + 1 + perm[Z]]];
    const c = vals[perm[X + perm[Z + 1]]], d = vals[perm[X + 1 + perm[Z + 1]]];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }
  function fbm(x, z, oct) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += n2(x * f + i * 17.3, z * f - i * 9.1) * a; n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  }
  function ridge(x, z) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let i = 0; i < 3; i++) { const v = 1 - Math.abs(n2(x * f + 31 * i, z * f + 7 * i)); s += v * v * a; n += a; a *= 0.5; f *= 2.1; }
    return s / n;
  }
  return { n2, fbm, ridge };
}
// yield to the event loop without timer throttling (background tabs clamp setTimeout to 1 s)
function yieldUI() { return new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); }); }
const col = (hex) => new THREE.Color(hex); // converts sRGB hex to linear working space

// ---------------------------------------------------------------- tracks
// Track list for menus. A track is built from js3d/tracks/<id>.js; ids whose module is missing or broken fall
// back to coast with a console warning.
export const TRACKS = [
  { id: 'coast', name: 'SUNSET COAST', theme: 'coast', blurb: 'Pine forest, red canyon cliffs and palm groves down to a sunny beach finish.' },
  { id: 'snow', name: 'POWDER PEAK', theme: 'snow', blurb: 'Alpine powder, icy chutes and a frozen lake crossing down to the lodge village.' },
  { id: 'volcano', name: 'MAGMA RUN', theme: 'volcano', blurb: 'Black ash trails between glowing lava channels, through a lava tube to a black-sand beach.' },
  { id: 'town', name: 'HARBOR DROP', theme: 'town', blurb: 'Stair sets, alleys and rooftop gaps through a hillside port town, ending at the docks.' },
];
const FALLBACK_TRACK = 'coast';

// Engine defaults: a track only lists what differs. Plain objects are merged one level deep with the track's.
const ENGINE_DEFAULTS = {
  course: {
    totalDrop: 700, finishY: 2.4, finishBack: 35,
    kickClear: 90, // straight, collider-free landing length after each main-line lip (35 m/s riders fly about 50 m)
    mainRamps: ['kicker', 'double', 'hip', 'kicker', 'step-up', 'double', 'gap', 'kicker'],
    jitter: { yaw: 8, len: 0.1 },
    bank: { gain: 30, max: 0.6 },
    rollers: { amp: 0.75, period: 17 },
    braids: { a: (s) => -11 + 3.5 * Math.sin(s * 0.025 + 1), b: (s) => 10.5 + 3.5 * Math.sin(s * 0.031) },
  },
  surfaces: {
    dirt: { roll: 0.12, grip: 31, slip: 14, color: '#8f5c37', dust: '#c9a27a' },
    rock: { roll: 0.18, grip: 26, slip: 11, color: '#8a8796', dust: '#bdb8c4' },
    wood: { roll: 0.10, grip: 26, slip: 11, color: '#a8743f', dust: '#d8b48a' },
    grass: { roll: 0.70, grip: 21, slip: 7, color: '#4c9e30', dust: '#9fcf7a' },
    sand: { roll: 0.55, grip: 17, slip: 5, color: '#f6dc98', dust: '#f6e2b0', ramp: '#d9b77a' },
    water: { roll: 2.50, grip: 12, slip: 3, color: '#2aa0d0', dust: '#e8f8ff' },
  },
  surfaceNames: { deck: 'wood', ramp: 'dirt' },
  beach: null,
  terrain: { noise: 8, detail: 1.4, valleyMax: 320, ridge: 110, aboveStart: 420, belowFinish: -9, peak: { above: 120, full: 220, amount: 0.8 } },
  sky: {
    horizon: '#cdeeff', zenith: '#1c64d8', below: '#2aa0d0', background: '#bfe4f6',
    fog: { color: '#bfe4f6', near: 110, far: 900 },
    sun: { dir: [0.38, 0.78, 0.5], color: '#fff0d2', intensity: 2.7 },
    hemi: { sky: '#cfeaff', ground: '#7a6040', intensity: 1.25 },
    exposure: 1.05, clouds: true,
    ring: { top: '#7f93cf', mid: '#9fb6e2', bot: '#c4e3f6', snow: '#eef4ff', snowLine: 250, gap: true },
  },
  water: null,
  colors: { sand: '#f6dc98', wetSand: '#cfa96a', foam: '#f4fbff', peak: '#f0f4ff' },
  scenery: {},
  dressing: {
    fence: { post: ['#e8e0c8', '#fffdeb'], rail: '#d94a3a' },
    bale: { body: '#e8c35a', band: '#b8862e' },
    startArchS: 14, tents: [],
    startFlags: { count: 6, s0: 6, step: 9 }, finishFlags: { count: 8, ds0: -60, step: 10 },
  },
  crowd: { start: 40, finish: 70, ramp: 9, branchRamp: 6, hay: 10, canyon: 12, bridge: 7, meadow: 14 },
  hooks: {},
};
const isPlain = (o) => o && typeof o === 'object' && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype;
function resolveTrack(def) {
  const T = { ...def };
  for (const key of Object.keys(ENGINE_DEFAULTS)) {
    const d = ENGINE_DEFAULTS[key], v = def[key];
    if (v === undefined) T[key] = d;
    else if (isPlain(d) && isPlain(v)) {
      T[key] = { ...d, ...v };
      for (const k2 of Object.keys(d)) if (isPlain(d[k2]) && isPlain(v[k2])) T[key][k2] = { ...d[k2], ...v[k2] };
    } else T[key] = v;
  }
  T.course = { ...T.course };
  T.zones = def.zones.map((z) => ({ valley: 0.4, ...z, surface: { trail: 'dirt', ground: 'grass', rock: 'rock', ...(z.surface || {}) } }));
  T.branches = def.branches || [];
  return T;
}
async function loadTrack(id) {
  try {
    if (!/^[a-z0-9_-]+$/i.test(String(id))) throw new Error('bad track id');
    const m = await import(`./tracks/${id}.js`);
    const def = m.default || m.track;
    if (!def || !def.course || !Array.isArray(def.course.segments) || !Array.isArray(def.zones)) throw new Error('module has no valid TrackDef default export');
    return def;
  } catch (e) {
    if (id === FALLBACK_TRACK) throw e;
    console.warn(`[world] track '${id}' is not available (${e && e.message}); falling back to '${FALLBACK_TRACK}'`);
    return loadTrack(FALLBACK_TRACK);
  }
}

function boxFilter(a, r) {
  const n = a.length, out = new Float32Array(n), pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + a[i];
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - r), hi = Math.min(n - 1, i + r);
    out[i] = (pre[hi + 1] - pre[lo]) / (hi - lo + 1);
  }
  return out;
}

function buildCourse(seed, T) {
  const CO = T.course;
  const TOTAL_DROP = CO.totalDrop, FINISH_Y = CO.finishY, KICK_CLEAR = CO.kickClear;
  const JY = CO.jitter.yaw, JL = CO.jitter.len, JL0 = 1 - JL / 2;
  const r = mulberry32(seed * 31 + 7);
  const segs = CO.segments.map((sg) => ({
    ...sg,
    f: sg.f || {},
    yaw: sg.yaw + ((sg.f && sg.f.sw) ? 0 : (r() - 0.5) * JY),
    L: Math.round(sg.L * (JL0 + r() * JL)),
  }));
  let total = 0;
  for (const sg of segs) { sg.s0 = total; total += sg.L; sg.s1 = total; }
  const N = total + 1;
  const A = () => new Float32Array(N);
  const X = A(), Z = A(), YAW = A(), Y = A(), GR = A(), HW = A(), SH = A(), WALL = A(), VK = A(),
    GU = A(), CY = A(), RV = A(), BK = A(), ZF = A(), MD = A(), RL = A(), SW = A(), TAPE = A(), HAY = A(), BEACH = A(), CSL = A();
  const SEGI = new Int16Array(N);
  let yawPrev = segs[0].yaw * Math.PI / 180;
  let i = 0;
  for (let si = 0; si < segs.length; si++) {
    const sg = segs[si];
    const y1 = sg.yaw * Math.PI / 180;
    for (let j = 0; j < sg.L; j++, i++) {
      const t = (j + 0.5) / sg.L;
      YAW[i] = lerp(yawPrev, y1, smooth(0, 1, t));
      GR[i] = sg.gr;
      HW[i] = sg.hw;
      const f = sg.f;
      SH[i] = sg.sh != null ? sg.sh : f.meadow ? 10 : f.canyon ? 1.5 : f.sw ? 4.5 : f.bridge ? 3 : f.beach ? 12 : 7;
      WALL[i] = sg.hw + (sg.wall != null ? sg.wall : f.meadow ? 6 : f.canyon ? 1.2 : f.sw ? 5 : f.bridge ? 0.4 : f.beach ? 7 : f.start ? 6 : 12);
      VK[i] = T.zones[sg.z].valley;
      GU[i] = f.gully || 0;
      CY[i] = f.canyon ? 1 : 0;
      ZF[i] = sg.z;
      MD[i] = f.meadow ? 1 : 0;
      RL[i] = f.rollers ? 1 : 0;
      SW[i] = f.sw ? 1 : 0;
      TAPE[i] = f.tape ? 1 : 0;
      HAY[i] = f.hay ? 1 : 0;
      BEACH[i] = f.beach ? 1 : 0;
      CSL[i] = sg.cs || 0;
      RV[i] = f.bridge ? smooth(2, 9, j) * smooth(sg.L - 2, sg.L - 9, j) : 0;
      SEGI[i] = si;
    }
    yawPrev = y1;
  }
  // last sample copies the previous
  const last = N - 1;
  for (const arr of [YAW, GR, HW, SH, WALL, VK, GU, CY, RV, ZF, MD, RL, SW, TAPE, HAY, BEACH, CSL]) arr[last] = arr[last - 1];
  SEGI[last] = SEGI[last - 1];
  // Kickers sit on enforced straights: heading is frozen from 12 m before each lip to 62 m after it
  // (riders fly straight, so the landing must continue straight); the heading change is made up over the next 40 m.
  const kickS = [];
  for (const sg of segs) if (sg.f.kick) for (const [fr, lt, kind] of sg.f.kick) kickS.push({ s: Math.round(sg.s0 + fr * sg.L), lt, kind });
  {
    const wins = kickS.map((k) => [k.s - 12, k.s + KICK_CLEAR]).sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const w of wins) { const m = merged[merged.length - 1]; if (m && w[0] <= m[1] + 5) m[1] = Math.max(m[1], w[1]); else merged.push([...w]); }
    for (const [a0, b0] of merged) {
      const a = Math.max(1, a0), b = Math.min(last - 42, b0);
      const y0 = YAW[a], delta = YAW[b] - y0;
      for (let t = a; t <= b; t++) YAW[t] = y0;
      for (let t = b + 1; t <= b + 40; t++) YAW[t] -= delta * (1 - smooth(b, b + 40, t));
    }
  }
  // positions (exact 1 m steps)
  X[0] = 0; Z[0] = 0;
  for (let k = 0; k < last; k++) {
    const ym = YAW[k];
    X[k + 1] = X[k] - Math.sin(ym);
    Z[k + 1] = Z[k] - Math.cos(ym);
  }
  // smooth per-sample parameters
  const sHW = boxFilter(HW, 7);
  const bridgeSeg = segs.find((s) => s.f.bridge);
  for (let k = 0; k < N; k++) {
    // keep the bridge deck width exact
    if (bridgeSeg && k >= bridgeSeg.s0 && k <= bridgeSeg.s1) HW[k] = bridgeSeg.hw; else HW[k] = sHW[k];
  }
  const sm = (arr, rr) => { const o = boxFilter(arr, rr); arr.set(o); };
  sm(SH, 6); sm(WALL, 8); sm(VK, 30); sm(GU, 10); sm(CY, 12); sm(ZF, 40); sm(MD, 10); sm(RL, 6);
  sm(SW, 20); sm(BEACH, 20); sm(CSL, 25);
  // no rollers on kicker run-ups and landings
  for (const k of kickS) for (let t = Math.max(0, k.s - 30); t <= Math.min(last, k.s + KICK_CLEAR + 5); t++) RL[t] *= smooth(k.s - 14, k.s - 30, t) + smooth(k.s + KICK_CLEAR - 10, k.s + KICK_CLEAR + 5, t);
  // constant grade through every ramp window (30 m run-in, KICK_CLEAR m landing): no flat spot to overshoot onto
  for (const k of kickS) {
    const a = Math.max(0, k.s - 30), b = Math.min(last, k.s + KICK_CLEAR + 5);
    let g = 0; for (let t = a; t <= b; t++) g += GR[t]; g /= b - a + 1;
    for (let t = a; t <= b; t++) GR[t] = g;
  }
  // grade -> elevation
  const sGR = boxFilter(GR, 14);
  const finishS = total - CO.finishBack;
  const drops = [];
  for (const sg of segs) if (sg.f.drop) drops.push({ s: sg.s0 + sg.f.drop[0] * sg.L, h: sg.f.drop[1] });
  const dropSum = drops.reduce((a, d) => a + d.h, 0);
  let yy = 0;
  const Yraw = A();
  for (let k = 0; k < N; k++) { Yraw[k] = yy; yy -= sGR[k]; }
  const scale = (TOTAL_DROP - dropSum) / (-Yraw[finishS]);
  const dropAt = (s) => { let d = 0; for (const dr of drops) d += dr.h * smooth(dr.s, dr.s + 2.6, s); return d; };
  const Ybase = A();
  for (let k = 0; k < N; k++) Ybase[k] = Yraw[k] * scale - dropAt(k);
  const off = FINISH_Y - Ybase[finishS];
  for (let k = 0; k < N; k++) Ybase[k] += off;
  // smooth version for the mountain's base slope g(z)
  const Ysm = boxFilter(Ybase, 18);
  // rollers
  const RA = CO.rollers.amp, RP = CO.rollers.period, BG = CO.bank.gain, BM = CO.bank.max;
  for (let k = 0; k < N; k++) Y[k] = Ybase[k] + RA * RL[k] * Math.sin(k * Math.PI * 2 / RP);
  // banking from curvature: positive yaw rate = left turn = outside on the right (+lateral) is higher
  for (let k = 1; k < last; k++) BK[k] = clamp((YAW[k + 1] - YAW[k - 1]) * 0.5 * BG, -BM, BM);
  sm(BK, 8);
  for (let k = 0; k < N; k++) if (RV[k] > 0) BK[k] = 0;
  // zone boundaries (s where rounded zone changes)
  // kickers
  const jumps = [];
  const braidA = CO.braids.a, braidB = CO.braids.b;
  for (const { s, lt, kind } of kickS) {
    const lateral = lt === 'a' ? braidA(s) : lt === 'b' ? braidB(s) : lt;
    const yaw = YAW[s];
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    jumps.push({
      s, lateral, yaw, kind,
      x: X[s] + rx * lateral, z: Z[s] + rz * lateral,
      lip: 0.95 + r() * 0.35, len: 6.0, width: 3.6,
    });
  }
  return { segs, total, N, finishS, X, Z, YAW, Y, Ysm, HW, SH, WALL, VK, GU, CY, RV, BK, ZF, MD, SW, TAPE, HAY, BEACH, CSL, SEGI, jumps, drops, braidA, braidB, bridgeSeg };
}

// ---------------------------------------------------------------- textures
function tileNoiseCanvas(size, seed, cellsList, weights) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const r = mulberry32(seed);
  const chans = [];
  for (let c = 0; c < 3; c++) {
    const out = new Float32Array(size * size);
    for (let o = 0; o < cellsList.length; o++) {
      const cells = cellsList[o];
      const lat = new Float32Array(cells * cells);
      for (let i = 0; i < lat.length; i++) lat[i] = r();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, fy = (y / size) * cells;
        const xi = Math.floor(fx), yi = Math.floor(fy);
        const u = fx - xi, v = fy - yi;
        const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const x0 = xi % cells, x1 = (xi + 1) % cells, y0 = yi % cells, y1 = (yi + 1) % cells;
        const a = lat[y0 * cells + x0], b = lat[y0 * cells + x1], cc = lat[y1 * cells + x0], d = lat[y1 * cells + x1];
        out[y * size + x] += ((a + (b - a) * su) * (1 - sv) + (cc + (d - cc) * su) * sv) * weights[o];
      }
    }
    chans.push(out);
  }
  const wsum = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 3; c++) img.data[i * 4 + c] = clamp(chans[c][i] / wsum, 0, 1) * 255;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

async function loadFont() {
  try {
    const url = new URL('../art/lilita-one.woff2', import.meta.url);
    const ff = new FontFace('LilitaWorld', `url(${url})`);
    await Promise.race([ff.load(), new Promise((_, rej) => setTimeout(() => rej(new Error('font timeout')), 2500))]);
    document.fonts.add(ff);
    return 'LilitaWorld';
  } catch (e) { return 'Arial Black, Impact, sans-serif'; }
}

const INK = '#191535';
function bannerAtlas(font) {
  // 6 rows of 1024x128: OILY, SUN SPROUTS, FROG CAFE, PIRATE PAY, START, FINISH
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 768;
  const g = cv.getContext('2d');
  const row = (i, bg, fn) => {
    g.save(); g.translate(0, i * 128);
    g.fillStyle = bg; g.fillRect(0, 0, 1024, 128);
    fn(); g.restore();
    g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(4, i * 128 + 4, 1016, 120);
  };
  const text = (t, x, y, size, fill, stroke, align = 'center') => {
    g.font = `${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = size * 0.16; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(t, x, y); }
    g.fillStyle = fill; g.fillText(t, x, y);
  };
  row(0, '#ffdc24', () => {
    g.fillStyle = '#ff4060'; g.beginPath(); g.moveTo(120, 18); g.bezierCurveTo(160, 70, 165, 110, 120, 112); g.bezierCurveTo(75, 110, 80, 70, 120, 18); g.fill();
    g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
    text('OILY', 470, 66, 104, '#ff4060', INK);
    text('TANNING OIL', 830, 66, 44, INK, null);
  });
  row(1, '#7bea38', () => {
    g.fillStyle = '#fe9621'; g.beginPath(); g.arc(110, 64, 38, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fe9621'; g.lineWidth = 8;
    for (let a = 0; a < 8; a++) { const an = a * Math.PI / 4; g.beginPath(); g.moveTo(110 + Math.cos(an) * 46, 64 + Math.sin(an) * 46); g.lineTo(110 + Math.cos(an) * 60, 64 + Math.sin(an) * 60); g.stroke(); }
    text('SUN SPROUTS', 560, 66, 92, '#fffdeb', INK);
  });
  row(2, '#16a162', () => {
    g.fillStyle = '#7bea38'; g.beginPath(); g.ellipse(115, 70, 52, 40, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fffdeb'; g.beginPath(); g.arc(88, 38, 16, 0, Math.PI * 2); g.arc(142, 38, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(90, 40, 7, 0, Math.PI * 2); g.arc(140, 40, 7, 0, Math.PI * 2); g.fill();
    g.lineWidth = 5; g.strokeStyle = INK; g.beginPath(); g.arc(115, 78, 22, 0.2, Math.PI - 0.2); g.stroke();
    text('FROG CAFE', 580, 66, 96, '#ffdc24', INK);
  });
  row(3, INK, () => {
    for (let x = 0; x < 1024; x += 64) { g.fillStyle = '#c61d60'; g.fillRect(x, 0, 32, 14); g.fillRect(x + 32, 114, 32, 14); }
    g.fillStyle = '#fffdeb'; g.beginPath(); g.arc(112, 58, 34, 0, Math.PI * 2); g.fill(); g.fillRect(92, 80, 40, 22);
    g.fillStyle = INK; g.beginPath(); g.arc(99, 56, 9, 0, Math.PI * 2); g.arc(125, 56, 9, 0, Math.PI * 2); g.fill();
    text('PIRATE PAY', 580, 66, 96, '#ffdc24', '#c61d60');
  });
  row(4, '#ff4060', () => {
    for (let x = 0; x < 1024; x += 40) { g.fillStyle = '#ffdc24'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 20, 0); g.lineTo(x + 10, 16); g.fill(); }
    text('START', 512, 70, 110, '#ffdc24', INK);
    text('OILY PARTY DOWNHILL', 512, 112, 22, '#fffdeb', null);
  });
  row(5, '#fffdeb', () => {
    for (let x = 0; x < 1024; x += 32) for (let y = 0; y < 128; y += 32) if (((x + y) / 32) % 2 === 0) { g.fillStyle = INK; g.fillRect(x, y, 32, 32); }
    g.fillStyle = '#ffdc24'; g.fillRect(232, 16, 560, 96); g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(232, 16, 560, 96);
    text('FINISH', 512, 68, 100, '#ff4060', INK);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function cloudCanvas(seed) {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 256;
  const g = cv.getContext('2d');
  const r = mulberry32(seed + 99);
  for (let c = 0; c < 26; c++) {
    const cx = r() * 2048, base = 200 + r() * 30, w = 80 + r() * 220;
    for (let k = 0; k < 14; k++) {
      const x = cx + (r() - 0.5) * w, rad = 18 + r() * 40, y = base - r() * rad * 1.2;
      for (const dx of [-2048, 0, 2048]) {
        const gr = g.createRadialGradient(x + dx, y - rad * 0.3, rad * 0.1, x + dx, y, rad);
        gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.7, 'rgba(250,252,255,0.8)'); gr.addColorStop(1, 'rgba(240,246,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y, rad, 0, Math.PI * 2); g.fill();
      }
    }
  }
  // soft fade at the bottom so clouds sit in the haze
  const fade = g.createLinearGradient(0, 180, 0, 256);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, 180, 2048, 76);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------- geometry helpers
function paint(geo, hex) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = col(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
function jitterGeo(geo, amt, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    const f = 1 + (h - Math.floor(h) - 0.5) * amt;
    p.setXYZ(i, x * f, y * f, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}
function merge(list) {
  const g = mergeGeometries(list, false);
  g.computeBoundingSphere();
  return g;
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), EUL = new THREE.Euler();
function placed(geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  const g = geo.clone();
  EUL.set(rx, ry, rz, 'YXZ');
  M4.compose(V3.set(x, y, z), Q.setFromEuler(EUL), S3.set(sx, sy, sz));
  g.applyMatrix4(M4);
  return g;
}

function pineGeo() {
  return merge([
    paint(new THREE.CylinderGeometry(0.16, 0.26, 2.0, 5, 1, true).translate(0, 1.0, 0), '#6b4426'),
    paint(new THREE.ConeGeometry(1.7, 2.8, 7, 1, true).translate(0, 2.6, 0), '#1d5e33'),
    paint(new THREE.ConeGeometry(1.35, 2.4, 7, 1, true).translate(0, 3.9, 0), '#22703a'),
    paint(new THREE.ConeGeometry(0.95, 2.1, 7, 1, true).translate(0, 5.0, 0), '#2a8443'),
    paint(new THREE.ConeGeometry(0.5, 1.5, 6, 1, true).translate(0, 6.0, 0), '#349a4e'),
  ]);
}
function pineLoGeo() {
  return merge([
    paint(new THREE.ConeGeometry(1.6, 3.6, 5, 1, true).translate(0, 2.9, 0), "#1f6436"),
    paint(new THREE.ConeGeometry(1.0, 2.8, 5, 1, true).translate(0, 4.9, 0), "#2a8443"),
  ]);
}
function palmGeo(lo = false) {
  const parts = [];
  let px = 0, py = 0;
  const nseg = lo ? 2 : 4, sl = 7.2 / nseg;
  for (let i = 0; i < nseg; i++) {
    const seg = new THREE.CylinderGeometry(0.16 - i * 0.015, 0.22 - i * 0.015, sl, lo ? 4 : 5, 1, true);
    const lean = 0.08 + i * (0.27 / nseg);
    parts.push(paint(placed(seg, px + Math.sin(lean) * sl / 2, py + Math.cos(lean) * sl / 2, 0, 0, 1, 1, 1, 0, -lean), i % 2 ? "#9b6b3f" : "#86592f"));
    px += Math.sin(lean) * sl; py += Math.cos(lean) * sl;
  }
  // fronds
  const fronds = [];
  const nf = lo ? 5 : 7;
  for (let f = 0; f < nf; f++) {
    const a = f * Math.PI * 2 / nf + (f % 2) * 0.2;
    const L = 3.2 + (f % 3) * 0.3;
    const pos = [
      0, 0, 0, L * 0.45, 0.45, -0.55, L * 0.5, 0.6, 0,
      0, 0, 0, L * 0.5, 0.6, 0, L * 0.45, 0.45, 0.55,
      L * 0.45, 0.45, -0.55, L, -1.1, 0, L * 0.5, 0.6, 0,
      L * 0.5, 0.6, 0, L, -1.1, 0, L * 0.45, 0.45, 0.55,
    ];
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g = placed(g, px, py, 0, a);
    fronds.push(paint(g, f % 2 ? '#3fbf3a' : '#2fa03a'));
  }
  parts.push(...fronds);
  return merge(parts);
}
function rockGeo(seed) { return paint(jitterGeo(new THREE.IcosahedronGeometry(1, 0), 0.55, seed).scale(1, 0.7, 1), '#ffffff'); }
function bushGeo() {
  return merge([
    paint(jitterGeo(new THREE.IcosahedronGeometry(0.9, 0), 0.4, 3).scale(1, 0.75, 1).translate(0, 0.5, 0), '#3f9a33'),
    paint(jitterGeo(new THREE.IcosahedronGeometry(0.6, 0), 0.4, 5).translate(0.6, 0.45, 0.3), '#4fb03a'),
  ]);
}
function personGeos() {
  // three parts so each can take its own instance colour; facing -Z
  const skin = merge([
    paint(new THREE.IcosahedronGeometry(0.15, 0).scale(1, 1.1, 1).translate(0, 1.66, 0), '#ffffff'),
    paint(new THREE.CylinderGeometry(0.065, 0.06, 0.5, 5).translate(0, 0.25, 0).rotateZ(2.6).translate(-0.22, 1.42, 0), '#ffffff'),
    paint(new THREE.CylinderGeometry(0.065, 0.06, 0.5, 5).translate(0, 0.25, 0).rotateZ(-2.6).translate(0.22, 1.42, 0), '#ffffff'),
    paint(new THREE.CylinderGeometry(0.08, 0.06, 0.55, 5).translate(-0.1, 0.28, 0), '#ffffff'),
    paint(new THREE.CylinderGeometry(0.08, 0.06, 0.55, 5).translate(0.1, 0.28, 0), '#ffffff'),
  ]);
  const shirt = merge([
    paint(new THREE.CylinderGeometry(0.21, 0.18, 0.55, 6).translate(0, 1.22, 0), '#ffffff'),
    paint(new THREE.SphereGeometry(0.16, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.73, 0), '#ffffff'),
  ]);
  const shorts = paint(new THREE.CylinderGeometry(0.2, 0.2, 0.32, 6).translate(0, 0.84, 0), '#ffffff');
  return { skin, shirt, shorts };
}

// ---------------------------------------------------------------- main
export async function buildWorld(scene, { seed = 1, quality = 'high', track = FALLBACK_TRACK } = {}) {
  const TD = await loadTrack(track);
  const T = resolveTrack(TD);
  const HK = T.hooks;
  const hi = quality !== 'low';
  const rnd = mulberry32(seed * 9973 + 17);
  const noise = makeNoise(seed);
  const C = buildCourse(seed, T);
  const { N, X, Z, YAW, Y, Ysm, HW, SH, WALL, VK, GU, CY, RV, BK, ZF, MD, SW, TAPE, HAY, BEACH, CSL } = C;
  const finishS = C.finishS;
  const LASTK = N - 2;
  const ZONES = T.zones.map((z) => z.id);
  const NZ1 = ZONES.length - 1;
  const zoneAt = (k) => T.zones[clamp(Math.round(ZF[k]), 0, NZ1)];
  const TER = T.terrain, KICK_CLEAR = T.course.kickClear;
  const WATER = T.water, WLEV = WATER ? (WATER.level || 0) : -Infinity;
  const SNAME = T.surfaceNames;
  // ctx: the toolbox handed to track hooks (filled in as the build proceeds)
  const ctx = { THREE, T, track: TD, seed, hi, quality, rnd, noise, C, N, finishS, smooth, clamp, lerp, mulberry32, col, paint, placed, merge, jitterGeo };

  // ---------------- g(z): base slope from the smoothed trail elevation
  const ZTOP = Z[0], ZBOT = Z[N - 1];
  const GN = Math.ceil(ZTOP - ZBOT) + 2;
  const G = new Float32Array(GN);
  {
    let k = 0;
    for (let j = 0; j < GN; j++) {
      const z = ZTOP - j;
      while (k < N - 2 && Z[k + 1] > z) k++;
      const z0 = Z[k], z1 = Z[k + 1];
      const t = clamp((z0 - z) / Math.max(1e-6, z0 - z1), 0, 1);
      G[j] = lerp(Ysm[k], Ysm[k + 1], t);
    }
  }
  const GEND = G[GN - 1];
  const AST = TER.aboveStart, BFIN = TER.belowFinish;
  function gOfZ(z) {
    const u = ZTOP - z;
    if (u <= 0) { const v = -u * 0.45; return G[0] + AST * (1 - Math.exp(-v / AST)); }
    if (u >= GN - 1) { const v = u - (GN - 1); return GEND - (GEND - BFIN) * smooth(0, 140, v) - v * 0.01; }
    const j = u | 0, f = u - j;
    return G[j] + (G[j + 1] - G[j]) * f;
  }

  // ---------------- nearest-centreline raster
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let k = 0; k < N; k++) { minX = Math.min(minX, X[k]); maxX = Math.max(maxX, X[k]); minZ = Math.min(minZ, Z[k]); maxZ = Math.max(maxZ, Z[k]); }
  const RR = 140, GC = 2;
  const GX0 = Math.floor(minX - RR - 10), GZ0 = Math.floor(minZ - RR - 10);
  const GNX = Math.ceil((maxX + RR + 10 - GX0) / GC), GNZ = Math.ceil((maxZ + RR + 10 - GZ0) / GC);
  const IDX = new Int16Array(GNX * GNZ).fill(-1);
  const DST = new Float32Array(GNX * GNZ).fill(1e9);
  {
    const rc = Math.ceil(RR / GC);
    for (let k = 0; k < N; k += 2) {
      const cx = (X[k] - GX0) / GC, cz = (Z[k] - GZ0) / GC;
      const ix0 = Math.max(0, Math.floor(cx - rc)), ix1 = Math.min(GNX - 1, Math.ceil(cx + rc));
      const iz0 = Math.max(0, Math.floor(cz - rc)), iz1 = Math.min(GNZ - 1, Math.ceil(cz + rc));
      for (let iz = iz0; iz <= iz1; iz++) {
        const dz = (iz + 0.5) - cz, dz2 = dz * dz;
        const rowo = iz * GNX;
        for (let ix = ix0; ix <= ix1; ix++) {
          const dx = (ix + 0.5) - cx, d2 = dx * dx + dz2;
          if (d2 < DST[rowo + ix]) { DST[rowo + ix] = d2; IDX[rowo + ix] = k; }
        }
      }
    }
    const lim = (RR / GC) * (RR / GC);
    for (let i = 0; i < IDX.length; i++) if (DST[i] > lim) IDX[i] = -1;
  }
  await yieldUI();

  const LQ = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  function locate(x, z, out) {
    let i = -1;
    const gx = Math.floor((x - GX0) / GC), gz = Math.floor((z - GZ0) / GC);
    if (gx >= 0 && gx < GNX && gz >= 0 && gz < GNZ) i = IDX[gz * GNX + gx];
    if (i < 0) {
      let best = 1e30;
      for (let j = 0; j < N; j += 8) { const dx = X[j] - x, dz = Z[j] - z, d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; i = j; } }
    }
    const lo = Math.max(0, i - 5), hi = Math.min(N - 2, i + 5);
    let bd = 1e30, bj = lo, bt = 0;
    for (let j = lo; j <= hi; j++) {
      const ax = X[j], az = Z[j], ex = X[j + 1] - ax, ez = Z[j + 1] - az;
      let t = (x - ax) * ex + (z - az) * ez;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + ex * t - x, pz = az + ez * t - z, d2 = px * px + pz * pz;
      if (d2 < bd) { bd = d2; bj = j; bt = t; }
    }
    const ax = X[bj], az = Z[bj], ex = X[bj + 1] - ax, ez = Z[bj + 1] - az;
    const perp = (x - ax) * (-ez) + (z - az) * ex; // right = (-ez, ex)
    const along = (x - ax) * ex + (z - az) * ez;
    const d = Math.sqrt(bd);
    out.s = bj + bt;
    out.k = bj;
    out.d = d;
    out.lat = perp >= 0 ? d : -d;
    out.perp = perp;
    out.over = bj === 0 && along < 0 ? along : bj === N - 2 && along > 1 ? along - 1 : 0;
    return out;
  }

  // ---------------- base terrain (before any trail is carved)
  // uB = distance past the nearest branch's wall (Infinity when no branch is near), so the valley walls
  // do not rise over a branch corridor.
  const T_NOISE = TER.noise, T_DETAIL = TER.detail, T_VMAX = TER.valleyMax, T_RIDGE = TER.ridge;
  function baseAt(x, z, L, uB) {
    const lat = L.lat, d = L.d, k = L.k;
    const hw = HW[k], wall = WALL[k];
    const bw = BEACH[k];
    const nAmp = (0.3 + 0.7 * smooth(hw, wall + 30, d)) * (1 - 0.8 * bw);
    let base = gOfZ(z) + (noise.fbm(x * 0.014, z * 0.014, 3) * T_NOISE + noise.n2(x * 0.07 + 11, z * 0.07 - 3) * T_DETAIL) * nAmp;
    const u = Math.min(d - wall, uB) - 2;
    if (u > 0) {
      const rr = (u * u) / (u + 18);
      base += T_VMAX * (1 - Math.exp(-VK[k] * rr / T_VMAX));
      base += noise.ridge(x * 0.0045, z * 0.0045) * T_RIDGE * smooth(30, 320, u) * (1 - bw * 0.7);
    }
    if (CSL[k] !== 0) base += CSL[k] * lat * (1 - smooth(70, 150, d));
    if (GU[k] > 0) base += GU[k] * 1.5 * smooth(hw * 0.4, hw + 3, d);
    if (CY[k] > 0) base += CY[k] * (22 + 9 * noise.fbm(x * 0.05 + 5, z * 0.05, 2)) * smooth(hw + 0.5, hw + 5.5, d);
    const rv = RV[k];
    if (rv > 0) base -= rv * 15 * (1 - smooth(50, 110, d));
    return base;
  }

  // =================================================================== branches
  // Specs are in main-line terms (segment fractions), so they follow the course for any seed.
  //  trick: leaves the main line, runs a straight leg at lateral offset `lat` (ramps go there), comes back.
  //  alt:   follows the main line at lateral offset `lat` (curvy), tapering in and out.
  //  shortcut (chord): a straight chord from fromS to toS that skips a bend or hairpin.
  const segs = C.segs;
  const sOf = (i, f) => segs[i].s0 + f * segs[i].L;
  // branch endpoints: [segment, fraction, offset m] or a plain main-line s
  const sRef = (v) => (Array.isArray(v) ? sOf(v[0], v[1] || 0) + (v[2] || 0) : v);
  // course data is available to terrain.shape/color from here on (they run lazily, before hooks.setup)
  Object.assign(ctx, { X, Z, YAW, Y, HW, WALL, ZF, BK, segs, sOf, sRef });
  const DEF_SHAPE = { shortcut: 'chord', trick: 'leg', alt: 'follow' };
  const SPECS = T.branches.map((b) => {
    const sp = { hw: 4, wall: 3, sh: 4, risk: 0.5, lat: 20, ...b, from: sRef(b.from), to: sRef(b.to) };
    sp.shape = b.shape || (b.chord ? 'chord' : DEF_SHAPE[b.kind] || 'follow');
    sp.chord = sp.shape === 'chord';
    sp.profile = b.profile || (b.kind === 'trick' ? 'grade' : 'ground');
    return sp;
  });
  const mainPt = (s) => { const k = clamp(Math.floor(s), 0, LASTK), f = s - k; return [lerp(X[k], X[k + 1], f), lerp(Z[k], Z[k + 1], f), lerp(YAW[k], YAW[k + 1], f)]; };
  const mainOff = (s, lat) => { const [x, z, yaw] = mainPt(s); return [x + Math.cos(yaw) * lat, z - Math.sin(yaw) * lat]; };
  const mainY = (s) => { const k = clamp(Math.floor(s), 0, LASTK); return lerp(Y[k], Y[k + 1], s - k); };
  // replace polyline corners by circular arcs (radius R, limited by the neighbouring legs)
  function fillet(P, R) {
    const out = [P[0]];
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      let ux = a[0] - b[0], uz = a[1] - b[1], vx = c[0] - b[0], vz = c[1] - b[1];
      const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
      ux /= lu; uz /= lu; vx /= lv; vz /= lv;
      const cosang = clamp(ux * vx + uz * vz, -1, 1), ang = Math.acos(cosang); // interior angle
      const turn = Math.PI - ang;
      if (turn < 0.01) { out.push(b); continue; }
      const t = Math.min(R / Math.tan(ang / 2), lu * 0.48, lv * 0.48);
      const r = t * Math.tan(ang / 2);
      const p1 = [b[0] + ux * t, b[1] + uz * t], p2 = [b[0] + vx * t, b[1] + vz * t];
      let bx = ux + vx, bz = uz + vz; const bl = Math.hypot(bx, bz); bx /= bl; bz /= bl;
      const dc = r / Math.sin(ang / 2), cx = b[0] + bx * dc, cz = b[1] + bz * dc;
      let a1 = Math.atan2(p1[1] - cz, p1[0] - cx), a2 = Math.atan2(p2[1] - cz, p2[0] - cx);
      let da = a2 - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const n = Math.max(2, Math.ceil(Math.abs(da) * r / 1.5));
      for (let q = 0; q <= n; q++) { const aa = a1 + da * q / n; out.push([cx + Math.cos(aa) * r, cz + Math.sin(aa) * r]); }
    }
    out.push(P[P.length - 1]);
    return out;
  }
  function chaikin(P, it) {
    for (let n = 0; n < it; n++) {
      const o = [P[0]];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], b = P[i + 1];
        o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      o.push(P[P.length - 1]);
      P = o;
    }
    return P;
  }
  function resample(P) { // -> arrays at exactly 1 m spacing (last step shorter)
    const xs = [P[0][0]], zs = [P[0][1]];
    let carry = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let t = 1 - carry;
      while (t <= L) { xs.push(a[0] + (b[0] - a[0]) * t / L); zs.push(a[1] + (b[1] - a[1]) * t / L); t += 1; }
      carry = L - (t - 1);
    }
    const lb = P[P.length - 1];
    if (Math.hypot(xs[xs.length - 1] - lb[0], zs[zs.length - 1] - lb[1]) > 0.05) { xs.push(lb[0]); zs.push(lb[1]); }
    return { xs, zs };
  }
  const LQB = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  const branchesRT = [];
  {
    const bx = [], bz = [], by = [], byaw = [], bhw = [], bsh = [], bwall = [], bbk = [], bbi = [], btt = [];
    for (let bi = 0; bi < SPECS.length; bi++) {
      const sp = SPECS[bi];
      let P;
      if (sp.shape === 'chord') {
        const [x0, z0, y0] = mainPt(sp.from), [x1, z1, y1] = mainPt(sp.to);
        P = fillet([[x0, z0], [x0 - Math.sin(y0) * 7, z0 - Math.cos(y0) * 7], [x1 + Math.sin(y1) * 7, z1 + Math.cos(y1) * 7], [x1, z1]], sp.radius || 14);
      } else if (sp.shape === 'leg') {
        const tp = 20;
        P = fillet([mainOff(sp.from, 0), mainOff(sp.from + tp, sp.lat), mainOff(sp.to - tp, sp.lat), mainOff(sp.to, 0)], sp.radius || 18);
      } else if (sp.shape === 'path') {
        // control points in main-line terms; leave and rejoin along the main line's heading
        const [x0, z0, y0] = mainPt(sp.from), [x1, z1, y1] = mainPt(sp.to);
        const ctl = [[x0, z0], [x0 - Math.sin(y0) * 6, z0 - Math.cos(y0) * 6]];
        for (const [s, lat] of sp.path || []) ctl.push(mainOff(sRef(s), lat));
        ctl.push([x1 + Math.sin(y1) * 6, z1 + Math.cos(y1) * 6], [x1, z1]);
        P = fillet(ctl, sp.radius || 12);
      } else {
        const pts = [];
        const tp = 30;
        for (let s = sp.from; s <= sp.to + 0.01; s += 6) {
          const env = smooth(sp.from, sp.from + tp, s) * smooth(sp.to, sp.to - tp, s);
          pts.push(mainOff(s, sp.lat * env));
        }
        if (pts.length < 2 || Math.hypot(pts[pts.length - 1][0] - mainOff(sp.to, 0)[0], pts[pts.length - 1][1] - mainOff(sp.to, 0)[1]) > 0.1) pts.push(mainOff(sp.to, 0));
        P = chaikin(pts, 3);
      }
      const { xs, zs } = resample(P);
      const n = xs.length;
      // elevation: smoothed natural ground along the path, pinned to the main line at both ends,
      // plus the designed drop, then forced to keep descending (gravity racer: never climb)
      const raw = new Float32Array(n);
      for (let i = 0; i < n; i++) { locate(xs[i], zs[i], LQB); raw[i] = baseAt(xs[i], zs[i], LQB, -Infinity); }
      const sm = boxFilter(raw, 10);
      const yA = mainY(sp.from), yB = mainY(sp.to);
      const dropAt = (i) => (sp.drop ? sp.drop[1] * smooth(sp.drop[0] * (n - 1), sp.drop[0] * (n - 1) + 2.4, i) : 0);
      const c0 = yA - sm[0], c1 = yB - (sm[n - 1] - dropAt(n - 1));
      const yy = new Float32Array(n);
      for (let i = 0; i < n; i++) { const t = i / (n - 1); yy[i] = sm[i] - dropAt(i) + lerp(c0, c1, smooth(0, 1, t)); }
      // trick lines: constant grade end to end, so every ramp has a steady run-in and a landing that keeps falling away
      if (sp.profile === 'grade') for (let i = 0; i < n; i++) yy[i] = lerp(yA, yB, i / (n - 1));
      // keep descending at >= 3 %: forward pass, then backward pass anchored at the rejoin
      const g = 0.03;
      for (let i = 1; i < n; i++) yy[i] = Math.min(yy[i], yy[i - 1] - g);
      yy[n - 1] = yB;
      for (let i = n - 2; i >= 0; i--) yy[i] = Math.max(yy[i], yy[i + 1] + g);
      // blend the first/last 8 m into the main line height exactly
      for (let i = 0; i < Math.min(8, n); i++) { yy[i] = lerp(yA - g * i, yy[i], smooth(0, 8, i)); yy[n - 1 - i] = lerp(yB + g * i, yy[n - 1 - i], smooth(0, 8, i)); }
      const i0 = bx.length;
      for (let i = 0; i < n; i++) {
        const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1);
        bx.push(xs[i]); bz.push(zs[i]); by.push(yy[i]);
        byaw.push(Math.atan2(-(xs[ib] - xs[ia]), -(zs[ib] - zs[ia])));
        const endT = smooth(0, 10, i) * smooth(n - 1, n - 11, i);
        bhw.push(sp.hw); bsh.push(sp.sh); bwall.push(sp.hw + sp.wall * endT + 1.5 * (1 - endT));
        bbi.push(bi); btt.push(i);
      }
      // bank from curvature
      for (let i = 0; i < n; i++) {
        const ia = Math.max(0, i - 2), ib = Math.min(n - 1, i + 2);
        let dy = byaw[i0 + ib] - byaw[i0 + ia]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        bbk.push(clamp(dy / Math.max(1, ib - ia) * 30, -0.5, 0.5));
      }
      const length = n - 1 + (Math.hypot(xs[n - 1] - xs[n - 2], zs[n - 1] - zs[n - 2]) - 1);
      branchesRT.push({ ...sp, fromS: sp.from, toS: sp.to, i0, i1: bx.length - 1, n, length });
    }
    var BX = Float32Array.from(bx), BZ = Float32Array.from(bz), BY = Float32Array.from(by), BYAW = Float32Array.from(byaw);
    var BHW = Float32Array.from(bhw), BSH = Float32Array.from(bsh), BWALL = Float32Array.from(bwall), BBK = boxFilter(Float32Array.from(bbk), 4);
    var BBI = Int16Array.from(bbi), BTT = Float32Array.from(btt);
  }
  // branch raster (nearest branch sample within 60 m), same grid as the main raster
  const BIDX = new Int16Array(GNX * GNZ).fill(-1);
  {
    const D2 = new Float32Array(GNX * GNZ).fill(1e9);
    const rc = Math.ceil(60 / GC);
    for (let k = 0; k < BX.length; k++) {
      const cx = (BX[k] - GX0) / GC, cz = (BZ[k] - GZ0) / GC;
      const ix0 = Math.max(0, Math.floor(cx - rc)), ix1 = Math.min(GNX - 1, Math.ceil(cx + rc));
      const iz0 = Math.max(0, Math.floor(cz - rc)), iz1 = Math.min(GNZ - 1, Math.ceil(cz + rc));
      for (let iz = iz0; iz <= iz1; iz++) {
        const dz = (iz + 0.5) - cz, dz2 = dz * dz, row = iz * GNX;
        for (let ix = ix0; ix <= ix1; ix++) {
          const dx = (ix + 0.5) - cx, d2 = dx * dx + dz2;
          if (d2 < D2[row + ix] && d2 < rc * rc) { D2[row + ix] = d2; BIDX[row + ix] = k; }
        }
      }
    }
  }
  // where each branch is clear of the main trail (entry and exit), used for the boardwalk deck and the entrance arch
  {
    const LQX = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
    for (const br of branchesRT) {
      let a = 4, b = br.n - 5;
      for (; a < br.n - 4; a++) { const k = br.i0 + a; locate(BX[k], BZ[k], LQX); if (LQX.d > HW[LQX.k] + BHW[k] + 1.2) break; }
      for (; b > a; b--) { const k = br.i0 + b; locate(BX[k], BZ[k], LQX); if (LQX.d > HW[LQX.k] + BHW[k] + 1.2) break; }
      br.sepBt = a; br.sepEnd = b;
    }
  }
  const LB = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  function locateB(x, z, out) {
    out.found = false; out.d = Infinity;
    const gx = Math.floor((x - GX0) / GC), gz = Math.floor((z - GZ0) / GC);
    if (gx < 0 || gx >= GNX || gz < 0 || gz >= GNZ) return out;
    const i = BIDX[gz * GNX + gx];
    if (i < 0) return out;
    const br = branchesRT[BBI[i]];
    const lo = Math.max(br.i0, i - 5), hi = Math.min(br.i1 - 1, i + 5);
    let bd = 1e30, bj = lo, bt = 0;
    for (let j = lo; j <= hi; j++) {
      const ax = BX[j], az = BZ[j], ex = BX[j + 1] - ax, ez = BZ[j + 1] - az;
      const el2 = ex * ex + ez * ez || 1;
      let t = ((x - ax) * ex + (z - az) * ez) / el2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + ex * t - x, pz = az + ez * t - z, d2 = px * px + pz * pz;
      if (d2 < bd) { bd = d2; bj = j; bt = t; }
    }
    const ax = BX[bj], az = BZ[bj], ex = BX[bj + 1] - ax, ez = BZ[bj + 1] - az;
    const el = Math.hypot(ex, ez) || 1;
    const perp = ((x - ax) * (-ez) + (z - az) * ex) / el;
    const along = ((x - ax) * ex + (z - az) * ez) / el;
    const d = Math.sqrt(bd);
    out.found = true; out.bi = BBI[bj]; out.k = bj; out.bt = BTT[bj] + bt * el; out.d = d;
    out.perp = perp; out.lat = perp >= 0 ? d : -d;
    out.over = bj === br.i0 && along < 0 ? along : bj === br.i1 - 1 && along > el ? along - el : 0;
    return out;
  }
  function inBranchCorridor(x, z, pad = 0) { locateB(x, z, LB2); return LB2.found && LB2.over === 0 && LB2.d < BWALL[LB2.k] + pad; }
  const LB2 = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };

  // ---------------- raw terrain height: base + main carve + branch carve (+ the track's custom shaping)
  const SHAPE = TER.shape;
  const rawGround = SHAPE ? (x, z) => SHAPE(x, z, rawGround0(x, z), LQ, LB, ctx) : rawGround0;
  function rawGround0(x, z) {
    locate(x, z, LQ);
    locateB(x, z, LB);
    const uB = LB.found ? LB.d - BWALL[LB.k] : Infinity;
    const base = baseAt(x, z, LQ, uB);
    const s = LQ.s, lat = LQ.lat, d = LQ.d, k = LQ.k;
    const hw = HW[k], sh = SH[k];
    const rv = RV[k];
    // main trail cross-section
    const fr = s - k;
    let ty = Y[k] + (Y[k + 1] - Y[k]) * fr;
    const b = BK[k];
    const ln = lat / hw;
    ty += (lat * b > 0 ? b * lat : 0.3 * b * lat) + (0.25 + GU[k] * 0.45) * ln * ln;
    const chatter = noise.n2(x * 0.45, z * 0.45) * 0.07 + noise.n2(x * 0.033 + 3, z * 0.033 + 9) * 0.45;
    ty += chatter + 0.4 * smooth(hw - 2.2, hw - 0.2, d) * (1 - MD[k]);
    let w = 1 - smooth(hw, hw + sh, d);
    if (rv > 0) w *= 1 - smooth(0.03, 0.25, rv);
    if (LQ.over < -2) w *= 1 - smooth(2, 12, -LQ.over);
    // branch trail cross-section
    let wb = 0, tyb = 0;
    if (LB.found) {
      const kb = LB.k, bhw = BHW[kb];
      wb = 1 - smooth(bhw, bhw + BSH[kb], LB.d);
      if (LB.over !== 0) wb *= 1 - smooth(0, 6, Math.abs(LB.over));
      if (wb > 0) {
        const f = clamp(LB.bt - BTT[kb], 0, 1);
        tyb = BY[kb] + (BY[kb + 1] - BY[kb]) * f;
        const bb = BBK[kb], pl = LB.perp, lnb = pl / bhw;
        tyb += (pl * bb > 0 ? bb * pl : 0.3 * bb * pl) + 0.2 * lnb * lnb + chatter * 0.6 + 0.3 * smooth(bhw - 1.6, bhw - 0.2, LB.d);
        { const bb = branchesRT[LB.bi]; if (bb.deck) tyb -= 0.55 * smooth(bb.sepBt - 1, bb.sepBt + 5, LB.bt) * smooth(bb.sepEnd + 1, bb.sepEnd - 5, LB.bt); }
      }
    }
    const ws = w + wb;
    if (ws <= 0) return base;
    const tyc = (ty * w + tyb * wb) / ws;
    return base + (tyc - base) * Math.max(w, wb);
  }

  // ---------------- lazily cached 1 m height grid over the mesh region
  const MR = 230;
  const HX0 = Math.floor(minX - MR), HZ0 = Math.floor(minZ - MR);
  const HNX = Math.ceil(maxX + MR - HX0) + 1, HNZ = Math.ceil(maxZ + MR - HZ0) + 1;
  const HG = new Float32Array(HNX * HNZ).fill(NaN);
  function Hc(ix, iz) {
    const i = iz * HNX + ix;
    let h = HG[i];
    if (h !== h) { h = rawGround(HX0 + ix, HZ0 + iz); HG[i] = h; }
    return h;
  }
  // Smooth (C1) Catmull-Rom bicubic interpolation of the 1 m samples: no faceting creases for physics.
  // The render mesh uses the same samples with linear triangles, so visuals differ by a few cm at most.
  const crom = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  function groundAt(x, z) {
    const fx = x - HX0, fz = z - HZ0;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 1 || iz < 1 || ix >= HNX - 2 || iz >= HNZ - 2) return rawGround(x, z);
    const u = fx - ix, v = fz - iz;
    const r0 = crom(Hc(ix - 1, iz - 1), Hc(ix, iz - 1), Hc(ix + 1, iz - 1), Hc(ix + 2, iz - 1), u);
    const r1 = crom(Hc(ix - 1, iz), Hc(ix, iz), Hc(ix + 1, iz), Hc(ix + 2, iz), u);
    const r2 = crom(Hc(ix - 1, iz + 1), Hc(ix, iz + 1), Hc(ix + 1, iz + 1), Hc(ix + 2, iz + 1), u);
    const r3 = crom(Hc(ix - 1, iz + 2), Hc(ix, iz + 2), Hc(ix + 1, iz + 2), Hc(ix + 2, iz + 2), u);
    return crom(r0, r1, r2, r3, v);
  }
  function branchFrame(br, bt, out) {
    bt = clamp(bt, 0, br.length);
    const k = Math.min(br.i0 + Math.floor(bt), br.i1 - 1), f = clamp(bt - BTT[k], 0, 1);
    out.x = lerp(BX[k], BX[k + 1], f); out.z = lerp(BZ[k], BZ[k + 1], f);
    out.yaw = BYAW[k]; out.halfWidth = BHW[k]; out.k = k; out.by = lerp(BY[k], BY[k + 1], f);
    return out;
  }

  // =================================================================== ramps (main line + branches)
  // Each ramp is a set of analytic pieces in the ramp's frame: u along travel (0 = takeoff lip), v to the right.
  //  take: takeoff kicker; land: landing ramp (rotatable for hips); plat: step-up plateau; deck: wooden drop deck.
  const BRANCH_CLEAR = 62; // trick lines: ramps every 20 to 30 m, so the clear zone is the branch straight itself
  const jumps = [];
  function makeRamp(kind, x, z, yaw, s, branch, lateral = 0, o = {}) {
    const j = { kind, x, z, yaw, s, branch, lateral, clear: kind === "drop" ? 40 : branch ? BRANCH_CLEAR : KICK_CLEAR, fx: -Math.sin(yaw), fz: -Math.cos(yaw), rx: Math.cos(yaw), rz: -Math.sin(yaw), pieces: [] };
    const P = (p) => j.pieces.push(p);
    switch (kind) {
      case "kicker": P({ t: "take", L: 8, lip: (o.lip || 1.1) * 0.62, back: 1.4, w: 1.9 }); break;
      case "quarter": P({ t: "take", L: 5, lip: 1.0, back: 1.1, w: 1.8, wood: true }); break;
      case "double": P({ t: "take", L: 7, lip: 0.72, back: 0.8, w: 2 }); P({ t: "land", a: 16, H: 1.4, Ld: 12, w: 2.4, rot: 0 }); break;
      case "hip": P({ t: "take", L: 7, lip: 0.75, back: 0.8, w: 2 }); P({ t: "land", a: 13, H: 1.4, Ld: 12, w: 3.4, rot: 0.38 }); break;
      case "step-up": P({ t: "take", L: 7, lip: 0.78, back: 0.7, w: 2 }); P({ t: "plat", a: 11, H: 1.6, P: 9, T: 14, w: 2.7 }); break;
      case "gap": P({ t: "take", L: 8.5, lip: 1.0, back: 0.8, w: 2.2, wood: true }); P({ t: "land", a: 22, H: 2.0, Ld: 16, w: 2.7, rot: 0 }); break;
      case 'drop': P({ t: 'deck', L: 6, H: o.lip || 0.9, P: 2.5, w: 1.9, wood: true }); break;
    }
    if (branch && kind !== "drop") for (const p of j.pieces) if (p.t === "take") { p.lip *= 0.85; p.L *= 1.08; }
    // trick-line ramps sit 28 to 30 m apart, so their landings are shorter
    if (branch) for (const p of j.pieces) if (p.t === "land" || p.t === "plat") { p.a *= 0.75; if (p.Ld) p.Ld *= 0.7; if (p.P) { p.P *= 0.7; p.T *= 0.6; } }
    let u0 = 0, u1 = 0, wmax = 0;
    for (const p of j.pieces) {
      if (p.t === 'take') { u0 = Math.min(u0, -p.L); u1 = Math.max(u1, p.back); }
      if (p.t === 'deck') { u0 = Math.min(u0, -p.L); u1 = Math.max(u1, 0.3); }
      if (p.t === 'land') { u1 = Math.max(u1, p.a + 1 + p.Ld + p.w * Math.abs(Math.sin(p.rot))); p.c = Math.cos(p.rot); p.sn = Math.sin(p.rot); }
      if (p.t === 'plat') u1 = Math.max(u1, p.a + 1 + p.P + p.T);
      wmax = Math.max(wmax, p.w + 0.9 + (p.rot ? (1 + p.Ld) * Math.abs(Math.sin(p.rot)) : 0));
    }
    j.u0 = u0; j.u1 = u1; j.wmax = wmax;
    j.r2 = Math.max(u0 * u0, u1 * u1) + wmax * wmax;
    // marker ramps (no pieces): launch spots built by the track itself (a deck edge, a stair lip); o gives the metadata
    const take = j.pieces.find((p) => p.t === 'take' || p.t === 'deck') || { lip: o.lip || 0.5, L: o.len || 4, w: (o.width || 4) / 2 };
    if (!j.pieces.length && o.clear != null) j.clear = o.clear;
    j.lip = take.lip || take.H;
    j.len = take.L;
    j.width = take.w * 2;
    const land = j.pieces.find((p) => p.t === 'land' || p.t === 'plat');
    j.gap = land ? land.a : 0;
    j.landH = land ? land.H : 0;
    jumps.push(j);
    return j;
  }
  function pieceH(p, u, v) {
    if (p.t === 'take') {
      if (u < -p.L || u > p.back) return 0;
      const sd = 1 - smooth(p.w, p.w + 0.9, Math.abs(v));
      if (sd <= 0) return 0;
      if (u <= 0) { const t = (u + p.L) / p.L; return p.lip * t * t * sd; }
      return p.lip * (1 - u / p.back) * sd;
    }
    if (p.t === 'deck') {
      if (u < -p.L || u > 0.3) return 0;
      const sd = 1 - smooth(p.w, p.w + 0.6, Math.abs(v));
      if (sd <= 0) return 0;
      if (u <= -p.P) return p.H * (u + p.L) / (p.L - p.P) * sd;
      if (u <= 0) return p.H * sd;
      return p.H * (1 - u / 0.3) * sd;
    }
    if (p.t === 'land') {
      const du = u - p.a;
      const lu = du * p.c + v * p.sn, lv = -du * p.sn + v * p.c;
      if (lu < 0 || lu > 1 + p.Ld) return 0;
      const sd = 1 - smooth(p.w, p.w + 0.9, Math.abs(lv));
      if (sd <= 0) return 0;
      return (lu <= 1 ? p.H * lu : p.H * (1 - (lu - 1) / p.Ld)) * sd;
    }
    if (p.t === 'plat') {
      const lu = u - p.a;
      if (lu < 0 || lu > 1 + p.P + p.T) return 0;
      const sd = 1 - smooth(p.w, p.w + 0.9, Math.abs(v));
      if (sd <= 0) return 0;
      return (lu <= 1 ? p.H * lu : lu <= 1 + p.P ? p.H : p.H * (1 - (lu - 1 - p.P) / p.T)) * sd;
    }
    return 0;
  }
  function rampAt(j, x, z) {
    const dx = x - j.x, dz = z - j.z;
    const u = dx * j.fx + dz * j.fz, v = dx * j.rx + dz * j.rz;
    if (u < j.u0 - 0.1 || u > j.u1 + 0.1 || Math.abs(v) > j.wmax) return 0;
    let h = 0;
    for (let i = 0; i < j.pieces.length; i++) { const q = pieceH(j.pieces[i], u, v); if (q > h) h = q; }
    return h;
  }
  function kickAt(x, z) {
    let h = 0;
    for (let i = 0; i < jumps.length; i++) {
      const j = jumps[i];
      const dx = x - j.x, dz = z - j.z;
      if (dx * dx + dz * dz > j.r2) continue;
      const r = rampAt(j, x, z);
      if (r > h) h = r;
    }
    return h;
  }
  // landing corridor: 8 m before to 62 m after each lip, 10.5 m either side of the ramp line, kept free of colliders
  function inKickZone(x, z) {
    for (let i = 0; i < jumps.length; i++) {
      const j = jumps[i], dx = x - j.x, dz = z - j.z;
      const u = dx * j.fx + dz * j.fz;
      if (u < Math.min(-8, j.u0 - 2) || u > j.clear) continue;
      if (Math.abs(dx * j.rx + dz * j.rz) < 10.5) return true;
    }
    return false;
  }
  // main-line ramps (straights enforced in buildCourse)
  const MAIN_KINDS = T.course.mainRamps;
  C.jumps.forEach((mj, i) => makeRamp(mj.kind || MAIN_KINDS[i % MAIN_KINDS.length], mj.x, mj.z, mj.yaw, mj.s, null, mj.lateral, { lip: mj.lip }));
  // branch ramps: on the longest straight run of each trick branch; drops on shortcuts
  const BF = {};
  for (const br of branchesRT) {
    branchFrame(br, Math.min(14, br.length / 3), BF);
    { const [mx, mz, my] = mainPt(br.fromS); br.side = ((BF.x - mx) * Math.cos(my) - (BF.z - mz) * Math.sin(my)) < 0 ? -1 : 1; }
  }
  for (const br of branchesRT) {
    const eqS = (bt) => br.fromS + (br.toS - br.fromS) * bt / br.length;
    if (br.ramps) {
      // longest run where heading stays within 1.5 degrees
      let best = [0, 0];
      for (let a = 0; a < br.n; a++) {
        let b = a;
        while (b + 1 < br.n && Math.abs(BYAW[br.i0 + b + 1] - BYAW[br.i0 + a]) < 0.026) b++;
        if (b - a > best[1] - best[0]) best = [a, b];
        a = Math.max(a, b - 1);
      }
      br.straight = best;
      const nR = br.ramps.length;
      const first = best[0] + 16;
      const lastMax = best[1] - 45; // keep >= 45 m of straight beyond the last lip
      const sp = clamp((lastMax - first) / Math.max(1, nR - 1), 24, 32);
      br.ramps.forEach((kind, q) => {
        const bt = br.rampBt && br.rampBt[q] != null ? br.rampBt[q] : first + q * sp;
        branchFrame(br, bt, BF);
        makeRamp(kind, BF.x, BF.z, BF.yaw, eqS(bt), br.id, 0);
      });
    }
    if (br.drop) {
      const bt = br.drop[0] * (br.n - 1);
      branchFrame(br, bt - 0.4, BF);
      const j = makeRamp('drop', BF.x, BF.z, BF.yaw, eqS(bt), br.id, 0, { lip: 0.6 });
      j.lip += br.drop[1]; // the rock ledge below the wooden lip adds to the drop height
    }
  }
  for (const j of jumps) j.y = groundAt(j.x, j.z) + j.lip;

  // bridge deck
  const BRS0 = C.bridgeSeg ? C.bridgeSeg.s0 : -1, BRS1 = C.bridgeSeg ? C.bridgeSeg.s1 : -1;
  const DECK_HALF = C.bridgeSeg && C.bridgeSeg.deckHalf != null ? C.bridgeSeg.deckHalf : 3.0;
  function deckY(s) { const k = clamp(Math.floor(s), 0, LASTK); return lerp(Y[k], Y[k + 1], s - k) + 0.12; }
  const HAS_DECK = branchesRT.some((b) => b.deck);

  // ---------------- overlays: exact walkable heights the heightfield cannot hold (decks, roofs, stairs) + ceilings
  // Stored in a coarse 16 m bucket grid. Deck: { x0, z0, x1, z1, height(x, z) -> y | NaN, surface }.
  // Trail overlay: { branch, from, to, halfWidth, dy(t, lat, s) -> metres added, surface } (t = metres along
  // the trail from `from`, s = main-equivalent progress). Ceiling: { x0, z0, x1, z1, height(x, z) -> y | NaN }.
  const OV_C = 16, OVB = new Map(), CEB = new Map();
  let OV_N = 0, CE_N = 0;
  const ovKey = (ix, iz) => ix * 100003 + iz;
  function ovInsert(map, o) {
    for (let ix = Math.floor(o.x0 / OV_C); ix <= Math.floor(o.x1 / OV_C); ix++) for (let iz = Math.floor(o.z0 / OV_C); iz <= Math.floor(o.z1 / OV_C); iz++) {
      const key = ovKey(ix, iz); if (!map.has(key)) map.set(key, []); map.get(key).push(o);
    }
  }
  const LQO = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 }, LBO = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  const OVR = { h: -Infinity, surface: null }; // result of the last overlayAt
  // highest overlay surface at (x, z) given the ground height g; OVR.h = -Infinity when none applies
  function overlayAt(x, z, g) {
    OVR.h = -Infinity; OVR.surface = null;
    const list = OVB.get(ovKey(Math.floor(x / OV_C), Math.floor(z / OV_C)));
    if (!list) return OVR;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1) continue;
      let h = NaN;
      if (o.trail) {
        let t, lat, s;
        if (o.branch) {
          locateB(x, z, LBO);
          if (!LBO.found || LBO.over !== 0 || branchesRT[LBO.bi] !== o.br) continue;
          t = LBO.bt - o.from; lat = LBO.perp; s = o.br.fromS + (o.br.toS - o.br.fromS) * LBO.bt / o.br.length;
        } else {
          locate(x, z, LQO);
          if (LQO.over !== 0) continue;
          t = LQO.s - o.from; lat = LQO.perp; s = LQO.s;
        }
        if (t < 0 || t > o.to - o.from || Math.abs(lat) > o.halfWidth) continue;
        h = g + o.dy(t, lat, s);
      } else h = o.height(x, z);
      if (h > OVR.h) { OVR.h = h; OVR.surface = o.surface || null; }
    }
    return OVR;
  }
  function addDeck(o) { o = { surface: SNAME.deck, ...o }; ovInsert(OVB, o); OV_N++; return o; }
  function addTrailOverlay(o) {
    const br = o.branch ? branchesRT.find((b) => b.id === o.branch) : null;
    if (o.branch && !br) throw new Error('addTrailOverlay: unknown branch ' + o.branch);
    o = { halfWidth: 4, surface: null, ...o, trail: true, br };
    // bounding box from the trail samples between from and to
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const pad = o.halfWidth + 2;
    if (br) for (let i = br.i0 + Math.max(0, Math.floor(o.from)); i <= Math.min(br.i1, br.i0 + Math.ceil(o.to)); i++) { x0 = Math.min(x0, BX[i]); x1 = Math.max(x1, BX[i]); z0 = Math.min(z0, BZ[i]); z1 = Math.max(z1, BZ[i]); }
    else for (let i = Math.max(0, Math.floor(o.from)); i <= Math.min(N - 1, Math.ceil(o.to)); i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); z0 = Math.min(z0, Z[i]); z1 = Math.max(z1, Z[i]); }
    Object.assign(o, { x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad });
    ovInsert(OVB, o); OV_N++;
    return o;
  }
  function addCeiling(o) { ovInsert(CEB, o); CE_N++; return o; }
  // lowest ceiling above (x, z), Infinity when open sky (for cameras; riders are never blocked by ceilings)
  function ceilingAt(x, z) {
    if (!CE_N) return Infinity;
    const list = CEB.get(ovKey(Math.floor(x / OV_C), Math.floor(z / OV_C)));
    let c = Infinity;
    if (list) for (const o of list) { if (x < o.x0 || x > o.x1 || z < o.z0 || z > o.z1) continue; const h = o.height(x, z); if (h < c) c = h; }
    return c;
  }

  const LQ2 = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  const LB3 = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  function heightAt(x, z) {
    if (OV_N) { const g = groundAt(x, z); const h0 = heightAt0(x, z, g), o = overlayAt(x, z, g).h; return o > h0 ? o : h0; }
    return heightAt0(x, z, groundAt(x, z));
  }
  function heightAt0(x, z, g) {
    let h = g + kickAt(x, z);
    const gx = Math.floor((x - GX0) / GC), gz = Math.floor((z - GZ0) / GC);
    if (gx >= 0 && gx < GNX && gz >= 0 && gz < GNZ) {
      const ci = gz * GNX + gx;
      const i = IDX[ci];
      if (i >= BRS0 - 6 && i <= BRS1 + 6 && i >= 0) {
        locate(x, z, LQ2);
        if (LQ2.s >= BRS0 && LQ2.s <= BRS1 && Math.abs(LQ2.perp) <= DECK_HALF) h = Math.max(h, deckY(LQ2.s));
      }
      const bi = BIDX[ci];
      if (HAS_DECK && bi >= 0 && branchesRT[BBI[bi]].deck) {
        locateB(x, z, LB3);
        if (LB3.found && LB3.over === 0 && Math.abs(LB3.perp) <= BHW[LB3.k] && LB3.bt > branchesRT[LB3.bi].sepBt && LB3.bt < branchesRT[LB3.bi].sepEnd) {
          const f = clamp(LB3.bt - BTT[LB3.k], 0, 1);
          h = Math.max(h, lerp(BY[LB3.k], BY[LB3.k + 1], f) + 0.14);
        }
      }
    }
    return h;
  }
  function normalAt(x, z, out = {}) {
    const e = 0.5;
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    let nx = -hx, ny = 2 * e, nz = -hz;
    const l = Math.hypot(nx, ny, nz);
    out.x = nx / l; out.y = ny / l; out.z = nz / l;
    return out;
  }

  // dirt mask (shared by colours and surfaceAt)
  function dirtMask(s, lat, k, x, z) {
    const hw = HW[k];
    const e = noise.n2(x * 0.25, z * 0.25) * 0.7;
    const al = Math.abs(lat);
    let m = smooth(hw + 0.8, hw - 0.8, al + e);
    const md = MD[k];
    if (md > 0) {
      const bwid = 3.0;
      const mm = Math.max(
        smooth(bwid + 0.8, bwid - 0.8, al + e),
        smooth(bwid + 0.8, bwid - 0.8, Math.abs(lat - C.braidA(s)) + e),
        smooth(bwid + 0.8, bwid - 0.8, Math.abs(lat - C.braidB(s)) + e),
      );
      m = m * (1 - md) + Math.min(m, mm) * md;
    }
    return m;
  }
  // is (x,z) on the branch rather than the main line? (relative to each trail's half width)
  function onBranch(Lm, Lb) {
    return Lb.found && Lb.over === 0 && Lb.d <= BWALL[Lb.k] && (Lb.d - BHW[Lb.k]) < (Lm.d - HW[Lm.k]);
  }

  const LQ3 = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  const LB4 = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  const NTMP = { x: 0, y: 1, z: 0 };
  const BEACH_T = T.beach, BEACH_MINZ = BEACH_T ? BEACH_T.minZone : Infinity, WSURF = WATER ? (WATER.surface || 'water') : 'water';
  const SURF_HOOK = HK.surface;
  // returns a surface name; race.js maps names to grip/roll (world.surfaces carries the track's values)
  function surfaceAt(x, z) {
    let name;
    if (OV_N) {
      const g = groundAt(x, z), o = overlayAt(x, z, g);
      if (o.surface && o.h >= heightAt0(x, z, g) - 1e-6) { name = o.surface; if (SURF_HOOK) locate(x, z, LQ3); }
    }
    if (!name) name = surfaceAt0(x, z);
    return SURF_HOOK ? SURF_HOOK(x, z, name, LQ3, ctx) : name;
  }
  function surfaceAt0(x, z) {
    locate(x, z, LQ3);
    locateB(x, z, LB4);
    const k = LQ3.k, s = LQ3.s;
    if (s >= BRS0 && s <= BRS1 && Math.abs(LQ3.perp) <= DECK_HALF) return SNAME.deck;
    const kick = kickAt(x, z);
    const zs = zoneAt(k).surface;
    if (onBranch(LQ3, LB4) && Math.abs(LB4.perp) <= BHW[LB4.k] + 0.3) {
      const br = branchesRT[LB4.bi];
      if (br.deck && LB4.bt > br.sepBt && LB4.bt < br.sepEnd) return SNAME.deck;
      if (kick > 0.02) return SNAME.ramp;
      return br.surface || zs.trail;
    }
    const h = groundAt(x, z);
    if (h < WLEV + 0.15) return WSURF;
    if (RV[k] > 0.2 && h < Y[k] - 11.5 && LQ3.d < 110) return 'water';
    if (kick > 0.02) return SNAME.ramp;
    if (BEACH[k] > 0.5 && ZF[k] > BEACH_MINZ) return BEACH_T.surface;
    if (dirtMask(s, LQ3.lat, k, x, z) > 0.5) return zs.trail;
    if (CY[k] > 0.5 && LQ3.d > HW[k] + 1.2) return zs.rock;
    normalAt(x, z, NTMP);
    if (NTMP.y < 0.72) return zs.rock;
    return zs.ground;
  }

  const LB5 = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  function courseAt(x, z, out = {}) {
    locate(x, z, out);
    locateB(x, z, LB5);
    if (onBranch(out, LB5)) {
      const br = branchesRT[LB5.bi];
      out.branch = br.id;
      out.bt = LB5.bt;
      out.s = br.fromS + (br.toS - br.fromS) * LB5.bt / br.length;
      out.lateral = LB5.perp;
      out.halfWidth = BHW[LB5.k];
      out.onTrail = Math.abs(LB5.perp) <= BHW[LB5.k];
      out.outOfBounds = OOB_HOOK ? !!OOB_HOOK(x, z, out, false, ctx) : false;
      return out;
    }
    const k = out.k;
    out.branch = null;
    out.bt = 0;
    out.lateral = out.perp;
    out.halfWidth = HW[k];
    out.onTrail = Math.abs(out.perp) <= HW[k] && out.over === 0;
    let oob = out.d > WALL[k] + 1 || out.over < -12 || out.over > 80;
    if (out.s >= BRS0 + 2 && out.s <= BRS1 - 2 && Math.abs(out.perp) > DECK_HALF + 0.4) oob = true;
    if (oob && LB5.found && LB5.over === 0 && LB5.d <= BWALL[LB5.k] + 1) oob = false; // inside a branch corridor
    out.outOfBounds = OOB_HOOK ? !!OOB_HOOK(x, z, out, oob, ctx) : oob;
    return out;
  }
  const OOB_HOOK = HK.outOfBounds;

  const branchById = {};
  for (const b of branchesRT) branchById[b.id] = b;
  function frameAt(s, out = {}, branchId = null) {
    const br = branchId ? branchById[branchId] : null;
    if (br) {
      const bt = clamp((s - br.fromS) / (br.toS - br.fromS), 0, 1) * br.length;
      branchFrame(br, bt, out);
      out.y = heightAt(out.x, out.z);
      out.zone = ZONES[clamp(Math.round(ZF[clamp(Math.floor(s), 0, LASTK)]), 0, NZ1)];
      out.branch = br.id; out.bt = bt;
      return out;
    }
    s = clamp(s, 0, N - 1.0001);
    const k = Math.min(Math.floor(s), LASTK), f = s - k;
    out.x = lerp(X[k], X[k + 1], f);
    out.z = lerp(Z[k], Z[k + 1], f);
    out.y = s >= BRS0 && s <= BRS1 ? Math.max(groundAt(out.x, out.z), deckY(s)) : groundAt(out.x, out.z) + kickAt(out.x, out.z);
    if (OV_N) out.y = Math.max(out.y, overlayAt(out.x, out.z, groundAt(out.x, out.z)).h);
    out.yaw = lerp(YAW[k], YAW[k + 1], f);
    out.halfWidth = lerp(HW[k], HW[k + 1], f);
    out.zone = ZONES[clamp(Math.round(ZF[k]), 0, NZ1)];
    out.branch = null; out.bt = 0;
    return out;
  }
  function mapPolylines() {
    const main = [];
    for (let s = 0; s < N; s += 10) main.push([X[s], Z[s]]);
    main.push([X[N - 1], Z[N - 1]]);
    const brs = branchesRT.map((b) => {
      const pts = [];
      for (let i = b.i0; i <= b.i1; i += 10) pts.push([BX[i], BZ[i]]);
      pts.push([BX[b.i1], BZ[b.i1]]);
      return { id: b.id, kind: b.kind, pts };
    });
    return { main, branches: brs };
  }

  function startGrid(i) {
    const s = 10 - (i >> 1) * 3.0 - (i & 1) * 1.5;
    const f = frameAt(Math.max(1, s));
    const lat = [-3.2, 3.2, -1.0, 1.0][i & 3] * (i < 4 ? 1 : 1.5);
    const x = f.x + Math.cos(f.yaw) * lat, z = f.z - Math.sin(f.yaw) * lat;
    return { x, y: heightAt(x, z), z, yaw: f.yaw };
  }

  // =================================================================== track setup hook (queries exist, no visuals yet)
  const colliders = [];
  // a wall or rail as a chain of circle colliders (race.js only knows circles): spacing <= r so nothing slips through
  function addWall(x0, z0, x1, z1, r = 0.35, kind = 'wall', h) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / r));
    for (let i = 0; i <= n; i++) { const c = { x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), r, kind }; if (h != null) c.h = h; colliders.push(c); }
  }
  // a launch marker for a jump the track built itself (deck edge, stair lip, roof gap): listed in world.jumps
  function addJump(o) {
    const j = makeRamp(o.kind || 'marker', o.x, o.z, o.yaw, o.s, o.branch || null, o.lateral || 0, o);
    j.y = o.y != null ? o.y : heightAt(o.x, o.z);
    if (o.gap != null) j.gap = o.gap;
    if (o.landH != null) j.landH = o.landH;
    return j;
  }
  // put a regular ramp on the main line (s, lateral) or on a branch (branch id, bt metres along it)
  function addRamp(kind, o = {}) {
    let x, z, yaw, s;
    if (o.branch) {
      const br = branchById[o.branch]; branchFrame(br, o.bt, BF);
      x = BF.x + Math.cos(BF.yaw) * (o.lateral || 0); z = BF.z - Math.sin(BF.yaw) * (o.lateral || 0); yaw = BF.yaw; s = br.fromS + (br.toS - br.fromS) * o.bt / br.length;
    } else {
      const [mx, mz, my] = mainPt(o.s); x = mx + Math.cos(my) * (o.lateral || 0); z = mz - Math.sin(my) * (o.lateral || 0); yaw = my; s = o.s;
    }
    const j = makeRamp(kind, x, z, yaw, s, o.branch || null, o.lateral || 0, o);
    j.y = groundAt(j.x, j.z) + j.lip;
    return j;
  }
  Object.assign(ctx, {
    X, Z, YAW, Y, HW, WALL, ZF, BK, segs, zones: T.zones, branches: branchesRT, branchById, jumps, colliders,
    locate, locateB, rawGround, groundAt, heightAt, normalAt, surfaceAt, courseAt, frameAt, kickAt, inKickZone,
    inBranchCorridor, mainPt, mainOff, mainY, branchFrame, sOf, sRef,
    addDeck, addTrailOverlay, addCeiling, addWall, addJump, addRamp,
    addCollider: (x, z, r, kind = 'post', h) => { const c = { x, z, r, kind }; if (h != null) c.h = h; colliders.push(c); return c; },
  });
  if (HK.setup) await HK.setup(ctx);

  // =================================================================== visuals
  const uTime = { value: 0 };
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  const font = await loadFont();
  const SKY = T.sky;

  // ---------------- sky, fog, lights
  const HORIZON = col(SKY.horizon), ZENITH = col(SKY.zenith);
  scene.fog = new THREE.Fog(col(SKY.fog.color), SKY.fog.near, SKY.fog.far);
  scene.background = col(SKY.background);
  const sunDir = new THREE.Vector3(...SKY.sun.dir).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHor: { value: HORIZON }, uZen: { value: ZENITH }, uSea: { value: col(SKY.below) }, uSun: { value: sunDir } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }',
    fragmentShader: `uniform vec3 uHor, uZen, uSea, uSun; varying vec3 vD;
      void main(){ float h = vD.y; vec3 c = mix(uHor, uZen, pow(clamp(h,0.0,1.0), 0.55));
        c = mix(c, uSea, smoothstep(0.0,-0.04,h));
        float sd = max(dot(normalize(vD), normalize(uSun)), 0.0);
        c += vec3(1.0,0.85,0.55)*pow(sd, 18.0)*0.35 + vec3(1.0,0.95,0.8)*smoothstep(0.9993,0.9997,sd)*2.0;
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  root.add(sky);
  // cloud band
  const clouds = new THREE.Mesh(
    new THREE.CylinderGeometry(1500, 1500, 300, 48, 1, true),
    new THREE.MeshBasicMaterial({ map: cloudCanvas(seed), transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }),
  );
  clouds.material.map.repeat.set(3, 1);
  clouds.frustumCulled = false; clouds.renderOrder = -8;
  clouds.visible = SKY.clouds !== false;
  root.add(clouds);
  // distant mountain ring (silhouettes), gap toward -Z for the sea
  const RING = SKY.ring || { top: '#000000', mid: '#000000', bot: '#000000', snow: '#000000', snowLine: 250, gap: true };
  const ring = (() => {
    const segs = 220, pos = [], cols = [], idx = [];
    const top = col(RING.top), mid = col(RING.mid), bot = col(RING.bot), snow = col(RING.snow);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const dx = Math.sin(a), dz = Math.cos(a); // a=0 -> +Z (behind)
      const seaGap = RING.gap ? smooth(0.35, 0.8, -dz) : 0; // facing -Z
      const n = noise.ridge(Math.cos(a) * 3 + 50, Math.sin(a) * 3 + 50);
      const h = (60 + 340 * n * n + 60 * noise.n2(i * 0.31, 7)) * (1 - seaGap) - 30 * seaGap;
      const R = 1350;
      pos.push(dx * R, -60, dz * R, dx * R, h, dz * R);
      cols.push(bot.r, bot.g, bot.b);
      const c = h > RING.snowLine ? snow : top.clone().lerp(mid, 0.4 * noise.n2(i * 0.7, 3) + 0.3);
      cols.push(c.r, c.g, c.b);
      if (i < segs) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = -9;
    return m;
  })();
  ring.visible = SKY.ring !== false;
  root.add(ring);

  const sun = new THREE.DirectionalLight(col(SKY.sun.color), SKY.sun.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
  const sc = sun.shadow.camera;
  sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  root.add(sun);
  root.add(sun.target);
  const hemi = new THREE.HemisphereLight(col(SKY.hemi.sky), col(SKY.hemi.ground), SKY.hemi.intensity);
  root.add(hemi);

  // ---------------- terrain materials
  const detailTex = new THREE.CanvasTexture(tileNoiseCanvas(256, seed + 5, [8, 16, 32, 64], [0.35, 0.3, 0.2, 0.15]));
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.colorSpace = THREE.NoColorSpace;
  detailTex.anisotropy = 8;
  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  terrainMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detailTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aCourse; varying vec3 vCourse; varying vec2 vWXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCourse = aCourse; vWXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vCourse; varying vec2 vWXZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float d1 = texture2D(uDetail, vWXZ*0.23).r;
        float d2 = texture2D(uDetail, vWXZ*0.031 + vec2(0.37,0.11)).g;
        float d3 = texture2D(uDetail, vWXZ*1.35).b;
        float det = d1*0.45 + d2*0.35 + d3*0.2;
        diffuseColor.rgb *= 0.55 + 0.9*det;
        float dirt = vCourse.z;
        if (dirt > 0.02) {
          float s = vCourse.y; float lat = vCourse.x;
          float w1 = sin(s*0.09)*0.5 + sin(s*0.023+1.3)*1.1;
          float r = 0.0;
          r += smoothstep(0.24, 0.0, abs(lat - (-2.3 + w1)));
          r += smoothstep(0.2, 0.0, abs(lat - (-1.6 + w1*0.9)));
          r += smoothstep(0.2, 0.0, abs(lat - (0.8 + w1*1.2)));
          r += smoothstep(0.22, 0.0, abs(lat - (2.5 - w1*0.7)));
          r += smoothstep(0.16, 0.0, abs(lat - (4.4 + w1*0.5)))*0.6;
          r += smoothstep(0.16, 0.0, abs(lat - (-4.5 - w1*0.6)))*0.6;
          diffuseColor.rgb *= 1.0 - 0.32*min(r,1.0)*dirt;
          float st = smoothstep(0.66, 0.74, d3) * smoothstep(0.3, 0.6, d1);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.45 + 0.03, st*dirt*0.7);
        } else {
          float gb = smoothstep(0.55, 0.75, texture2D(uDetail, vWXZ*0.9 + 0.5).r);
          diffuseColor.rgb *= 0.9 + 0.25*gb;
        }
      }`);
  };

  // zone palettes
  const PAL = T.zones.map((z) => { const p = {}; for (const key of ['g1', 'g2', 'd1', 'd2', 'r1', 'r2']) p[key] = col(z.palette[key]); return p; });
  const CL = T.colors;
  const SAND = col(CL.sand), WETSAND = col(CL.wetSand), FOAM = col(CL.foam), SNOWC = col(CL.peak);
  const PEAK = TER.peak;
  const tcA = new THREE.Color(), tcB = new THREE.Color(), tcC = new THREE.Color();
  function zoneCol(zf, key, out) {
    const zi = clamp(Math.floor(zf), 0, NZ1), zj = Math.min(NZ1, zi + 1), t = zf - zi;
    return out.copy(PAL[zi][key]).lerp(PAL[zj][key], clamp(t, 0, 1));
  }
  const COLOR_HOOK = TER.color;
  const SHORE = !!(WATER && WATER.shore !== false);
  // branches whose surface differs from their zone's trail surface are painted in that surface's colour
  for (const br of branchesRT) {
    const zs = zoneAt(clamp(Math.round(br.fromS), 0, LASTK)).surface.trail, sd = br.surface && T.surfaces[br.surface];
    br.bcol = br.surface && br.surface !== zs && sd && sd.color ? col(sd.color) : null;
  }
  const LQC = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  // fills rgb into arr at o, returns dirt weight
  const TC = { lat: 0, s: 0, dirt: 0 };
  const LBC = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  function terrainColor(x, z, h, ny, arr, o) {
    locate(x, z, LQC);
    const k = LQC.k, zf = ZF[k], d = LQC.d;
    const n1 = noise.n2(x * 0.06, z * 0.06), n2 = noise.n2(x * 0.21 + 7, z * 0.21);
    zoneCol(zf, 'g1', tcA); zoneCol(zf, 'g2', tcB);
    const c = tcC.copy(tcA).lerp(tcB, smooth(-0.35, 0.45, n1 + n2 * 0.4));
    let dm = LQC.over < -3 ? 0 : dirtMask(LQC.s, LQC.lat, k, x, z);
    if (RV[k] > 0.2 && d > HW[k] + 0.5) dm = 0;
    // worn grass at the trail edge
    zoneCol(zf, 'd1', tcA); zoneCol(zf, 'd2', tcB);
    tcA.lerp(tcB, smooth(-0.4, 0.5, n2));
    const edge = smooth(HW[k] + 4, HW[k], d) * 0.35;
    c.lerp(tcA, Math.max(dm, edge * (1 - MD[k] * 0.7)));
    // branch trails
    TC.lat = LQC.perp; TC.s = LQC.s; TC.dirt = dm;
    locateB(x, z, LBC);
    let bsand = 0;
    if (LBC.found) {
      const e = noise.n2(x * 0.25, z * 0.25) * 0.6;
      let dmb = smooth(BHW[LBC.k] + 0.7, BHW[LBC.k] - 0.7, LBC.d + e);
      if (LBC.over !== 0) dmb *= 1 - smooth(0, 4, Math.abs(LBC.over));
      if (dmb > 0) {
        const br = branchesRT[LBC.bi], bc = br.bcol;
        if (bc) { bsand = dmb; tcB.copy(bc).multiplyScalar(0.86 + 0.08 * n2); c.lerp(tcB, dmb); }
        else c.lerp(tcA, dmb);
        if (dmb > dm) { TC.lat = LBC.perp; TC.s = LBC.bt; TC.dirt = bc ? dmb * 0.5 : dmb; }
      }
    }
    // rock by steepness and canyon walls
    let rw = smooth(0.8, 0.62, ny);
    if (CY[k] > 0) rw = Math.max(rw, CY[k] * smooth(HW[k] + 0.6, HW[k] + 2.2, d));
    if (rw > 0) {
      zoneCol(zf, 'r1', tcA); zoneCol(zf, 'r2', tcB);
      const strata = 0.5 + 0.5 * Math.sin(h * 1.1 + n1 * 3);
      tcA.lerp(tcB, strata * 0.8);
      c.lerp(tcA, rw);
    }
    // high peaks get pale caps
    if (h > Y[0] + PEAK.above) c.lerp(SNOWC, smooth(Y[0] + PEAK.above, Y[0] + PEAK.full, h + n1 * 20) * PEAK.amount);
    // beach sand
    const sw = BEACH_T ? smooth(BEACH_T.colorZone[0], BEACH_T.colorZone[1], zf) * (BEACH[k] > 0 ? 1 : 0) + smooth(BEACH_T.shoreH[0], BEACH_T.shoreH[1], h) * smooth(BEACH_T.shoreZone[0], BEACH_T.shoreZone[1], zf) : 0;
    if (sw > 0) {
      tcA.copy(SAND).multiplyScalar(0.93 + 0.1 * n2);
      c.lerp(tcA, clamp(sw, 0, 1) * (1 - rw * 0.7));
      if (dm > 0) c.lerp(tcB.copy(SAND).multiplyScalar(0.82), dm * 0.6 * clamp(sw, 0, 1));
    }
    if (SHORE) {
      const hw = h - WLEV;
      if (hw < 0.9) c.lerp(WETSAND, smooth(0.9, 0.2, hw));
      if (hw < 0.2) c.lerp(FOAM, smooth(0.2, -0.05, hw) * 0.7);
    }
    if (COLOR_HOOK) COLOR_HOOK(x, z, h, ny, c, LQC, ctx);
    arr[o] = c.r; arr[o + 1] = c.g; arr[o + 2] = c.b;
    TC.dirt *= (1 - rw) * (1 - clamp(sw, 0, 1) * 0.6);
    return TC.dirt;
  }

  // ---------------- terrain chunks
  const CS = 64;
  const cullList = []; // meshes hidden beyond the fog distance (camera far may be large for the sky)
  const CULL_R = 560;
  let cullR = CULL_R, lodR = 190; // lowered by setDetail() on slow machines
  const lodPairs = []; // fine terrain chunks with a 4 m stand-in used beyond LOD_R
  const LOD_R = 190;
  const nCX = Math.ceil((HNX - 1) / CS), nCZ = Math.ceil((HNZ - 1) / CS);
  const terrain = new THREE.Group();
  terrain.name = 'terrain';
  root.add(terrain);
  let terrainTris = 0;
  function chunkMinDist(cx, cz) {
    let m = 1e9;
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      const x = HX0 + cx * CS + a * 8, z = HZ0 + cz * CS + b * 8;
      const gx = Math.floor((x - GX0) / GC), gz = Math.floor((z - GZ0) / GC);
      if (gx >= 0 && gx < GNX && gz >= 0 && gz < GNZ) {
        const i = gz * GNX + gx;
        if (IDX[i] >= 0) m = Math.min(m, Math.sqrt(DST[i]) * GC);
      }
    }
    return m;
  }
  function buildChunk(cx, cz, res) {
    const ix0 = cx * CS, iz0 = cz * CS;
    const ix1 = Math.min(ix0 + CS, HNX - 1), iz1 = Math.min(iz0 + CS, HNZ - 1);
    const nx = Math.floor((ix1 - ix0) / res) + 1, nz = Math.floor((iz1 - iz0) / res) + 1;
    const nv = nx * nz;
    const skirtN = 2 * (nx + nz);
    const total = nv + skirtN;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), cl = new Float32Array(total * 3), cr = new Float32Array(total * 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const gx = ix0 + i * res, gz = iz0 + j * res;
      const x = HX0 + gx, z = HZ0 + gz;
      const h = Hc(gx, gz);
      const v = j * nx + i, o = v * 3;
      pos[o] = x; pos[o + 1] = h; pos[o + 2] = z;
      const xa = Math.max(0, gx - res), xb = Math.min(HNX - 1, gx + res), za = Math.max(0, gz - res), zb = Math.min(HNZ - 1, gz + res);
      const dx = (Hc(xb, gz) - Hc(xa, gz)) / (xb - xa), dz = (Hc(gx, zb) - Hc(gx, za)) / (zb - za);
      const l = Math.hypot(dx, 1, dz);
      nor[o] = -dx / l; nor[o + 1] = 1 / l; nor[o + 2] = -dz / l;
      const dm = terrainColor(x, z, h, 1 / l, cl, o);
      cr[o] = TC.lat; cr[o + 1] = TC.s; cr[o + 2] = dm;
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // skirts
    let sv = nv;
    const edge = [];
    for (let i = 0; i < nx; i++) edge.push(i);
    for (let j = 1; j < nz; j++) edge.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) edge.push((nz - 1) * nx + i);
    for (let j = nz - 2; j >= 1; j--) edge.push(j * nx);
    edge.push(0);
    const drop = res * 1.5 + 1;
    const skirtIdx = [];
    for (const e of edge) {
      if (sv >= total) break;
      pos[sv * 3] = pos[e * 3]; pos[sv * 3 + 1] = pos[e * 3 + 1] - drop; pos[sv * 3 + 2] = pos[e * 3 + 2];
      for (let c = 0; c < 3; c++) { nor[sv * 3 + c] = nor[e * 3 + c]; cl[sv * 3 + c] = cl[e * 3 + c]; cr[sv * 3 + c] = cr[e * 3 + c]; }
      skirtIdx.push([e, sv]); sv++;
    }
    for (let q = 0; q < skirtIdx.length - 1; q++) {
      const [a, as] = skirtIdx[q], [b, bs] = skirtIdx[q + 1];
      idx.push(a, as, b, b, as, bs, a, b, as, b, bs, as);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, sv * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, sv * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(cl.subarray(0, sv * 3), 3));
    g.setAttribute('aCourse', new THREE.BufferAttribute(cr.subarray(0, sv * 3), 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, terrainMat);
    m.receiveShadow = true;
    m.castShadow = res <= 2;
    m.matrixAutoUpdate = false;
    terrainTris += idx.length / 3;
    cullList.push(m);
    return m;
  }
  let fineChunks = 0;
  for (let cz = 0; cz < nCZ; cz++) {
    for (let cx = 0; cx < nCX; cx++) {
      const md = chunkMinDist(cx, cz);
      let res = md < 36 ? 1 : md < 120 ? 2 : 4;
      if (!hi) res *= 2;
      if (res === (hi ? 1 : 2)) fineChunks++;
      const m = buildChunk(cx, cz, res);
      terrain.add(m);
      if (res < 4) {
        cullList.pop();
        const lo = buildChunk(cx, cz, hi ? 4 : 8);
        cullList.pop();
        lo.castShadow = false;
        lo.visible = false;
        terrain.add(lo);
        const bs = m.geometry.boundingSphere;
        lodPairs.push({ hi: m, lo, x: bs.center.x, z: bs.center.z });
      }
    }
    if (cz % 4 === 3) await yieldUI();
  }

  // far terrain outside the chunk region
  {
    const R = 4200, step = 70;
    const cx0 = (minX + maxX) / 2, cz0 = (minZ + maxZ) / 2;
    const n = Math.ceil((2 * R) / step) + 1;
    const pos = [], cl = [], idx = [];
    const inside = (x, z) => x > HX0 + 20 && x < HX0 + HNX - 21 && z > HZ0 + 20 && z < HZ0 + HNZ - 21;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx0 - R + i * step, z = cz0 - R + j * step;
      let h = rawGround(x, z);
      if (inside(x, z)) h -= 6;
      pos.push(x, h, z);
      const c = tcC;
      if (SHORE && h < WLEV + 0.5) c.copy(SAND);
      else {
        zoneCol(clamp(ZF[LQ.k], 0, NZ1), 'g2', c);
        c.lerp(PAL[0].r2, smooth(Y[0] - 40, Y[0] + 150, h));
        c.lerp(SNOWC, smooth(Y[0] + 200, Y[0] + 330, h));
      }
      cl.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      const x = cx0 - R + (i + 0.5) * step, z = cz0 - R + (j + 0.5) * step;
      if (inside(x - step / 2, z - step / 2) && inside(x + step / 2, z + step / 2)) continue;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    terrain.add(m);
    terrainTris += idx.length / 3;
  }
  await yieldUI();

  // ---------------- sea
  const waveTex = (() => {
    const cv = tileNoiseCanvas(128, seed + 77, [8, 16], [0.6, 0.4]);
    // convert height noise into a normal map
    const g = cv.getContext('2d'), img = g.getImageData(0, 0, 128, 128), d = img.data, out = g.createImageData(128, 128);
    const H = (x, y) => d[(((y + 128) % 128) * 128 + ((x + 128) % 128)) * 4] / 255;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 3, dy = (H(x, y + 1) - H(x, y - 1)) * 3;
      const l = Math.hypot(dx, dy, 1), o = (y * 128 + x) * 4;
      out.data[o] = (-dx / l * 0.5 + 0.5) * 255; out.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
    }
    g.putImageData(out, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
    t.repeat.set(400, 400);
    return t;
  })();
  // sea / lake / lava plane at water.level
  let sea = null;
  if (WATER) {
    const seaMat = new THREE.MeshPhongMaterial({ color: col(WATER.color || '#0596d0'), specular: col(WATER.specular || '#ffffff'), shininess: WATER.shininess != null ? WATER.shininess : 120, normalMap: waveTex, normalScale: new THREE.Vector2(0.5, 0.5), transparent: (WATER.opacity != null ? WATER.opacity : 0.94) < 1, opacity: WATER.opacity != null ? WATER.opacity : 0.94 });
    if (WATER.emissive) { seaMat.emissive = col(WATER.emissive); seaMat.emissiveIntensity = WATER.emissiveIntensity != null ? WATER.emissiveIntensity : 1; }
    sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), seaMat);
    sea.position.set((minX + maxX) / 2, WLEV, Z[N - 1] - 4200);
    sea.receiveShadow = true;
    root.add(sea);
    // shallow lagoon tint band right at the shore
    if (WATER.lagoon) {
      const lagoon = new THREE.Mesh(new THREE.PlaneGeometry(1400, 120).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col(WATER.lagoon.color), transparent: true, opacity: WATER.lagoon.opacity, depthWrite: false }));
      lagoon.position.set(X[N - 1], WLEV + 0.04, Z[N - 1] - 70);
      root.add(lagoon);
    }
  }

  // ---------------- scatter scenery
  // Scenery kinds: built-in pine/palm/rock/bush plus the track's scenery.kinds. Each placed item lands in
  // items[kind] = [{ x, y, z, ry, s, s0, far }] and is drawn instanced (near/far split when the kind has `lo`).
  const SC = T.scenery || {};
  const KINDS = {
    rock: { geo: () => rockGeo(seed), mat: 'rock', r: 0.75, collider: 'rock', steep: true, receive: true, line: [0.8, 1.6], far: [1, 3], branch: [0.8, 1.2],
      prep: (it) => { const zf = ZF[Math.min(LASTK, Math.max(0, Math.round(it.s0)))]; it.c = zoneCol(zf, rnd() < 0.5 ? 'r1' : 'r2', new THREE.Color()).multiplyScalar(0.9 + rnd() * 0.25); it.sy = 0.6 + rnd() * 0.6; it.rx = (rnd() - 0.5) * 0.4; } },
    pine: { geo: () => pineGeo(), lo: () => pineLoGeo(), mat: 'veg', r: 0.3, collider: 'tree', prep: (it) => { it.sy = 1 + rnd() * 0.5; } },
    palm: { geo: () => palmGeo(), lo: () => palmGeo(true), mat: 'palm', r: 0.3, collider: 'tree', finishOk: true },
    bush: { geo: () => bushGeo(), mat: 'veg', r: 0.5, collider: 'bush' },
    ...(SC.kinds || {}),
  };
  const items = {};
  for (const kn of Object.keys(KINDS)) items[kn] = [];
  const { rock } = items;
  const hay = [];
  const LS = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  const density = hi ? 1 : 0.55;
  const NT = { x: 0, y: 1, z: 0 };
  const LBP = { found: false, bi: -1, k: 0, bt: 0, d: Infinity, perp: 0, lat: 0, over: 0 };
  function tryPlace(x, z, kind, scale, coll) {
    if (inKickZone(x, z)) return false;
    locate(x, z, LS);
    locateB(x, z, LBP);
    const nearB = LBP.found && Math.abs(LBP.over) < 3;
    if (nearB && LBP.d < BWALL[LBP.k] + 0.5) return false;
    const k = LS.k, d = LS.d;
    if (d < HW[k] + 2.2) return false;
    if (LS.s >= BRS0 - 4 && LS.s <= BRS1 + 4 && d < 30) return false;
    if (CY[k] > 0.3 && d < HW[k] + 12) return false;
    const h = groundAt(x, z);
    if (h < WLEV + 1.2) return false;
    const KD = KINDS[kind];
    if (!KD.steep) { normalAt(x, z, NT); if (NT.y < 0.7) return false; }
    // keep the finish area open
    if (LS.s > finishS - 70 && d < 40 && !KD.finishOk) return false;
    if (OV_N && overlayAt(x, z, h).h > h + 0.05) return false; // not inside decks / stairs
    const ry = rnd() * Math.PI * 2;
    const item = { x, y: h - 0.15, z, ry, s: scale, s0: LS.s, far: !coll };
    items[kind].push(item);
    if (coll && KD.collider && (d < WALL[k] + 4 || (nearB && LBP.d < BWALL[LBP.k] + 5))) colliders.push({ x, z, r: KD.r * scale, kind: KD.collider });
    return true;
  }
  // scatter policy: zone mixes by default, or the track's own picker functions (coast keeps its exact rules)
  function weightedPicker(mix) {
    const m = mix || { bush: 1 }, ks = Object.keys(m), ws = ks.map((k) => m[k]), tot = ws.reduce((a, b) => a + b, 0) || 1;
    return (r) => { let a = r * tot; for (let i = 0; i < ks.length; i++) { a -= ws[i]; if (a < 0) return ks[i]; } return ks[ks.length - 1]; };
  }
  const zonePickers = T.zones.map((z) => weightedPicker(z.scenery && z.scenery.mix));
  const zsc = (zf) => (T.zones[clamp(Math.round(zf), 0, NZ1)].scenery || {});
  const picker = SC.picker || ((zf) => zonePickers[clamp(Math.round(zf), 0, NZ1)]);
  const lineMul = SC.lineMul || ((zf, k) => (zsc(zf).line != null ? zsc(zf).line : 1) * (CY[k] > 0.5 ? 0.15 : 1));
  const farMul = SC.farMul || ((zf) => (zsc(zf).far != null ? zsc(zf).far : 1));
  const sparseP = (zf) => (zsc(zf).sparse != null ? zsc(zf).sparse : 0.09);
  const sparseKind = SC.sparseKind || ((r0, pick) => (r0 < 0.35 && KINDS.rock ? 'rock' : r0 < 0.7 && KINDS.bush ? 'bush' : pick(rnd())));
  const branchCount = SC.branchCount || ((br, zf) => (br.open ? (rnd() < 0.2 ? 1 : 0) : 2));
  const branchKind = SC.branchKind || ((zf) => zonePickers[clamp(Math.round(zf), 0, NZ1)](rnd()));
  const scl = (KD, key, a, b) => { const v = KD[key] || [a, b]; return v[0] + rnd() * v[1]; };
  Object.assign(ctx, { tryPlace, items, KINDS, density });
  for (let s = 0; s < N - 1; s += 2) {
    const k = s, zf = ZF[k];
    const fx = -Math.sin(YAW[k]), fz = -Math.cos(YAW[k]), rx = Math.cos(YAW[k]), rz = -Math.sin(YAW[k]);
    const wall = WALL[k];
    const zoneTree = picker(zf, k, ctx);
    for (const side of [-1, 1]) {
      // dense tree line just past the wall
      const nLine = Math.round(2.2 * density * lineMul(zf, k, ctx));
      for (let q = 0; q < nLine; q++) {
        const lat = side * (wall + rnd() * 22);
        const al = (rnd() - 0.5) * 2;
        const x = X[k] + rx * lat + fx * al, z = Z[k] + rz * lat + fz * al;
        const kind = zoneTree(rnd());
        tryPlace(x, z, kind, scl(KINDS[kind], 'line', 1.1, 1.3), true);
      }
      // sparse obstacles in the rideable band
      if (rnd() < sparseP(zf) * density) {
        const lat = side * (HW[k] + 3 + rnd() * Math.max(0, wall - HW[k] - 3));
        const x = X[k] + rx * lat, z = Z[k] + rz * lat;
        const r0 = rnd();
        tryPlace(x, z, sparseKind(r0, zoneTree, ctx), 0.6 + rnd() * 0.7, true);
      }
      // mountainside forest further out
      const nFar = Math.round(3 * density * farMul(zf, k, ctx));
      for (let q = 0; q < nFar; q++) {
        const lat = side * (wall + 20 + Math.pow(rnd(), 1.4) * 190);
        const x = X[k] + rx * lat + fx * (rnd() - 0.5) * 4, z = Z[k] + rz * lat + fz * (rnd() - 0.5) * 4;
        const kind = zoneTree(rnd());
        tryPlace(x, z, kind, scl(KINDS[kind], 'far', 1.2, 1.5), false);
      }
    }
  }
  // tree lines bounding the branches: dense for separate paths, sparse for open (meadow/beach) branches
  for (const br of branchesRT) {
    for (let i = br.i0 + 4; i < br.i1 - 4; i += 2) {
      const yaw = BYAW[i], rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const zf = ZF[clamp(Math.round(br.fromS + (br.toS - br.fromS) * (i - br.i0) / br.length), 0, LASTK)];
      for (const side of [-1, 1]) {
        const nT = branchCount(br, zf, ctx);
        for (let q = 0; q < nT; q++) {
          const lat = side * (BWALL[i] + 0.6 + rnd() * 10);
          const x = BX[i] + rx * lat, z = BZ[i] + rz * lat;
          const kind = branchKind(zf, ctx);
          tryPlace(x, z, kind, scl(KINDS[kind], 'branch', 1.0, 1.2), true);
        }
      }
    }
  }
  // canyon boulders on the floor edges and rim
  if (KINDS.rock) for (let s = 0; s < N - 1; s += 3) if (CY[s] > 0.5) {
    const rx = Math.cos(YAW[s]), rz = -Math.sin(YAW[s]);
    for (const side of [-1, 1]) {
      if (rnd() < 0.5) {
        const lat = side * (HW[s] + 0.3 + rnd() * 1.0);
        const x = X[s] + rx * lat, z = Z[s] + rz * lat;
        if (inKickZone(x, z)) continue;
        const sc = 0.5 + rnd() * 0.8;
        rock.push({ x, y: groundAt(x, z) - 0.2, z, ry: rnd() * 6, s: sc, s0: s });
        colliders.push({ x, z, r: 0.75 * sc, kind: 'rock' });
      }
    }
  }

  function buildInstanced(list, geo, mat, opts = {}) {
    const buckets = new Map();
    for (const it of list) {
      const key = Math.floor(it.s0 / (opts.bucket || 120));
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(it);
    }
    const group = new THREE.Group();
    for (const items of buckets.values()) {
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        EUL.set(it.rx || 0, it.ry, it.rz || 0, 'YXZ');
        M4.compose(V3.set(it.x, it.y, it.z), Q.setFromEuler(EUL), S3.set(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sz || 1)));
        im.setMatrixAt(i, M4);
        const cc = opts.colorKey ? it[opts.colorKey] : it.c;
        if (cc) im.setColorAt(i, cc);
      });
      im.castShadow = opts.cast !== false;
      im.receiveShadow = !!opts.receive;
      im.computeBoundingSphere();
      group.add(im);
      cullList.push(im);
    }
    root.add(group);
    return group;
  }
  const vegMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const palmMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const MATS = { veg: vegMat, palm: palmMat, rock: rockMat };
  Object.assign(ctx, { buildInstanced, materials: MATS, root, uTime, cullList, zoneCol, sunDir });
  // per-kind prep passes (colours, stretch), in prepOrder (the order matters for the shared rnd stream)
  for (const kn of SC.prepOrder || Object.keys(KINDS)) { const KD = KINDS[kn]; if (KD && KD.prep) for (const it of items[kn]) KD.prep(it, ctx); }
  for (const kn of Object.keys(KINDS)) {
    const KD = KINDS[kn], list = items[kn];
    if (!list.length) continue;
    const mat = typeof KD.mat === 'string' || !KD.mat ? MATS[KD.mat || 'veg'] : KD.mat;
    const opts = { receive: !!KD.receive, cast: KD.cast !== false };
    if (KD.lo) {
      buildInstanced(list.filter((p) => !p.far), KD.geo(ctx), mat, opts);
      buildInstanced(list.filter((p) => p.far), KD.lo(ctx), mat, { ...opts, cast: false });
    } else buildInstanced(list, KD.geo(ctx), mat, opts);
  }

  // ---------------- course dressing: fences, banners, tape, hay, posts, flags
  const DR = T.dressing;
  const crowd = [];          // spectators { x, y, z, ry, s, s0 }
  const woodParts = [];      // vertex-coloured merged geometry
  const bannerQuads = [];    // {p0..p3, row}
  const tapePos = [], tapeCol = [];
  const flagParts = { pos: [], col: [], wave: [], dir: [] };
  const postGeo = new THREE.BoxGeometry(0.14, 1.2, 0.14).translate(0, 0.6, 0);
  const railGeo = new THREE.BoxGeometry(1, 0.09, 0.06);
  const stakeGeo = new THREE.BoxGeometry(0.05, 0.95, 0.05).translate(0, 0.47, 0);
  const pt = (s, lat) => {
    const k = clamp(Math.floor(s), 0, LASTK), f = s - k;
    const yaw = lerp(YAW[k], YAW[k + 1], f);
    const x = lerp(X[k], X[k + 1], f) + Math.cos(yaw) * lat, z = lerp(Z[k], Z[k + 1], f) - Math.sin(yaw) * lat;
    return { x, z, y: groundAt(x, z), yaw };
  };
  let bannerRow = 0;
  function fenceRun(s0, s1, side, latFn, withBanners = true) {
    let prev = null, n = 0;
    for (let s = s0; s <= s1; s += 3) {
      const p = pt(s, side * latFn(s));
      if (inKickZone(p.x, p.z) || inBranchCorridor(p.x, p.z, 1.5)) { prev = null; continue; }
      woodParts.push(paint(placed(postGeo, p.x, p.y - 0.1, p.z, p.yaw), DR.fence.post[n % 2]));
      colliders.push({ x: p.x, z: p.z, r: 0.12, kind: 'post' });
      if (prev) {
        const dx = p.x - prev.x, dz = p.z - prev.z, dy = p.y - prev.y, L = Math.hypot(dx, dz);
        const ang = Math.atan2(-dz, dx), pitch = Math.atan2(dy, L);
        for (const hgt of [0.55, 1.0]) {
          woodParts.push(paint(placed(railGeo, (p.x + prev.x) / 2, (p.y + prev.y) / 2 + hgt, (p.z + prev.z) / 2, ang, L, 1, 1, 0, pitch), DR.fence.rail));
        }
        if (withBanners && n % 4 === 2) {
          // banner panel on the trail side of the fence
          const nx = -dz / L * side, nz = dx / L * side; // points toward the trail? computed below
          const tx = (X[Math.floor(s)] - p.x), tz = (Z[Math.floor(s)] - p.z);
          const sg = (nx * tx + nz * tz) > 0 ? 1 : -1;
          const ox = nx * sg * 0.12, oz = nz * sg * 0.12;
          const y0a = prev.y + 0.25, y0b = p.y + 0.25;
          bannerQuads.push({
            a: [prev.x + ox, y0a, prev.z + oz], b: [p.x + ox, y0b, p.z + oz],
            c: [p.x + ox, y0b + 0.72, p.z + oz], d: [prev.x + ox, y0a + 0.72, prev.z + oz],
            row: bannerRow++ % 4, flip: sg * side,
          });
        }
      }
      prev = p; n++;
    }
  }
  function tapePath(pts) { // [{x,y,z} | null]: stakes with red/white tape between consecutive points; null breaks the line
    let prev = null, n = 0;
    for (const p of pts) {
      if (!p) { prev = null; continue; }
      woodParts.push(paint(placed(stakeGeo, p.x, p.y - 0.05, p.z, 0), '#f4f0e0'));
      if (prev) {
        const c = n % 2 ? col('#ff2f4a') : col('#ffffff');
        const a = [prev.x, prev.y + 0.82, prev.z], b = [p.x, p.y + 0.82, p.z];
        const qd = [a, b, [b[0], b[1] + 0.09, b[2]], a, [b[0], b[1] + 0.09, b[2]], [a[0], a[1] + 0.09, a[2]]];
        for (const v of qd) { tapePos.push(...v); tapeCol.push(c.r, c.g, c.b); }
      }
      prev = p; n++;
    }
  }
  // a strip along a polyline [{x, z, y?}] or [[x, z, y?]], draped on groundAt (or at the given y) + yOff:
  // lava channels, rivers, roads, ice. o = { width, yOff, color, emissive, emissiveIntensity, material, uvScale,
  // add (default true: added to the world and distance-culled) }. Returns the mesh.
  function ribbon(path, o = {}) {
    const w = (o.width || 2) / 2, yOff = o.yOff != null ? o.yOff : 0.05;
    const P = path.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1], y: p[2] } : p));
    const pos = [], uv = [], idx = [];
    let along = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i) along += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
      for (const sd of [-1, 1]) {
        const x = P[i].x - dz * w * sd, z = P[i].z + dx * w * sd;
        pos.push(x, (P[i].y != null ? P[i].y : groundAt(x, z)) + yOff, z);
        uv.push(sd < 0 ? 0 : 1, along / (o.uvScale || w * 2));
      }
      if (i) { const q = (i - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // keep the face up whichever way the path runs
    if (g.attributes.normal.count && g.attributes.normal.getY(0) < 0) { const ia = g.index.array; for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; } g.computeVertexNormals(); }
    g.computeBoundingSphere();
    const mat = o.material || new THREE.MeshLambertMaterial({ color: col(o.color || '#ff5a1a'), emissive: o.emissive ? col(o.emissive) : new THREE.Color(0), emissiveIntensity: o.emissiveIntensity != null ? o.emissiveIntensity : 1, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    if (o.add !== false) { root.add(m); cullList.push(m); }
    return m;
  }
  function tapeRun(s0, s1, side, latFn) {
    const pts = [];
    for (let s = s0; s <= s1; s += 5) { const p = pt(s, side * latFn(s)); pts.push(inBranchCorridor(p.x, p.z, 1) ? null : p); }
    tapePath(pts);
  }
  const segRanges = (flag) => C.segs.filter((sg) => sg.f[flag]).map((sg) => [sg.s0, sg.s1]);
  // fences on both sides
  for (const [a, b] of segRanges('fence')) for (const side of [-1, 1]) fenceRun(a + 1, Math.min(b, N - 3), side, (s) => WALL[Math.floor(s)] - 0.5);
  // switchback fences on the downhill side: block shortcuts between the traverses
  for (const sg of C.segs.filter((q) => q.f.fenceDown)) {
    const mid = Math.floor((sg.s0 + sg.s1) / 2);
    // downhill = side whose ground is lower
    const pr = pt(mid, 8), pl = pt(mid, -8);
    const side = pr.y < pl.y ? 1 : -1;
    fenceRun(sg.s0 + 4, sg.s1 - 4, side, (s) => HW[Math.floor(s)] + 4.6);
  }
  for (const [a, b] of segRanges('tape')) for (const side of [-1, 1]) tapeRun(a + 2, b - 2, side, (s) => HW[Math.floor(s)] + 1.3);
  // hay bales at the outside of berms
  for (let s = 5; s < N - 5; s += 2.3) {
    const k = Math.floor(s);
    if (!(HAY[k] > 0.5 || SW[k] > 0.5) || Math.abs(BK[k]) < 0.18) continue;
    const side = BK[k] > 0 ? 1 : -1;
    const p = pt(s, side * (HW[k] + 1.6));
    if (inKickZone(p.x, p.z) || inBranchCorridor(p.x, p.z, 1)) continue;
    hay.push({ x: p.x, y: p.y + 0.05, z: p.z, ry: p.yaw + (rnd() - 0.5) * 0.15, s: 1, s0: s });
    colliders.push({ x: p.x, z: p.z, r: 0.6, kind: 'hay' });
  }
  const hayGeo = merge([
    paint(new THREE.BoxGeometry(1.25, 0.7, 0.8).translate(0, 0.35, 0), DR.bale.body),
    paint(new THREE.BoxGeometry(1.27, 0.08, 0.82).translate(0, 0.2, 0), DR.bale.band),
    paint(new THREE.BoxGeometry(1.27, 0.08, 0.82).translate(0, 0.5, 0), DR.bale.band),
  ]);
  if (hay.length) buildInstanced(hay, hayGeo, vegMat, { receive: true });

  // bridge: deck, rails, trestles
  if (C.bridgeSeg) {
    const plank = new THREE.BoxGeometry(DECK_HALF * 2 + 0.3, 0.22, 0.55);
    for (let s = BRS0 - 1; s <= BRS1 + 1; s += 0.6) {
      const p = pt(s, 0);
      const y = deckY(clamp(s, BRS0, BRS1)) - 0.11;
      woodParts.push(paint(placed(plank, p.x, y, p.z, p.yaw, 1, 1, 1, 0, 0), Math.floor(s / 0.6) % 3 === 0 ? '#9b6b3e' : Math.floor(s / 0.6) % 3 === 1 ? '#a87545' : '#8e6036'));
    }
    const beam = new THREE.BoxGeometry(0.4, 1, 0.4);
    for (let s = BRS0; s <= BRS1; s += 2.5) {
      for (const side of [-1, 1]) {
        const p = pt(s, side * (DECK_HALF + 0.05));
        const y = deckY(s);
        woodParts.push(paint(placed(new THREE.BoxGeometry(0.14, 1.1, 0.14), p.x, y + 0.55, p.z, p.yaw), '#7a5230'));
        colliders.push({ x: p.x, z: p.z, r: 0.12, kind: 'post' });
        if (Math.round((s - BRS0) / 2.5) % 3 === 1) {
          const g = groundAt(p.x, p.z);
          const hgt = Math.max(0.5, y - g + 1);
          woodParts.push(paint(placed(beam, p.x, g - 1 + hgt / 2, p.z, p.yaw, 1, hgt, 1), '#6b4626'));
        }
      }
    }
    for (const side of [-1, 1]) for (let s = BRS0; s < BRS1; s += 2.5) {
      const a = pt(s, side * (DECK_HALF + 0.05)), b = pt(Math.min(BRS1, s + 2.5), side * (DECK_HALF + 0.05));
      const ya = deckY(s) + 1.05, yb = deckY(Math.min(BRS1, s + 2.5)) + 1.05;
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      woodParts.push(paint(placed(railGeo, (a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2, Math.atan2(-dz, dx), L + 0.1, 1.6, 2, 0, Math.atan2(yb - ya, L)), '#ffdc24'));
    }
    // creek water in the ravine
    const mid = (BRS0 + BRS1) / 2, pm = pt(mid, 0);
    const wy = Y[Math.floor(mid)] - 12.6;
    const creek = new THREE.Mesh(new THREE.PlaneGeometry(90, 7).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: col('#2ec4e0'), specular: col('#ffffff'), shininess: 80, normalMap: waveTex, transparent: true, opacity: 0.85 }));
    creek.position.set(pm.x, wy, pm.z);
    creek.rotation.y = pm.yaw + Math.PI / 2;
    root.add(creek);
  }

  // start and finish arches, tents, flags
  const archTex = bannerAtlas(font);
  function arch(s, row) {
    const k = Math.floor(s);
    const half = HW[k] + 1.8;
    const pl = pt(s, -half), pr = pt(s, half);
    const top = Math.max(pl.y, pr.y) + 6.2;
    const yaw = YAW[k];
    for (const p of [pl, pr]) {
      for (let b = 0; b < 6; b++) {
        const y0 = p.y + (top - p.y) * b / 6, y1 = p.y + (top - p.y) * (b + 1) / 6;
        woodParts.push(paint(placed(new THREE.CylinderGeometry(0.6, 0.6, y1 - y0, 10), p.x, (y0 + y1) / 2, p.z, yaw), b % 2 ? (row === 4 ? '#ffdc24' : '#fffdeb') : (row === 4 ? '#ff4060' : '#191535')));
      }
      colliders.push({ x: p.x, z: p.z, r: 0.65, kind: 'post' });
    }
    const mx = (pl.x + pr.x) / 2, mz = (pl.z + pr.z) / 2;
    const span = Math.hypot(pr.x - pl.x, pr.z - pl.z);
    woodParts.push(paint(placed(new THREE.BoxGeometry(span + 1.4, 1.9, 0.7), mx, top + 0.7, mz, yaw), row === 4 ? '#ff4060' : '#191535'));
    // banner quads facing both ways (approaching riders look toward -Z local)
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (const face of [1, -1]) {
      const off = 0.37 * face;
      const cx = mx - fx * off, cz = mz - fz * off;
      const hw2 = span / 2 + 0.5;
      const a = [cx - rx * hw2 * face, top - 0.15, cz - rz * hw2 * face], b = [cx + rx * hw2 * face, top - 0.15, cz + rz * hw2 * face];
      bannerQuads.push({ a, b, c: [b[0], top + 1.55, b[2]], d: [a[0], top + 1.55, a[2]], row, flip: 1 });
    }
  }
  if (DR.startArchS != null) arch(DR.startArchS, 4);
  arch(finishS, 5);
  function tent(s, lat, hex) {
    const p = pt(s, lat);
    woodParts.push(paint(placed(new THREE.ConeGeometry(2.6, 1.5, 4), p.x, p.y + 3.0, p.z, p.yaw + Math.PI / 4), hex));
    for (const [a, b] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) {
      const q = pt(s + b, lat + a);
      woodParts.push(paint(placed(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), q.x, p.y + 1.2, q.z), '#fffdeb'));
    }
  }
  // tents: { s, at: 'start'|'finish' (s relative to the finish line), lat: m | (ctx) => m, or side/pad/ref ('wall'|'hw'), color }
  for (const tn of DR.tents || []) {
    const s = (tn.at === 'finish' ? finishS : 0) + tn.s;
    const lat = typeof tn.lat === 'function' ? tn.lat(ctx) : tn.lat != null ? tn.lat : tn.side * ((tn.ref === 'hw' ? HW : WALL)[Math.floor(s)] + (tn.pad || 0));
    tent(s, lat, tn.color);
  }
  // flags: poles + waving pennants
  function flag(x, z, hex, hgt = 4.2) {
    const y = groundAt(x, z);
    woodParts.push(paint(placed(new THREE.CylinderGeometry(0.05, 0.06, hgt, 5), x, y + hgt / 2, z), '#fffdeb'));
    const c = col(hex), segs = 5, L = 1.5;
    const ang = rnd() * Math.PI * 2, dx = Math.cos(ang), dz = Math.sin(ang);
    const ph = rnd() * 6;
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const h0 = 0.9 * (1 - u0), h1 = 0.9 * (1 - u1);
      const top = y + hgt;
      const P = (u, hh, up) => [x + dx * u * L, top - (0.9 - hh) / 2 - (up ? 0 : hh), z + dz * u * L];
      const v = [P(u0, h0, 1), P(u0, h0, 0), P(u1, h1, 1), P(u1, h1, 1), P(u0, h0, 0), P(u1, h1, 0)];
      const w = [u0, u0, u1, u1, u0, u1];
      for (let q = 0; q < 6; q++) { flagParts.pos.push(...v[q]); flagParts.col.push(c.r, c.g, c.b); flagParts.wave.push(w[q], ph); flagParts.dir.push(-dz, 0, dx); }
    }
  }
  const FLAGC = ['#ff4060', '#ffdc24', '#54ffef', '#7bea38', '#9064de', '#fe9621'];
  { const F = DR.startFlags; if (F) for (let i = 0; i < F.count; i++) { const s = F.s0 + i * F.step; const p = pt(s, (i % 2 ? 1 : -1) * (WALL[Math.floor(s)] + 1.5)); flag(p.x, p.z, FLAGC[i % 6]); } }
  { const F = DR.finishFlags; if (F) for (let i = 0; i < F.count; i++) { const s = finishS + F.ds0 + i * F.step; const p = pt(s, (i % 2 ? 1 : -1) * (WALL[Math.floor(s)] + 1.5)); flag(p.x, p.z, FLAGC[i % 6]); } }

  // ---------------- track props hook: custom scenery builders (meshes, instanced props, colliders)
  Object.assign(ctx, {
    pt, flag, tent, arch, fenceRun, tapeRun, tapePath, FLAGC, INK,
    addPart: (geo) => { woodParts.push(geo); return geo; },  // vertex-coloured geometry merged into one static mesh
    add: (obj, cull = false) => { root.add(obj); if (cull) cullList.push(obj); return obj; },
    geos: { pineGeo, pineLoGeo, palmGeo, rockGeo, bushGeo, personGeos },
    ribbon, spectators: crowd,
  });
  if (HK.props) await HK.props(ctx);

  // ---------------- branch dressing: signs, entrance arches with the branch name, tape funnels, boardwalk deck
  const KCOL = { shortcut: '#ff4060', trick: '#ffdc24', alt: '#54ffef' };
  const KLAB = { shortcut: 'SHORTCUT', trick: 'TRICK LINE', alt: 'ALT ROUTE' };
  const signRowsN = branchesRT.length;
  const signTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128 * signRowsN;
    const g = cv.getContext('2d');
    branchesRT.forEach((br, i) => {
      const y0 = i * 128;
      g.fillStyle = KCOL[br.kind]; g.fillRect(0, y0, 512, 128);
      g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(5, y0 + 5, 502, 118);
      const left = br.side < 0;
      // arrow
      g.fillStyle = INK; g.beginPath();
      const ax = left ? 20 : 492, dir = left ? 1 : -1;
      g.moveTo(ax, y0 + 64); g.lineTo(ax + dir * 52, y0 + 24); g.lineTo(ax + dir * 52, y0 + 46); g.lineTo(ax + dir * 92, y0 + 46);
      g.lineTo(ax + dir * 92, y0 + 82); g.lineTo(ax + dir * 52, y0 + 82); g.lineTo(ax + dir * 52, y0 + 104); g.closePath(); g.fill();
      const tx = left ? 300 : 212;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `62px ${font}`;
      let fs = 62; while (g.measureText(br.name).width > 380 && fs > 30) { fs -= 4; g.font = `${fs}px ${font}`; }
      g.lineWidth = 8; g.strokeStyle = '#fffdeb'; g.lineJoin = 'round'; g.strokeText(br.name, tx, y0 + 54); g.fillStyle = INK; g.fillText(br.name, tx, y0 + 54);
      g.font = `26px ${font}`; g.fillStyle = INK; g.fillText(KLAB[br.kind], tx, y0 + 103);
    });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  })();
  const signQuads = [];
  function board(cx, y, cz, yaw, w, h, row) { // faces riders travelling along yaw
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const a = [cx - rx * w / 2, y, cz - rz * w / 2], b = [cx + rx * w / 2, y, cz + rz * w / 2];
    signQuads.push({ a, b, c: [b[0], y + h, b[2]], d: [a[0], y + h, a[2]], row });
  }
  const LQS = { s: 0, k: 0, lat: 0, d: 0, perp: 0, over: 0 };
  branchesRT.forEach((br, bi) => {
    // first bt where the branch is clear of the main trail
    const sep = br.sepBt;
    // advance sign on the main line, on the branch's side
    for (let back = 22; back < 60; back += 6) {
      const s = br.fromS - back;
      const p = pt(s, br.side * (HW[Math.floor(s)] + 2.6));
      if (inKickZone(p.x, p.z) || inBranchCorridor(p.x, p.z, 0.5)) continue;
      woodParts.push(paint(placed(new THREE.BoxGeometry(0.16, 2.9, 0.16).translate(0, 1.45, 0), p.x, p.y - 0.1, p.z, p.yaw), '#7a5230'));
      colliders.push({ x: p.x, z: p.z, r: 0.14, kind: 'post' });
      board(p.x, p.y + 2.0, p.z, p.yaw, 3.6, 0.9, bi);
      break;
    }
    // entrance arch over the branch once it is clear of the main trail
    branchFrame(br, sep + 3, BF);
    const half = BHW[BF.k] + 0.8, rx = Math.cos(BF.yaw), rz = -Math.sin(BF.yaw);
    const gy = Math.max(groundAt(BF.x + rx * half, BF.z + rz * half), groundAt(BF.x - rx * half, BF.z - rz * half));
    for (const sd of [-1, 1]) {
      const x = BF.x + rx * half * sd, z = BF.z + rz * half * sd;
      woodParts.push(paint(placed(new THREE.BoxGeometry(0.22, 4.2, 0.22).translate(0, 2.1, 0), x, groundAt(x, z) - 0.2, z, BF.yaw), KCOL[br.kind]));
      if (!inKickZone(x, z)) colliders.push({ x, z, r: 0.16, kind: 'post' });
    }
    const bw = half * 2 + 0.3, bh = Math.min(1.3, bw / 4), fxx = -Math.sin(BF.yaw), fzz = -Math.cos(BF.yaw);
    board(BF.x - fxx * 0.08, gy + 3.1, BF.z - fzz * 0.08, BF.yaw, bw, bh, bi);
    board(BF.x + fxx * 0.08, gy + 3.1, BF.z + fzz * 0.08, BF.yaw + Math.PI, bw, bh, bi);
    woodParts.push(paint(placed(new THREE.BoxGeometry(bw + 0.2, bh + 0.2, 0.1), BF.x, gy + 3.1 + bh / 2, BF.z, BF.yaw), "#191535"));
    // tape funnel along both edges for the first 30 m of the branch
    for (const sd of [-1, 1]) {
      const pts = [];
      for (let bt = Math.max(2, sep - 6); bt <= sep + 30; bt += 4) {
        branchFrame(br, bt, BF);
        const off = BHW[BF.k] + 1.0;
        const x = BF.x + Math.cos(BF.yaw) * off * sd, z = BF.z - Math.sin(BF.yaw) * off * sd;
        locate(x, z, LQS);
        pts.push(LQS.d < HW[LQS.k] + 0.5 ? null : { x, y: groundAt(x, z), z });
      }
      tapePath(pts);
    }
    // boardwalk: one continuous deck strip at the physics deck height (BY + 0.14), plank colours in bands
    if (br.deck) {
      const pos = [], cl = [];
      const PC = [col('#a8743f'), col('#b98552'), col('#966536')];
      let prevL = null, prevR = null, q = 0;
      for (let bt = br.sepBt; bt <= br.sepEnd + 1e-6; bt += 0.5, q++) {
        branchFrame(br, bt, BF);
        const y = BF.by + 0.14, w = BHW[BF.k] + 0.15, rx = Math.cos(BF.yaw), rz = -Math.sin(BF.yaw);
        const L = [BF.x - rx * w, y, BF.z - rz * w], R = [BF.x + rx * w, y, BF.z + rz * w];
        if (prevL) {
          const c = PC[q % 3];
          for (const v of [prevL, prevR, R, prevL, R, L]) { pos.push(...v); cl.push(c.r, c.g, c.b); }
          // side fascia down to the ground
          for (const [a, b] of [[prevL, L], [R, prevR]]) {
            const a2 = [a[0], a[1] - 0.7, a[2]], b2 = [b[0], b[1] - 0.7, b[2]];
            for (const v of [a, a2, b2, a, b2, b]) { pos.push(...v); cl.push(0.36, 0.24, 0.13); }
          }
        }
        prevL = L; prevR = R;
        if (q % 6 === 0) for (const sd of [-1, 1]) {
          woodParts.push(paint(placed(new THREE.BoxGeometry(0.14, 0.9, 0.14).translate(0, 0.45, 0), BF.x + rx * (w + 0.1) * sd, y - 0.3, BF.z + rz * (w + 0.1) * sd, BF.yaw), '#7a5230'));
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      m.castShadow = true; m.receiveShadow = true;
      root.add(m);
    }
  });
  if (signQuads.length) {
    const pos = [], uv = [];
    for (const q of signQuads) {
      const v0 = 1 - (q.row + 1) / signRowsN + 0.002, v1 = 1 - q.row / signRowsN - 0.002;
      for (const [p, u, v] of [[q.a, 0, v0], [q.b, 1, v0], [q.c, 1, v1], [q.a, 0, v0], [q.c, 1, v1], [q.d, 0, v1]]) { pos.push(...p); uv.push(u, v); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: signTex, side: THREE.DoubleSide }));
    m.castShadow = true;
    root.add(m);
  }
  // ramp flags and run-in tape so ramps read from far away
  for (const j of jumps) {
    const hw2 = j.width / 2 + 1.5;
    for (const side of [-1, 1]) flag(j.x + j.rx * side * hw2 - j.fx * 1.5, j.z + j.rz * side * hw2 - j.fz * 1.5, FLAGC[(j.s | 0) % 6], 3.0);
    const land = j.pieces.find((p) => p.t === 'land' || p.t === 'plat');
    if (land) for (const side of [-1, 1]) flag(j.x + j.fx * (land.a + 2) + j.rx * side * (land.w + 1.6), j.z + j.fz * (land.a + 2) + j.rz * side * (land.w + 1.6), FLAGC[((j.s | 0) + 3) % 6], 2.4);
    for (const side of [-1, 1]) {
      const pts = [];
      for (let u = j.u0 - 8; u <= 0.01; u += 3) {
        const x = j.x + j.fx * u + j.rx * side * (j.width / 2 + 1.9), z = j.z + j.fz * u + j.rz * side * (j.width / 2 + 1.9);
        pts.push({ x, y: groundAt(x, z), z });
      }
      tapePath(pts);
    }
  }

  // merged dressing geometry
  if (woodParts.length) {
    const g = merge(woodParts.map((p) => { if (p.attributes.uv) p.deleteAttribute('uv'); return p; }));
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
  }
  if (tapePos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tapePos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tapeCol, 3));
    g.computeVertexNormals();
    root.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
  if (bannerQuads.length) {
    const pos = [], uv = [], nrm = [];
    for (const q of bannerQuads) {
      const v0 = 1 - (q.row + 1) / 6 + 0.004, v1 = 1 - q.row / 6 - 0.004;
      let ua = 0, ub = 1;
      if (q.flip < 0) { ua = 1; ub = 0; }
      const verts = [[q.a, ua, v0], [q.b, ub, v0], [q.c, ub, v1], [q.a, ua, v0], [q.c, ub, v1], [q.d, ua, v1]];
      for (const [p, u, v] of verts) { pos.push(...p); uv.push(u, v); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: archTex, side: THREE.DoubleSide }));
    m.castShadow = true;
    root.add(m);
  }
  if (flagParts.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(flagParts.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(flagParts.col, 3));
    g.setAttribute('aWave', new THREE.Float32BufferAttribute(flagParts.wave, 2));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(flagParts.dir, 3));
    g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec2 aWave; attribute vec3 aDir;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aDir * sin(uTime*7.0 + aWave.y - aWave.x*4.0) * 0.22 * aWave.x;');
    };
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    root.add(m);
  }

  // ramp meshes: one grid per piece in the ramp frame, heights = ground + rampAt (the same function physics uses)
  {
    const parts = [];
    const lipC = col('#ffdc24'), woodA = col('#a8743f'), woodB = col('#8e6036'), faceC = new THREE.Color();
    for (const j of jumps) {
      // ramps on a branch whose surface defines a `ramp` colour (sand dunes) use it; others the zone's trail colour
      const bsd = j.branch && branchById[j.branch].surface && T.surfaces[branchById[j.branch].surface];
      const k = clamp(Math.round(j.s), 0, LASTK);
      const dirt = bsd && bsd.ramp ? col(bsd.ramp) : zoneCol(ZF[k], 'd1', new THREE.Color()).multiplyScalar(0.82);
      for (const p of j.pieces) {
        let ua, ub, wv;
        if (p.t === 'take') { ua = -p.L - 0.1; ub = p.back + 0.05; wv = p.w + 0.9; }
        else if (p.t === 'deck') { ua = -p.L - 0.1; ub = 0.32; wv = p.w + 0.6; }
        else if (p.t === 'land') { ua = -0.05; ub = 1 + p.Ld + 0.05; wv = p.w + 0.9; }
        else { ua = -0.05; ub = 1 + p.P + p.T + 0.05; wv = p.w + 0.9; }
        const nu = Math.ceil((ub - ua) / 0.4), nv = 12;
        const pos = [], cl = [], idx = [];
        for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
          const lu = ua + (ub - ua) * a / nu, lv = -wv + 2 * wv * b / nv;
          let u = lu, v = lv;
          if (p.t === 'land') { u = p.a + lu * p.c - lv * p.sn; v = lu * p.sn + lv * p.c; }
          else if (p.t === 'plat') u = p.a + lu;
          const x = j.x + j.fx * u + j.rx * v, z = j.z + j.fz * u + j.rz * v;
          const rh = rampAt(j, x, z);
          pos.push(x, groundAt(x, z) + rh + 0.04, z);
          let c;
          if (p.wood) c = Math.floor((lu + 20) / 0.5) % 2 ? woodA : woodB;
          else c = dirt;
          if ((p.t === 'take' || p.t === 'deck') && lu > -0.45 && lu <= 0.05 && Math.abs(lv) < p.w) c = lipC;
          if ((p.t === 'land' || p.t === 'plat') && lu < 1) c = faceC.copy(dirt).multiplyScalar(0.75);
          cl.push(c.r, c.g, c.b);
        }
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
          const i0 = a * (nv + 1) + b, i1 = i0 + 1, i2 = i0 + nv + 1, i3 = i2 + 1;
          idx.push(i0, i1, i2, i1, i3, i2);
        }
        let g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        const n = g.attributes.normal;
        let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i);
        if (up < 0) { const ia = g.index.array; for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; } g.computeVertexNormals(); }
        parts.push(g.toNonIndexed());
      }
    }
    if (parts.length) {
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      // split into a few spatial groups so distance culling works
      const groups = new Map();
      let pi = 0;
      for (const j of jumps) for (const p of j.pieces) { const key = Math.floor(j.s / 250); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(parts[pi++]); }
      for (const list of groups.values()) {
        const m = new THREE.Mesh(mergeGeometries(list), mat);
        m.geometry.computeBoundingSphere();
        m.castShadow = true; m.receiveShadow = true;
        root.add(m);
        cullList.push(m);
      }
    }
  }
  // ---------------- spectators (crowd[] is declared with the dressing so props hooks can add people)
  const SHIRT = ['#ff4060', '#ffdc24', '#54ffef', '#7bea38', '#fe9621', '#9064de', '#3452b7', '#ffffff', '#c61d60', '#07add3', '#16a162'];
  const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#5a3825', '#a86b43'];
  const SHORTS = ['#3452b7', '#191535', '#fe9621', '#ff4060', '#16a162', '#fffdeb', '#9064de', '#07add3'];
  function crowdAt(s0, s1, side, count, latMin, latMax) {
    for (let i = 0; i < count; i++) {
      const s = clamp(s0 + rnd() * (s1 - s0), 1, N - 2);
      const k = Math.floor(s);
      const lat = side * (latMin(k) + rnd() * (latMax - 0));
      const p = pt(s, lat);
      if (p.y < WLEV + 0.7) continue;
      if (inKickZone(p.x, p.z) || inBranchCorridor(p.x, p.z, 0.5)) continue;
      const cx = X[k], cz = Z[k];
      const ry = Math.atan2(-(cx - p.x), -(cz - p.z));
      crowd.push({ x: p.x, y: p.y - 0.05, z: p.z, ry: ry + (rnd() - 0.5) * 0.5, s: 0.95 + rnd() * 0.15, s0: s });
    }
  }
  const CW = T.crowd || { start: 0, finish: 0, ramp: 0, branchRamp: 0, hay: 0, canyon: 0, bridge: 0, meadow: 0 };
  crowdAt(3, 70, -1, CW.start, (k) => WALL[k] + 0.8, 5);
  crowdAt(3, 70, 1, CW.start, (k) => WALL[k] + 0.8, 5);
  for (const j of jumps) if (!j.branch && j.pieces.length) for (const side of [-1, 1]) crowdAt(j.s - 6, j.s + 10, side, CW.ramp, (k) => Math.max(HW[k] + 2.5, 11.5 + side * j.lateral), 3);
  for (const sg of C.segs) {
    if (sg.f.hay) for (const side of [-1, 1]) crowdAt(sg.s0 + sg.L * 0.3, sg.s0 + sg.L * 0.7, side, CW.hay, (k) => HW[k] + 3.6, 3);
    if (sg.f.canyon) for (const side of [-1, 1]) crowdAt(sg.s0 + 10, sg.s1 - 10, side, CW.canyon, (k) => HW[k] + 9, 4);
    if (sg.f.bridge) for (const side of [-1, 1]) { crowdAt(sg.s0 - 14, sg.s0 - 4, side, CW.bridge, (k) => HW[k] + 2.5, 3); crowdAt(sg.s1 + 4, sg.s1 + 14, side, CW.bridge, (k) => HW[k] + 2.5, 3); }
    if (sg.f.meadow) for (const side of [-1, 1]) crowdAt(sg.s0 + 10, sg.s1 - 10, side, CW.meadow, (k) => WALL[k] + 0.8, 4);
  }
  crowdAt(finishS - 100, finishS + 15, -1, CW.finish, (k) => WALL[k] + 0.8, 6);
  crowdAt(finishS - 100, finishS + 15, 1, CW.finish, (k) => WALL[k] + 0.8, 6);
  // spectators around branch ramps (outside the landing corridors)
  for (const j of jumps) if (j.branch && j.pieces.length) for (const side of [-1, 1]) for (let q = 0; q < CW.branchRamp; q++) {
    const u = -4 + rnd() * 14, v = side * (11.5 + rnd() * 3);
    const x = j.x + j.fx * u + j.rx * v, z = j.z + j.fz * u + j.rz * v;
    if (inKickZone(x, z)) continue;
    const y = groundAt(x, z);
    if (y < WLEV + 0.7) continue;
    crowd.push({ x, y: y - 0.05, z, ry: Math.atan2(-(j.x - x), -(j.z - z)) + (rnd() - 0.5) * 0.5, s: 0.95 + rnd() * 0.15, s0: j.s });
  }

  const pg = personGeos();
  const crowdMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  crowdMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = float(gl_InstanceID) * 1.731;
        float hop = abs(sin(uTime * (5.0 + mod(ph, 3.0)) + ph));
        transformed.y += hop * 0.16 * step(0.5, fract(ph * 0.37 + 0.2));
        transformed.x += sin(uTime * 2.0 + ph) * 0.04 * transformed.y;`);
  };
  const r2 = mulberry32(seed + 404);
  for (const it of crowd) { it.skin = col(SKIN[(r2() * SKIN.length) | 0]); it.shirt = col(SHIRT[(r2() * SHIRT.length) | 0]); it.shorts = col(SHORTS[(r2() * SHORTS.length) | 0]); }
  for (const key of ["skin", "shirt", "shorts"]) buildInstanced(crowd, pg[key], crowdMat, { colorKey: key, bucket: 160 });

  // freeze static matrices
  // (props that move in hooks.update set obj.userData.dynamic = true to keep their matrices live)
  const dynamicSet = new Set();
  root.traverse((o) => { if (o.userData && o.userData.dynamic) o.traverse((c) => dynamicSet.add(c)); });
  root.traverse((o) => { if (o !== sun && o !== sun.target && o !== sky && o !== clouds && o !== ring && !dynamicSet.has(o)) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  root.updateMatrixWorld(true);

  // ---------------- update
  const focusV = new THREE.Vector3(), snapV = new THREE.Vector3();
  const LX = new THREE.Vector3(0, 1, 0).cross(sunDir).normalize(), LY = sunDir.clone().cross(LX).normalize();
  const TEXEL = (sc.right - sc.left) / sun.shadow.mapSize.x;
  function update(dt, t, focus) {
    uTime.value = t;
    if (focus) focusV.set(focus.x, focus.y, focus.z);
    // snap the shadow camera to whole shadow-map texels in light space to avoid shimmering edges
    const a = Math.round(focusV.dot(LX) / TEXEL) * TEXEL, b = Math.round(focusV.dot(LY) / TEXEL) * TEXEL, c = focusV.dot(sunDir);
    snapV.copy(LX).multiplyScalar(a).addScaledVector(LY, b).addScaledVector(sunDir, c);
    sun.position.copy(snapV).addScaledVector(sunDir, 160);
    sun.target.position.copy(snapV);
    sun.target.updateMatrixWorld();
    sky.position.copy(focusV);
    clouds.position.set(focusV.x, focusV.y + 70, focusV.z);
    ring.position.set(focusV.x, focusV.y * 0.55 - 30, focusV.z);
    waveTex.offset.set((t * 0.004) % 1, (t * 0.0025) % 1);
    for (let i = 0; i < cullList.length; i++) {
      const o = cullList[i];
      let bs = o.isInstancedMesh ? o.boundingSphere : o.geometry && o.geometry.boundingSphere;
      if (!bs) { // a track added an object without culling data: compute it once, or never cull it
        if (o.isInstancedMesh && o.computeBoundingSphere) o.computeBoundingSphere();
        else if (o.geometry && o.geometry.computeBoundingSphere) o.geometry.computeBoundingSphere();
        bs = o.isInstancedMesh ? o.boundingSphere : o.geometry && o.geometry.boundingSphere;
        if (!bs) { cullList.splice(i--, 1); o.visible = true; continue; }
      }
      const dx = bs.center.x - focusV.x, dz = bs.center.z - focusV.z;
      const lim = cullR + bs.radius;
      o.visible = dx * dx + dz * dz < lim * lim;
    }
    for (let i = 0; i < lodPairs.length; i++) {
      const p = lodPairs[i], dx = p.x - focusV.x, dz = p.z - focusV.z, d2 = dx * dx + dz * dz;
      const near = d2 < lodR * lodR;
      p.hi.visible = near;
      p.lo.visible = !near && d2 < (cullR + 46) * (cullR + 46);
    }
    if (UPD_HOOK) UPD_HOOK(dt, t, focusV, ctx);
  }
  const UPD_HOOK = HK.update;
  update(0, 0, { x: X[0], y: Y[0], z: Z[0] });

  const world = {
    track: { id: TD.id, name: TD.name, theme: TD.theme || TD.id },
    surfaces: T.surfaces,
    finishS,
    length: N - 1,
    heightAt, normalAt, surfaceAt, courseAt, frameAt,
    ceilingAt,
    colliders,
    jumps: jumps.map((j) => ({ s: j.s, x: j.x, z: j.z, y: j.y, yaw: j.yaw, lip: j.lip, branch: j.branch, kind: j.kind, len: j.len, width: j.width, lateral: j.lateral, gap: j.gap, landH: j.landH, clear: j.clear })),
    branches: branchesRT.map((b) => {
      const points = [];
      for (let i = b.i0; i <= b.i1; i += 2) points.push({ x: BX[i], y: heightAt(BX[i], BZ[i]), z: BZ[i] });
      if ((b.i1 - b.i0) % 2) points.push({ x: BX[b.i1], y: heightAt(BX[b.i1], BZ[b.i1]), z: BZ[b.i1] });
      return { id: b.id, kind: b.kind, fromS: b.fromS, toS: b.toS, length: b.length, name: b.name, risk: b.risk, side: b.side, open: !!b.open, surface: b.deck ? "wood" : b.surface || "dirt", points };
    }),
    mapPolylines,
    startGrid,
    update,
    // Detail level for the frame-rate governor: 2 full, 1 reduced, 0 minimum.
    // Lowers the scenery draw distance, the fine-terrain radius and the shadow map size.
    setDetail(level) {
      const d = Math.max(0, Math.min(2, level | 0));
      cullR = [330, 440, CULL_R][d];
      lodR = [100, 140, LOD_R][d];
      scene.fog.far = Math.min(SKY.fog.far, cullR + 160);
      scene.fog.near = Math.min(SKY.fog.near, scene.fog.far * 0.3);
      const size = d === 2 && hi ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    },
    // extras (not part of the contract)
    group: root,
    sun,
    stats: { terrainTris, fineChunks, chunks: terrain.children.length, trees: (items.pine || []).length + (items.palm || []).length, rocks: (items.rock || []).length, bushes: (items.bush || []).length, spectators: crowd.length, colliders: colliders.length, branches: branchesRT.length, ramps: jumps.length, scenery: Object.fromEntries(Object.keys(items).map((k) => [k, items[k].length])) },
    configureRenderer(renderer) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = SKY.exposure;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); } });
      detailTex.dispose(); archTex.dispose(); waveTex.dispose();
      scene.fog = null;
    },
    _debug: { C, T, ctx, locate, locateB, rawGround, groundAt, kickAt, branchesRT, jumpsRT: jumps },
  };
  return world;
}
