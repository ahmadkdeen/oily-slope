// Downhill Dynasty 3D: race simulation (bike physics, steering, AI, combat, items, tricks, scoring).
// No three.js, no imports: the world (see CONTRACT3D.md, world.js) is passed in.
// Deterministic from seed: all randomness comes from seeded mulberry32 streams.
//
// Conventions: metres, seconds, radians, +Y up. Forward vector of heading `yaw` is
// (-sin yaw, 0, -cos yaw); positive yaw turns LEFT. Right vector = (cos yaw, 0, -sin yaw).
// RiderState.steer is + = right (input right), RiderState.lean is + = left (cast pose).
//
// Steering is a kinematic bicycle model: steering changes the heading, never the position.
// Velocity follows the heading through tyre grip (lateral slip decays at a surface-dependent
// rate, limited by a surface-dependent grip acceleration), so sideways travel only comes from
// where the bike points (plus knock-backs from hits and rider-rider contact).
//
// Ownership rule: every rider owns its own scratch objects. Values written by world.normalAt /
// courseAt / frameAt go into per-caller objects, never shared between riders.
//
// Input extension: besides the contract's booleans, an Input may carry `steer` (number -1..1,
// + = right) as an analog steering target (gamepad stick; CPU riders use it). The steer ramp
// still applies, so analog input cannot snap the bars either.
//
// v2.3 (CONTRACT3D "play-test feedback"): RaceInput adds sprint, leanFwd, leanBack, hop, slide,
// bail (aliases: tuck / leanF = leanFwd, leanB = leanBack). RiderState adds stamina 0..1,
// sprinting, leanFB -1 (back) .. +1 (forward), hopPreload 0..1, hopT (s since the hop pop, -1
// when none), sliding, drift (rad, + = heading rotated right of the velocity, as steer right),
// slide (-1..1 = drift / max drift), stagger 0..1, staggerSide (+1 = knocked to the victim's own
// right), tricksDone (names). Events add hop {id, power, perfect}, slide {id, on},
// trickReward {id, trick, level, item}; hit is {id: attacker, target, by (= id), kind, weapon,
// power 0..1, pos}. Natural launches happen wherever the ground falls away faster than a
// ballistic path (see TUNING LAUNCH_*); in the air the lean keys pitch the bike and the landing
// must match the slope (LAND_PITCH).
//
// v2.4 (CONTRACT3D "online multiplayer"): createRace({ world, riders, seed, holdStart }); a rider
// def may have remote: true. holdStart: phase 'waiting' until race.go() starts the countdown.
// race.netState(id) -> compact state of a local rider (fields per contract plus n = send counter,
// bs = boosting; act = [type, t, actionId, dir], trk = [name, t], tkn = pickup ids serial*256+index).
// race.setRemoteState(id, st, ageMs) drives a remote rider (older n ignored; extrapolated from v
// for at most NET_EXTRAP s; corrections decay at NET_SMOOTH 1/s; a jump > NET_SNAP m or a
// respawn snaps). Hits on remote riders: hit event with remote: true, seq, side, and an entry in
// race.outbox [{seq, target, kind (HITS key), weapon, power, from: [x, z], by}], last 16.
// race.applyRemoteHit({target, kind, weapon, power, from, by, seq?}) applies one to a local
// rider (hit event with net: true, side). Events emitted between updates arrive with the next
// update. Online races end when all riders finished or NET_FINISH_WAIT s after the local
// human(s) finished; places by finish time, place points re-dealt, others dnf: true.

// ---------------------------------------------------------------- tuning
export const TUNING = {
  // steering (bicycle model)
  WB: 1.1,              // wheelbase m: yawRate = speed * tan(steerAngle) / WB
  STEER_MAX0: 0.6,      // max steer angle at standstill (rad)
  STEER_V0: 4.6,        // maxSteer(v) = STEER_MAX0 / (1 + (v / STEER_V0)^STEER_P)
  STEER_P: 1.6,         //   -> 0.6 rad at 0, 0.24 at 6 m/s, 0.106 at 12 m/s
  STEER_HI: 1.0,        // ...but never below STEER_HI / v: above ~20 m/s full lock turns at a
                        //   constant STEER_HI / WB = 0.9 rad/s (a 180 in about 3.5 s at any speed)
  STEER_RAMP: 4.0,      // steer units per second toward a held direction
  STEER_CENTER: 6.0,    // steer units per second back toward centre / when reversing
  TUCK_STEER: 0.65,     // steer angle multiplier while tucked
  BRAKE_STEER: 1.15,    // braking while steering tightens the turn
  AIR_YAW: 0.9,         // rad/s of yaw control in the air at full lock (v2.7: was 1.4)
  AIR_ALIGN: 1.6,       // 1/s: heading relaxes toward the velocity direction in the air (v2.7: was 0.9;
                        // full lock held now settles at 0.56 rad, under LAND_MISALIGN)
  SLIP_MAX: 0.14,       // rad: max drift angle (heading ahead of velocity) before the front washes out
  SLIP_K: 3.0,          // 1/s: how fast the heading may build that drift angle beyond grip
  SCRUB: 0.035,        // speed loss per m/s^2 of tyre lateral force (cornering scrub)
  // longitudinal
  G: 9.81,
  GK: 1.0,              // gravity gain along the ground (1 = real)
  G_AIR: 13.0,          // gravity in the air (a bit gamey so jumps feel snappy)
  CD: 0.0022,           // drag per metre (a = CD * v^2), upright: 35 m/s on a 30% slope
  TUCK_DRAG: 0.70,      // drag multiplier while tucked
  V_HI: 41.0,           // above this, extra drag (soft top speed; tucked about 42, boost about 48)
  CD_HI: 0.05,          // a += CD_HI * (v - V_HI)^2
  PEDAL: 4.5,           // pedal accel m/s^2, full up to PEDAL_FULL, fades to 0 at PEDAL_ZERO
  PEDAL_FULL: 7.0,
  PEDAL_ZERO: 15.0,
  BRAKE: 9.0,
  BOOST_ACC: 5.0,
  BOOST_DRAIN: 0.4,     // meter per second while boosting (full bar = 2.5 s)
  TRICK_KICK_BASE: 2.0, TRICK_KICK_PER: 200, TRICK_KICK_MAX: 8.0, // speed kick on a landed trick (m/s)
  BOOST_ON: false,      // v2.6: boost removed from the game (no key, no meter, no crates, CPUs don't boost)
  DRAFT_DRAG: 0.72,     // drag multiplier in a slipstream
  DRAFT_ACC: 0.3,
  // ground / air
  POP: 1.0,             // extra vertical m/s at kicker lips
  JUMP_HALF_W: 3.5,     // half width of a kicker for lip crossing
  AIR_MIN_T: 0.12,      // ballistic hops shorter than this (and lower than AIR_MIN_H) are not "air"
  AIR_MIN_H: 0.35,
  LAND_MISALIGN: 0.85,  // (v2.7: was 0.6) rad between heading and velocity at landing = crash
  LAND_MAX_VN: 19.0,    // (v2.7: was 17) normal impact speed that crashes even when aligned
  LAND_SOFT_VN: 8.0,    // above this, landing costs speed
  CREST_VN: 12,         // CPUs slow for a natural crest whose landing would hit harder than this
  CREST_MARGIN: 2.5,
  FLIGHT_NEG: 1,
  AI_RUNS: 0,
  NARROW_AI: 1,
  EVADE_P: 1,
  AI_BRAKE: 8.5,        // the deceleration CPUs plan their braking with
  CREST_YAW: 0.18,
  LAND_SPREAD: 0.1,     // CPU ramp/crest windows: lateral landing error per metre of flight
  // crashes
  CRASH_T: 2.4,         // long enough to watch the wipeout tumble
  RESPAWN_SPEED: 5.0,
  COLLIDE_MIN_V: 4.0,   // slower than this, colliders just block instead of crashing
  RIDER_R: 0.5,         // rider-rider contact radius (soft circle push)
  BODY_R: 0.35,         // rider vs collider radius
  // combat
  HIT_ALONG: 1.7,       // m along the attacker's heading
  HIT_SIDE: 1.9,        // m to either side
  ATTACK_CD: 0.9,
  THROW_CD: 0.6,
  THROW_V: 16,          // bottle speed relative to the thrower, m/s
  WOBBLE_T: 0.8,
  INVULN_T: 1.2,
  TRICK_LINE_MUL: 1.5,  // trick points multiplier for landings on a 'trick' branch
  KNOCK_DECAY: 4.0,     // 1/s decay of knock-back velocity
  // ---- v2.3 riding controls (Downhill Domination set)
  SPRINT_ACC: 6.5,      // sprint: hard pedalling, full force up to SPRINT_FULL m/s...
  SPRINT_FULL: 9,
  SPRINT_ZERO: 20,      // ...fading to nothing here (it is a corner-exit / flat tool, not a top speed)
  STAMINA_DRAIN: 1 / 3, // r.stamina per second while sprinting (3 s from full)
  STAMINA_FILL: 1 / 5,  // per second while not sprinting (5 s from empty)
  HOP_V0: 3.5,          // bunny hop pop along the ground normal: HOP_V0 .. HOP_V1 m/s by preload
  HOP_V1: 5.5,
  HOP_PRELOAD: 0.35,    // s of crouch for a full pop
  HOP_CD: 0.4,          // s after a hop lands (or after a pop) before the next one
  POP_WINDOW: 0.15,     // releasing the hop this long before/after a launch adds the hop to it
  LEAN_RATE: 6.0,       // r.leanFB follows the lean keys at this rate (1/s)
  AIR_PITCH: 1.6,       // rad/s of pitch in the air at full lean (v2.7: was 2.5, too twitchy)
  AUTO_LEVEL: 2.0,      // 1/s: with no lean input the bike pitch relaxes toward the landing slope
  PITCH_MAX: 1.4,       // rad: pitch clamp in the air
  LAND_PITCH: 38 * Math.PI / 180,  // (v2.7: was 30) pitch vs ground slope at touchdown beyond this = 'landing' crash
  LAND_PITCH_SHORT: 0.5,  // ...relaxed by this (rad) for airs shorter than SHORT_AIR
  SHORT_AIR: 0.5,       // s (v2.7: was 0.35): small jumps get the relaxed pitch tolerance
  LEANB_DRAG: 1.06,     // lean back on the ground: a little more drag...
  LEANB_VN: 1.25,       // ...but LAND_MAX_VN x this, half the hard-landing speed loss...
  LEANB_PITCH: 8 * Math.PI / 180, // ...and this much more pitch tolerance
  LEANB_POP: 0.03,      // natural launch with weight back: + this x speed of upward pop (~10%)
  SLIDE_YAW: 1.8,       // powerslide: yaw rate up to 1.8x the bicycle model at full lock
  SLIDE_DRIFT: 35 * Math.PI / 180, // max angle between heading and velocity
  SLIDE_SLIP: 2.6,      // 1/s lateral slip decay while sliding (dirt 14): the velocity lags
  SLIDE_SCRUB: 6.0,     // m/s^2 speed loss while sliding
  SLIDE_MIN_V: 6,
  BAIL_T: 1.3,
  // natural launches: on the ground the rider leaves it when the ballistic path (G_AIR) starting
  // along the current ground tangent clears the ground LAUNCH_T seconds ahead by more than
  // LAUNCH_CLEAR, i.e. v^2 * kappa > G_AIR * cos(slope) + 2 * LAUNCH_CLEAR / LAUNCH_T^2 (~5 m/s^2
  // of margin against micro-hops), and is still clear halfway there.
  LAUNCH_T: 0.2,
  LAUNCH_CLEAR: 0.1,
  EDGE_HOLD: 12,        // extra m/s^2 of hold when rolling off the side edge of the trail
  STEP_HOLD: 9,         // single-step drop check (ledges) keeps the v2.2 suspension margin
  // combat (v2.3): melee loss of speed, knock and stagger grow with the weapon level
  MELEE_R: 2.6,         // reach (m) with a generous forward arc
  MELEE_AIM: 3.0,       // auto-aim: the nearest rival in front within this is hit too
  MELEE_BACK: -0.8,     // how far behind the attacker's hips a swing still lands (m along)
  LOSS0: 0.25, LOSS5: 0.45,     // victim speed lost at level 0 / level 5
  KNOCK0: 3.5, KNOCK5: 8.0,     // lateral knock m/s away from the attacker
  STAGGER0: 0.6, STAGGER5: 1.0, // seconds of stagger
  STAGGER_STEER: 0.6,   // steering authority lost at full stagger
  DOWN_BASE: 0.07, DOWN_LV: 0.06, // crash chance (Kick+): (DOWN_BASE + DOWN_LV*(lv-2)) * speed factor
  ATK_DV: 1.5,          // attacker speed boost on a hit
  AI_SPRINT: 1, AI_SLIDE: 1, AI_HOP: 1, // CPU use of the v2.3 controls (0 = off, for tests)
  // v2.4 online: remote riders
  NET_EXTRAP: 0.25,     // s, longest extrapolation from the last received state
  NET_SMOOTH: 8,        // 1/s, decay rate of a position correction
  NET_SNAP: 8,          // m, a correction larger than this teleports
  NET_FINISH_WAIT: 25,  // s after the local human finished before the race is closed
  // v2.5 tracks
  CREST_CHAIN: 0,       // 1: a crest leading into a slower crest is capped too (off: it would change coast)
  BUMP_VMAX: 26,       // m/s, CPU speed cap on a fully bumpy surface (stairs); cobbles less
  BUMP_PITCH: 0.06,     // rad, pitch chatter on a fully bumpy surface
  BUMP_ROLL: 0.6,       // m/s^2 extra rolling loss at bumpy 1, above 10 m/s, grows with speed
  WALL_VN: 9,           // m/s, hitting a wall / building faster than this (normal to it) crashes
  RAIL_VN: 7,           // m/s, same for a rail; slower contacts scrape along it
};
const T = TUNING;

// surface: roll = rolling resistance m/s^2, grip = max tyre lateral accel m/s^2,
// slip = 1/s decay rate of lateral slip velocity (dirt grips fast, sand/grass drift)
export const SURFACES = {
  dirt:  { roll: 0.12, grip: 31, slip: 14 },
  rock:  { roll: 0.18, grip: 26, slip: 11 },
  wood:  { roll: 0.10, grip: 26, slip: 11 },
  grass: { roll: 0.70, grip: 21, slip: 7 },
  sand:  { roll: 0.55, grip: 17, slip: 5 },
  water: { roll: 2.50, grip: 12, slip: 3 },
  // v2.5 defaults for the other tracks' names (a track's world.surfaces values win for these).
  // bumpy = stair / cobble chatter (0..1: pitch jitter, CPUs ease off), oob = touching it is a wipeout
  snow:     { roll: 0.35, grip: 22, slip: 8 },
  powder:   { roll: 0.80, grip: 19, slip: 6 },
  packed:   { roll: 0.14, grip: 26, slip: 10 },
  ice:      { roll: 0.04, grip: 9,  slip: 2 },
  ash:      { roll: 0.40, grip: 22, slip: 8 },
  scoria:   { roll: 0.30, grip: 24, slip: 9 },
  basalt:   { roll: 0.15, grip: 27, slip: 11 },
  lava:     { roll: 2.50, grip: 10, slip: 3, oob: true },
  mud:      { roll: 0.90, grip: 18, slip: 6 },
  gravel:   { roll: 0.30, grip: 23, slip: 9 },
  cobble:   { roll: 0.22, grip: 25, slip: 11, bumpy: 0.45 },
  asphalt:  { roll: 0.08, grip: 32, slip: 15 },
  concrete: { roll: 0.09, grip: 30, slip: 14 },
  stairs:   { roll: 0.45, grip: 24, slip: 10, bumpy: 1 },
  metal:    { roll: 0.08, grip: 22, slip: 9 },
};
// the six names tuned here; a track may not override these
const OWN_SURFACES = new Set(['dirt', 'rock', 'wood', 'grass', 'sand', 'water']);
// per race: SURFACES + the track's own values (world.surfaces) for every other name
function mergeSurfaces(ws) {
  const out = {};
  for (const k of Object.keys(SURFACES)) out[k] = { ...SURFACES[k] };
  if (ws && typeof ws === 'object') {
    for (const k of Object.keys(ws)) {
      if (OWN_SURFACES.has(k)) continue;
      const v = ws[k] || {}, d = out[k] || SURFACES.dirt, e = { ...d };
      for (const f of ['roll', 'grip', 'slip', 'bumpy']) if (Number.isFinite(v[f])) e[f] = v[f];
      if (v.oob != null) e.oob = !!v.oob;
      if (!out[k]) { e.bumpy = Number.isFinite(v.bumpy) ? v.bumpy : 0; e.oob = !!v.oob; }
      e.grip = Math.max(4, e.grip); e.slip = Math.max(0.5, e.slip); e.roll = Math.max(0, e.roll);
      out[k] = e;
    }
  }
  return out;
}

export const TRICKS = {
  'No-Hander': { dur: 0.40, pts: 150 },
  'Can-Can':   { dur: 0.50, pts: 200 },
  'Superman':  { dur: 0.60, pts: 250 },
  'Bar Spin':  { dur: 0.70, pts: 300 },
  'Tail Whip': { dur: 0.75, pts: 350 },
  'Backflip':  { dur: 0.95, pts: 500 },
  '360':       { dur: 1.00, pts: 600 },
};
const TRICK_BY_KEY = ['Superman', 'Can-Can', 'No-Hander'];
// combos (v2.6, keys Q = trick1, E = trick2, Space = trick3): 1+2 Tail Whip, 1+3 Bar Spin,
// 2+3 Backflip, all three 360
const comboOf = (h1, h2, h3) => h1 && h2 && h3 ? '360' : h1 && h2 ? 'Tail Whip' : h2 && h3 ? 'Backflip' : h1 && h3 ? 'Bar Spin' : null;
const COMBO_UPGRADE_WINDOW = 0.18; // keys pressed by hand land up to ~150 ms apart

export const PLACE_PTS = [1000, 600, 300, 100];

// Progressive combat: the weapon is a level. Each 'Combat' crate goes up one level, a crash or
// a hard hit taken goes down one. Levels 4 and 5 also carry THROWS throws (refilled on upgrade).
export const WEAPONS = ['Shove', 'Punch', 'Kick', 'Stick', 'Bottle', 'Oil Can'];
const THROWS = 3;
// knock = sideways shove m/s (decays at KNOCK_DECAY, ~knock/4 metres), mul = speed multiplier,
// down = chance to knock a rider off a balanced bike (off balance riders always go down),
// hard = the victim loses a weapon level. act = cast action type for the swing.
// v2.3: melee entries carry their level `lv`; their speed loss, knock and stagger come from the
// level (TUNING LOSS0..LOSS5, KNOCK0..KNOCK5, STAGGER0..STAGGER5) and Kick and above can knock a
// balanced rider down with a chance growing with level and speed. power = 0..1 for impact effects.
// Throws and slicks keep fixed values (knock m/s, mul = speed kept, wob = stagger s, down chance).
const HITS = {
  shove:  { lv: 0, pts: 75,  power: 0.35, hard: false, act: 'punch' },
  punch:  { lv: 1, pts: 125, power: 0.5,  hard: false, act: 'punch' },
  kick:   { lv: 2, pts: 150, power: 0.65, hard: true,  act: 'kick' },
  stick:  { lv: 3, pts: 200, power: 0.8,  hard: true,  act: 'stick' },
  bottle: { lv: 4, pts: 250, power: 0.9,  hard: true,  act: 'stick' }, // melee swing
  oil:    { lv: 5, pts: 300, power: 1.0,  hard: true,  act: 'stick' }, // melee swing
  // v2.8: a bottle or can that connects always wipes the rider out (was a 25% chance)
  bottleThrow: { knock: 5.0, mul: 0.75, pts: 200, down: 1.0, wob: 0.8, power: 0.8, hard: true },
  oilThrow:    { knock: 5.0, mul: 0.75, pts: 225, down: 1.0, wob: 0.8, power: 0.85, hard: true },
  slick:       { knock: 0.0, mul: 0.92, pts: 100, down: 0.00, wob: 1.3, power: 0.3, hard: false },
};
const MELEE = ['shove', 'punch', 'kick', 'stick', 'bottle', 'oil'];
const TAKEDOWN_PTS = 150;
const POINTS_CRATE = 250;
const SLICK_R = 2.2, SLICK_LIFE = 12, SLICK_MAX = 16;
const PICKUP_KINDS = ['Combat', 'Points']; // 'Boost' removed in v2.6
const PICKUP_WEIGHTS = [0.66, 0.34]; // Combat, Points (Boost removed)
const PICKUP_RESPAWN = 4.0;
const PICKUP_R = 1.1;

// v2.3 inputs: sprint, leanFwd, leanBack, hop, slide, bail. Aliases accepted: tuck and leanF for
// leanFwd, leanB for leanBack.
const KEYS = ['left', 'right', 'up', 'down', 'tuck', 'attack', 'throw', 'boost', 'trick1', 'trick2', 'trick3',
  'sprint', 'leanFwd', 'leanBack', 'leanF', 'leanB', 'hop', 'slide', 'bail'];
// how high the WHEELS must be above the ground to pass over a collider (a hop clears rocks, hay,
// fences and thin posts; nobody hops a tree)
const COLLIDER_H = { tree: 7, post: 1.0, fence: 0.8, hay: 0.8, log: 0.5, rail: 1.1 };
// v2.5: a collider may carry h (its height): the wheels must be above it (rails a little more).
// Walls and buildings are never hopped (see wallTop: only a rider on top of something as tall,
// a roof deck, passes over them).
const SOLID = new Set(['wall', 'building']);
const colliderClear = (c) => (SOLID.has(c.kind) ? Infinity
  : Number.isFinite(c.h) ? c.h + (c.kind === 'rail' ? 0.15 : 0)
  : c.kind === 'rock' ? Math.min(1.3, 0.45 + 0.5 * c.r) : COLLIDER_H[c.kind] || 3);

// ---------------------------------------------------------------- helpers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
export function maxSteer(v) {
  const lo = T.STEER_MAX0 / (1 + Math.pow(Math.max(0, v) / T.STEER_V0, T.STEER_P));
  return v > 1 ? Math.max(lo, Math.atan(T.STEER_HI / v)) : lo;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(seed, salt) {
  let h = (seed * 2654435761) ^ (salt * 2246822519);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
const blankInput = () => { const o = {}; for (const k of KEYS) o[k] = false; o.steer = null; return o; };
const newCourse = () => ({ s: 0, lateral: 0, halfWidth: 5, onTrail: true, outOfBounds: false });
const newFrame = () => ({ x: 0, y: 0, z: 0, yaw: 0, halfWidth: 5, zone: '' });

// max path curvature (1/m) a bike can hold at speed v with steer multiplier mult
const maxCurv = (v, mult) => Math.tan(maxSteer(v) * mult) / T.WB;
// highest speed at which curvature kappa can be held (steering limit and grip limit)
export function cornerSpeed(kappa, mult = 1, grip = SURFACES.dirt.grip) {
  if (kappa < 1e-4) return 60;
  let lo = 0, hi = 60;
  for (let it = 0; it < 24; it++) {
    const m = (lo + hi) * 0.5;
    if (maxCurv(m, mult) >= kappa && m * m * kappa <= grip) lo = m; else hi = m;
  }
  return lo;
}

// ---------------------------------------------------------------- race
export function createRace({ world, riders, seed = 1, holdStart = false }) {
  const finishS = world.finishS;
  const n = riders.length;
  const humans = riders.filter((r) => r.human).length;
  // v2.4 online: riders with remote: true are driven only by setRemoteState (see stepRemote)
  const online = riders.some((r) => r.remote);
  const mainRng = mulberry32(hashSeed(seed, 1));
  // v2.5: surface table for this world (the track's values for names beyond the coast six)
  const SURF = mergeSurfaces(world.surfaces);
  const surfOf = (name) => SURF[name] || SURF.dirt;
  // the street level at a wall / building collider (a roof deck may cover it): the lowest mean of
  // two opposite samples around it (a pair cancels the slope), out to 8 m past its circle
  const wallBases = new WeakMap();
  function wallBase(c) {
    let b = wallBases.get(c);
    if (b == null) {
      b = Infinity;
      for (const rr of [c.r + 1.2, c.r + 4, c.r + 8]) {
        for (let k = 0; k < 4; k++) {
          const dx = rr * Math.cos(k * TAU / 8), dz = rr * Math.sin(k * TAU / 8);
          b = Math.min(b, 0.5 * (world.heightAt(c.x + dx, c.z + dz) + world.heightAt(c.x - dx, c.z - dz)));
        }
      }
      wallBases.set(c, b);
    }
    return b;
  }

  // ------------------------------------------------------------ tracks: main line + branches (AI)
  // Every track is sampled every LS metres of MAIN-EQUIVALENT s (the progress unit). On a branch
  // one sample spans LS / ratio metres of real trail, ratio = (toS - fromS) / length.
  const LS = 4;
  const endS = finishS + 120;
  const branchList = Array.isArray(world.branches) ? world.branches : [];
  const branchById = new Map();
  for (const b of branchList) branchById.set(b.id, b);
  const branchRatio = (id) => {
    const b = id == null ? null : branchById.get(id);
    return b ? Math.max(0.05, (b.toS - b.fromS) / Math.max(1, b.length || (b.toS - b.fromS))) : 1;
  };
  function makeTrack(id, s0, s1, kind, name) {
    const NS = Math.max(2, Math.ceil((s1 - s0) / LS) + 1);
    const ratio = branchRatio(id);
    const t = { id, kind, name, s0, s1, ratio, NS, index: 0,
      CX: new Float64Array(NS), CZ: new Float64Array(NS), CYAW: new Float64Array(NS), CHW: new Float64Array(NS), KAP: new Float64Array(NS),
      GRIP: new Float64Array(NS), BUMP: new Float64Array(NS) };
    const f = newFrame();
    for (let k = 0; k < NS; k++) {
      const s = Math.min(s0 + k * LS, s1);
      if (id == null) world.frameAt(s, f); else world.frameAt(s, f, id);
      t.CX[k] = f.x; t.CZ[k] = f.z; t.CYAW[k] = f.yaw; t.CHW[k] = f.halfWidth || 5;
      const sf = surfOf(world.surfaceAt(f.x, f.z));
      t.GRIP[k] = sf.grip; t.BUMP[k] = sf.bumpy || 0;
    }
    for (let k = 0; k < NS; k++) {
      const a = Math.max(0, k - 1), b = Math.min(NS - 1, k + 1);
      t.KAP[k] = b > a ? wrap(t.CYAW[b] - t.CYAW[a]) / (((b - a) * LS) / ratio) : 0; // per real metre
    }
    if (id != null && NS > 4) {
      // the junctions: a branch may leave or rejoin the main line at an angle. Put that kink into
      // the first and last samples so the speed planning brakes for it.
      world.frameAt(Math.max(0, s0 - LS), f);
      const kin = wrap(t.CYAW[0] - f.yaw) / (2 * LS / ratio);
      world.frameAt(s1 + LS, f);
      const kout = wrap(f.yaw - t.CYAW[NS - 1]) / (2 * LS / ratio);
      for (const k of [0, 1]) if (Math.abs(kin) > Math.abs(t.KAP[k])) t.KAP[k] = kin;
      for (const k of [NS - 2, NS - 1]) if (Math.abs(kout) > Math.abs(t.KAP[k])) t.KAP[k] = kout;
    }
    return t;
  }
  const tracks = [makeTrack(null, 0, endS, 'main', 'MAIN')];
  for (const b of branchList) tracks.push(makeTrack(b.id, b.fromS, b.toS, b.kind, b.name));
  tracks.forEach((t, k) => { t.index = k; });
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const MAIN = tracks[0];
  const tIdx = (t, s) => clamp((s - t.s0) / LS, 0, t.NS - 1.001);
  function tLerp(t, arr, s) {
    const fi = tIdx(t, s), k = Math.floor(fi), u = fi - k;
    return arr[k] + (arr[k + 1] - arr[k]) * u;
  }
  function tFrame(t, s, out) {
    const fi = tIdx(t, s), k = Math.floor(fi), u = fi - k;
    out.x = t.CX[k] + (t.CX[k + 1] - t.CX[k]) * u;
    out.z = t.CZ[k] + (t.CZ[k + 1] - t.CZ[k]) * u;
    out.yaw = t.CYAW[k] + wrap(t.CYAW[k + 1] - t.CYAW[k]) * u;
    out.halfWidth = t.CHW[k] + (t.CHW[k + 1] - t.CHW[k]) * u;
    return out;
  }
  // decision points: branches grouped by where they leave the main line
  const splits = [];
  for (const b of [...branchList].sort((a, c) => a.fromS - c.fromS)) {
    const last = splits[splits.length - 1];
    if (last && Math.abs(last.s - b.fromS) < 15) last.branches.push(b);
    else splits.push({ s: b.fromS, branches: [b] });
  }

  // ------------------------------------------------------------ colliders (spatial hash)
  const CELL = 6;
  const cgrid = new Map();
  const ckey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
  const colliders = world.colliders || [];
  for (const c of colliders) {
    const rr = c.r + T.BODY_R + 0.5;
    const x0 = Math.floor((c.x - rr) / CELL), x1 = Math.floor((c.x + rr) / CELL);
    const z0 = Math.floor((c.z - rr) / CELL), z1 = Math.floor((c.z + rr) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = ckey(cx, cz);
      let a = cgrid.get(k); if (!a) cgrid.set(k, (a = [])); a.push(c);
    }
  }
  const cellAt = (x, z) => cgrid.get(ckey(Math.floor(x / CELL), Math.floor(z / CELL)));
  // a wall / building with a height that the rider is above (on a roof deck): not an obstacle
  const onTopOf = (c, r) => Number.isFinite(c.h) && SOLID.has(c.kind) && r.pos.y > wallBase(c) + c.h - 0.5;

  // ------------------------------------------------------------ kickers
  // world.jumps: { s, x, z, yaw, lip, branch, kind }. (x, z) is taken as the lip; we look for the
  // actual crest of the ramp just around it in heightAt (relative to the ground slope before the
  // ramp), so the takeoff of a double is never confused with its landing ramp.
  const jumps = [];
  for (const j of world.jumps || []) {
    const fx = -Math.sin(j.yaw), fz = -Math.cos(j.yaw);
    const kind = j.kind || 'kicker';
    const hAt = (d) => world.heightAt(j.x + fx * d, j.z + fz * d);
    const h14 = hAt(-14), h10 = hAt(-10), g0 = (h10 - h14) / 4; // ground grade before the ramp
    let best = -1e9, bestD = 0;
    for (let d = -3; d <= 1.5; d += 0.25) {
      const bump = hAt(d) - (h14 + g0 * (d + 14));
      if (bump > best) { best = bump; bestD = d; }
    }
    let lipD = bestD, slope;
    if (kind === 'drop') { lipD = 0; slope = g0; }
    else if (best >= 0.25) slope = (hAt(lipD) - hAt(lipD - 1.5)) / 1.5;
    else { lipD = 0; slope = clamp((j.lip || 1) / 2.5, 0.3, 1.0); } // ramp not in heightAt: fake it
    slope = Math.min(slope, 1.0); // quarter pipes: cap the launch at 45 degrees
    jumps.push({ s: j.s, x: j.x + fx * lipD, z: j.z + fz * lipD, fx, fz, slope, lip: j.lip || 1,
      kind, branch: j.branch == null ? null : j.branch, vmin: 0, vmax: 99, airT: 0 });
  }
  const nTmp = { x: 0, y: 1, z: 0 }, cTmp = {}, fTmp = {};
  // Ramp speed windows. Flight is simulated straight off the lip for 6..50 m/s. A landing is bad
  // when it is hard (vn close to the crash limit) or when it is "cased": ground rising just ahead
  // of the touchdown (a landing face or the next takeoff). Doubles, gaps and step-ups get the
  // contiguous good band around the softest landing; other ramps only get a top speed.
  function flight(j, v, vy0) {
    let x = j.x, z = j.z, y = world.heightAt(x, z) + 0.02, vy = vy0 !== undefined ? vy0 : (T.FLIGHT_NEG ? v * j.slope : Math.max(0, v * j.slope)) + (j.kind === 'drop' ? 0.3 : T.POP);
    const vx = j.fx * v, vz = j.fz * v, h = 1 / 60;
    for (let t = h; t < 4; t += h) {
      x += vx * h; z += vz * h; vy -= T.G_AIR * h; y += vy * h;
      const g = world.heightAt(x, z);
      if (y <= g) {
        world.normalAt(x, z, nTmp);
        const vn = -(vx * nTmp.x + vy * nTmp.y + vz * nTmp.z);
        let rise = 0;
        for (const d of [0.8, 1.6, 2.4, 3.5, 5, 6.5]) rise = Math.max(rise, world.heightAt(x + j.fx * d, z + j.fz * d) - g - (d > 3 ? 0.25 : 0));
        const cased = rise > 0.35;
        // landing off the trail (the course bends away under a long flight)
        const c = world.courseAt(x, z, cTmp);
        let hwL = c.halfWidth || 5;
        // the trail may narrow just after the touchdown (a bridge, a gate): we need to be inside that
        for (const dd of [6, 12, 18, 24]) { world.frameAt(c.s + dd, fTmp, c.branch || null); hwL = Math.min(hwL, fTmp.halfWidth || hwL); }
        // (a long flight lands less precisely: allow LAND_SPREAD m of lateral error per metre flown)
        let off = c.outOfBounds || Math.abs(c.lateral) + T.LAND_SPREAD * v * t > hwL - 1.2;
        // ...or the trail has turned under us: we land pointing the wrong way
        if (!off && j.kind !== 'hip') { world.frameAt(c.s, fTmp, c.branch || null); off = Math.abs(wrap(fTmp.yaw - Math.atan2(-j.fx, -j.fz))) > (j.kind === 'crest' ? T.CREST_YAW : 0.3); }
        return { vn, t, cased, off };
      }
    }
    return { vn: 99, t: 4, cased: false, off: true };
  }
  const GAPPY = new Set(['double', 'gap', 'step-up']);
  for (const j of jumps) {
    const res = [];
    for (let v = 6; v <= 50; v += 1) res.push({ v, ...flight(j, v) });
    j.res = res;
    const vnMin = Math.min(...res.map((q) => q.vn));
    j.vnMin = vnMin;
    const hardV = (q) => q.vn > 13 || q.off;
    if (GAPPY.has(j.kind)) {
      // runs of good speeds (soft and not cased); the default window is the widest reachable one,
      // earlier on ties. All runs are kept: a CPU that cannot reach the fast run (a hairpin right
      // before a double) rolls it in a slower one instead of casing it.
      const good = (q) => !q.cased && !q.off && q.vn <= 11.5;
      let bestScore = -1e9;
      j.runs = [];
      for (let a = 0; a < res.length; a++) {
        if (!good(res[a]) || (a > 0 && good(res[a - 1]))) continue;
        let b = a; while (b < res.length - 1 && good(res[b + 1])) b++;
        const run = { lo: res[a].v - (a === 0 ? 6 : 0.5), hi: res[b].v + (b === res.length - 1 ? 60 : 0.5), score: (b - a) - 0.05 * Math.max(0, res[a].v - 12) };
        if (b - a >= 1 || a === 0) j.runs.push(run);
        if (res[a].v > 40) continue;
        if (run.score > bestScore) { bestScore = run.score; j.vmin = run.lo; j.vmax = run.hi; }
      }
    } else {
      let b = -1; while (b < res.length - 1 && !hardV(res[b + 1])) b++;
      if (b >= 0 && b < res.length - 1) j.vmax = res[b].v + 0.5;
    }
  }

  // ---- natural crests: where the ground falls away faster than a rider can follow it
  // (v^2 * curvature > G_AIR + ABSORB) the bike flies. Each track's centreline is checked every
  // LS metres and the flight simulated like a ramp without pop: the crest's top speed is the
  // last one that still lands soft, on the trail and pointing along it. Used by the CPUs only.
  const crests = [], hopCrests = [];
  {
    const fc = newFrame();
    for (const t of tracks) {
      let lastS = -1e9;
      const step = 2 * t.ratio; // every 2 m of real trail
      for (let s = t.s0 + 2 * step; s < t.s1 - step; s += step) {
        if (s - lastS < 8 * t.ratio || s < 30) continue;
        tFrame(t, s, fc);
        const fx = -Math.sin(fc.yaw), fz = -Math.cos(fc.yaw);
        const hm = world.heightAt(fc.x - fx * 2, fc.z - fz * 2), h0 = world.heightAt(fc.x, fc.z), hp = world.heightAt(fc.x + fx * 2, fc.z + fz * 2);
        const cv = (hp - 2 * h0 + hm) / 4;           // vertical curvature (1/m), negative = crest
        if (cv > -0.005) continue;
        if (jumps.some((j) => j.branch === t.id && Math.abs(j.s - s) < 14)) continue;
        const vLaunch = Math.sqrt((T.G_AIR + 2 * T.LAUNCH_CLEAR / (T.LAUNCH_T * T.LAUNCH_T)) / -cv);
        if (vLaunch > 48) continue;
        const g0 = (h0 - hm) / 2;
        const cj = { x: fc.x, z: fc.z, fx, fz, slope: g0, kind: 'crest' };
        let vmax = 99;
        for (let v = Math.max(12, Math.floor(vLaunch)); v <= 50; v += 1) {
          const q = flight(cj, v, v * g0);
          if (q.vn > T.CREST_VN || q.off) { vmax = Math.max(13, v - T.CREST_MARGIN); break; }
        }
        if (vmax < 99) { crests.push({ s, branch: t.id, vmax, kind: 'crest', cv }); lastS = s; }
        // every crest is a place to bunny hop for extra air (CPU)
        const lastH = hopCrests[hopCrests.length - 1];
        if (!lastH || lastH.branch !== t.id || s - lastH.s > 10 * t.ratio) {
          // the speeds (every 3 m/s from 15) at which a full hop here still lands soft, on the
          // trail and pointing along it
          const ok = [];
          for (let v = 15; v <= 45; v += 3) { const q = flight(cj, v, v * g0 + T.HOP_V1 * 0.9); ok.push(!q.off && !q.cased && q.vn < 11); }
          hopCrests.push({ s, branch: t.id, vmax, vLaunch, ok, cj });
        }
      }
    }
    // v2.5: a crest that throws you (in the air, no brakes) into a slower one just after it must
    // itself be taken slower: its flight eats the braking distance (steep gullies of crests)
    for (let k = crests.length - 2; k >= 0; k--) {
      const a = crests[k], b = crests[k + 1];
      if (a.branch !== b.branch) continue;
      const t = trackById.get(a.branch) || MAIN, gap = (b.s - a.s) / t.ratio;
      const brake = Math.max(0, gap - 0.7 * a.vmax); // about 0.7 s of flight, then 4 m/s^2 of braking
      const lim = Math.floor(Math.sqrt(b.vmax * b.vmax + 2 * 4 * brake));
      if (lim < a.vmax && T.CREST_CHAIN) a.vmax = Math.max(13, lim);
    }
  }

  // ---- rough lap-time model per track (used by the CPUs to judge a route): corner speed from
  // curvature and grip, ramp windows as caps, gravity minus rolling resistance and drag to speed
  // up, 7 m/s^2 to slow down. Returns seconds between main-equivalent s0 and s1.
  function estTime(t, s0, s1) {
    const k0 = Math.max(0, Math.floor((s0 - t.s0) / LS)), k1 = Math.min(t.NS - 1, Math.ceil((s1 - t.s0) / LS));
    const m = k1 - k0 + 1; if (m < 2) return 0;
    const ds = LS / t.ratio, cap = new Float64Array(m), acc = new Float64Array(m);
    for (let q = 0; q < m; q++) {
      const k = k0 + q, S = surfOf(world.surfaceAt(t.CX[k], t.CZ[k]));
      let km = 0; for (let d = -2; d <= 2; d++) km = Math.max(km, Math.abs(t.KAP[clamp(k + d, 0, t.NS - 1)]));
      cap[q] = Math.min(46, cornerSpeed(km * 1.1, 1, S.grip * 0.9));
      const kn = Math.min(t.NS - 1, k + 1);
      const grade = (world.heightAt(t.CX[k], t.CZ[k]) - world.heightAt(t.CX[kn], t.CZ[kn])) / ds;
      acc[q] = T.G * clamp(grade, -0.5, 0.6) - S.roll;
    }
    for (const j of jumps.concat(crests)) {
      if ((j.branch == null ? null : j.branch) !== t.id || j.vmax >= 99) continue;
      const q = Math.round((j.s - t.s0) / LS) - k0;
      if (q >= 0 && q < m) cap[q] = Math.min(cap[q], j.vmax);
    }
    const v = new Float64Array(m); v[0] = Math.min(cap[0], 20);
    for (let q = 1; q < m; q++) { const a = acc[q - 1] - T.CD * 0.8 * v[q - 1] * v[q - 1]; v[q] = Math.min(cap[q], Math.sqrt(Math.max(36, v[q - 1] * v[q - 1] + 2 * Math.max(a, 0.6) * ds))); }
    for (let q = m - 2; q >= 0; q--) v[q] = Math.min(v[q], Math.sqrt(v[q + 1] * v[q + 1] + 2 * 7 * ds));
    let time = 0; for (let q = 0; q < m - 1; q++) time += ds / Math.max(3, 0.5 * (v[q] + v[q + 1]));
    if (estTime.trace) estTime.trace = { cap, acc, v };
    return time;
  }
  for (const t of tracks) if (t.id != null) t.estDT = estTime(t, t.s0, t.s1) - estTime(MAIN, t.s0, t.s1);

  // ------------------------------------------------------------ riders
  const skillPool = [0.97, 0.86, 0.76, 0.68, 0.92, 0.72];
  for (let i = skillPool.length - 1; i > 0; i--) {
    const j = Math.floor(mainRng() * (i + 1)); const t = skillPool[i]; skillPool[i] = skillPool[j]; skillPool[j] = t;
  }
  const R = []; // public RiderState
  const P = []; // private per-rider state
  let cpuIdx = 0;
  for (let i = 0; i < n; i++) {
    const def = riders[i];
    const g = world.startGrid(i);
    const gy = world.heightAt(g.x, g.z);
    R.push({
      id: def.id, name: def.name, human: !!def.human, remote: !!def.remote, dnf: false,
      pos: { x: g.x, y: gy, z: g.z }, vel: { x: 0, y: 0, z: 0 },
      yaw: g.yaw, steer: 0, lean: 0, pitch: 0, speed: 0,
      z: 0, x: 0, y: 0, s: 0, lateral: 0, surface: 'dirt',
      air: false, airTime: 0, tuck: false, pedal: (i * 1.7) % TAU, boost: 0, item: WEAPONS[0], level: 0, ammo: 0,
      action: null, trick: null, crashed: 0, points: 0, place: i + 1, finished: false, finishTime: 0,
      boosting: false, draft: false, braking: false, pedaling: false, yawRate: 0, branch: null,
      // v2.3 controls
      stamina: 1, sprinting: false, leanFB: 0, hopPreload: 0, hopT: -1,
      sliding: false, drift: 0, slide: 0, stagger: 0, staggerSide: 0, tricksDone: [],
    });
    const skill = def.human ? 1 : skillPool[cpuIdx++ % skillPool.length];
    const rng = mulberry32(hashSeed(seed, 100 + i));
    P.push({
      rng,
      input: blankInput(), prev: blankInput(),
      n: { x: 0, y: 1, z: 0 }, c: newCourse(), cAI: newCourse(), f: newFrame(), f2: newFrame(),
      ball: false, ballT: 0, prevX: g.x, prevZ: g.z,
      kvx: 0, kvz: 0, wobble: 0, invuln: 0, oob: false, inSlick: null,
      atkCd: 0, throwCd: 0, actionDur: 0.35,
      trickName: null, trickEl: 0, trickDur: 0, pending: [],
      wasBoosting: false, crashDir: 1, snapT: 0, curBranch: null, lastRoute: null, launchKind: null,
      // v2.3: hop preload (s), hop cooldown, time since the last hop release / launch (s), the
      // hop impulse given at that release, whether the current flight already got a hop
      preload: 0, hopCd: 0, hopRel: 99, hopV: 0, launchT: 99, hopAdded: false, hopFlight: false,
      wobbleDur: T.WOBBLE_T, crashDur: T.CRASH_T, bail: false,
      land: { x: 0, z: 0, t: 0, slope: 0, vn: 0, age: 99 }, // predicted touchdown while in the air
      sp: { x: 0, z: 0 },
      // v2.4 online: action serial (netState act id), pickups taken (tkn), remote-rider state
      actSeq: 0, tkn: [], takeSerial: 0, net: null, ex: 0, ey: 0, ez: 0, seenTkn: new Set(), lastActId: -1, netCr: 0, netInSlick: null,
      ai: {
        skill,
        aggro: 0.25 + rng() * 0.45,
        trickRate: 0.45 + skill * 0.5,
        tuckPref: 0.4 + skill * 0.6,
        dyn: 0, dynTarget: 0, dynHold: 0, runLock: null,
        trickDecided: false, boostHold: false, plan: null, chain: false,
        throwDelay: 0, attackDelay: 0, nextAtk: 0, tuckT: 0, tuckOk: true,
        lines: null, route: null, nextSplit: 0, routeLog: [],
      },
      stats: { routes: {}, trickPtsBranch: 0, crashes: 0, crashKinds: {}, tricks: 0, failedTricks: 0, hitsGiven: 0, hitsTaken: 0, throws: 0, pickups: 0, jumps: 0, kickers: 0, maxSpeed: 0, boosts: 0, brakeT: 0, tuckT: 0, offT: 0, airT: 0, maxAir: 0,
        // v2.3
        natural: 0, naturalAir: 0, naturalMaxAir: 0, hops: 0, hopLaunch: 0, slides: 0, slideT: 0, sprintT: 0, trickRewards: 0, swings: 0, whiffs: 0, leanSaves: 0 },
    });
    const c = world.courseAt(g.x, g.z, P[i].c);
    R[i].z = R[i].s = Math.max(0, c.s); R[i].lateral = c.lateral; R[i].x = c.lateral / (c.halfWidth || 5);
  }

  // ------------------------------------------------------------ AI racing lines (per rider)
  function buildLine(i, t) {
    const { NS, CX, CZ, CYAW, CHW, KAP } = t;
    const A = P[i].ai, rng = mulberry32(hashSeed(seed, 300 + i + 17 * t.index)), sk = A.skill;
    const lat = new Float64Array(NS), vc = new Float64Array(NS), vct = new Float64Array(NS);
    // usable width: the narrowest of this sample and the next 12 m, so the line is already
    // inside a narrowing (bridge, gate) before it starts
    const HWm = new Float64Array(NS);
    for (let k = 0; k < NS; k++) { let m = CHW[k]; for (let d = -1; d <= 3; d++) m = Math.min(m, CHW[clamp(k + d, 0, NS - 1)]); HWm[k] = m; }
    const kAvg = (k0, k1) => { let s = 0, c = 0; for (let k = Math.max(0, k0); k <= Math.min(NS - 1, k1); k++) { s += KAP[k]; c++; } return c ? s / c : 0; };
    const l1 = 60 + rng() * 70, l2 = 27 + rng() * 22, p1 = rng() * TAU, p2 = rng() * TAU;
    const K = 120 * (0.55 + 0.45 * sk);
    for (let k = 0; k < NS; k++) {
      const hw = HWm[k], room = Math.max(0, hw - 1.6);
      const inside = kAvg(k - 1, k + 3);   // at the bend: hug the inside
      const ahead = kAvg(k + 4, k + 10);   // before the bend: set up outside
      let l = clamp(-(inside - 0.6 * ahead) * K, -1, 1) * room * 0.75;
      const amp = (0.12 + 0.25 * (1 - sk) + (hw > 10 ? 0.35 : 0)) * room;
      const s = t.s0 + k * LS;
      l += amp * (0.6 * Math.sin((TAU * s) / l1 + p1) + 0.4 * Math.sin((TAU * s) / l2 + p2));
      if (t.id != null) l *= Math.min(1, k / 3, (NS - 1 - k) / 3); // merge into the main line at both ends
      l = clamp(l, -room, room);
      // stay on the fast surface: if the line point is on slower ground than the centreline,
      // pull it in until it is not (open sections still leave room for different lines)
      if (Math.abs(l) > 1) {
        const rx = Math.cos(CYAW[k]), rz = -Math.sin(CYAW[k]);
        const rollC = surfOf(world.surfaceAt(CX[k], CZ[k])).roll;
        const slow = (q) => surfOf(world.surfaceAt(CX[k] + rx * q, CZ[k] + rz * q)).roll > rollC + 0.1;
        let guard = 0;
        while (Math.abs(l) > 0.5 && slow(l) && guard++ < 40) l -= Math.sign(l) * 0.75;
        if (guard > 0 && Math.abs(l) > 1) l -= Math.sign(l) * 0.75; // keep the tyres off the edge of it
      }
      lat[k] = l;
    }
    for (let pass = 0; pass < 2; pass++) {
      const tmp = Float64Array.from(lat);
      for (let k = 0; k < NS; k++) {
        let s = 0, c = 0;
        for (let d = -2; d <= 2; d++) { const q = k + d; if (q >= 0 && q < NS) { s += tmp[q]; c++; } }
        const room = Math.max(0, HWm[k] - 1.4);
        lat[k] = clamp(s / c, -room, room);
      }
    }
    // corner speeds along the course (curvature of the line ~ centreline curvature, opened a little)
    const margin = 1.04 + 0.22 * (1 - sk);
    for (let k = 0; k < NS; k++) {
      let km = 0;
      for (let d = -2; d <= 2; d++) { const q = clamp(k + d, 0, NS - 1); km = Math.max(km, Math.abs(KAP[q])); }
      const open = 1 / (1 + 0.25 * Math.max(0, CHW[k] - 2) * km);
      const kk = km * open * margin;
      const gr = 0.9 * Math.min(t.GRIP[k], t.GRIP[Math.min(NS - 1, k + 1)], t.GRIP[Math.max(0, k - 1)]);
      vc[k] = cornerSpeed(kk, 1, gr);
      vct[k] = cornerSpeed(kk, T.TUCK_STEER, gr);
      // stairs / cobbles: CPUs ease off a little (less for the skilled ones)
      const bump = Math.max(t.BUMP[k], t.BUMP[Math.min(NS - 1, k + 1)], t.BUMP[Math.max(0, k - 1)]);
      if (bump > 0) { const cap = T.BUMP_VMAX + 12 * (1 - bump) - 6 * (1 - sk) * bump; vc[k] = Math.min(vc[k], cap); vct[k] = Math.min(vct[k], cap); }
    }
    return { lat, vc, vct };
  }
  for (let i = 0; i < n; i++) P[i].ai.lines = tracks.map((t) => buildLine(i, t));
  // the track rider i follows at progress s: its chosen branch inside that branch's span, else main
  function trackOf(i, s) {
    const id = P[i].ai.route;
    if (id != null) { const t = trackById.get(id); if (t && s >= t.s0 && s <= t.s1) return t; }
    return MAIN;
  }
  const lineAt = (i, s) => { const t = trackOf(i, s); return tLerp(t, P[i].ai.lines[t.index].lat, s); };
  // walk `d` real metres ahead of s along rider i's route, returning main-equivalent s
  function aheadS(i, s, d) {
    let s2 = s, left = d;
    while (left > 0) { const step = Math.min(left, 4); s2 += step * trackOf(i, s2).ratio; left -= step; }
    return s2;
  }

  // ------------------------------------------------------------ pickups along the course
  const pickups = [];
  const pickupRespawn = [];
  {
    const prng = mulberry32(hashSeed(seed, 7));
    const f = newFrame();
    let s = 90 + prng() * 30;
    while (s < finishS - 60) {
      let ps = s;
      for (let k = 0; k < 6; k++) { if (!jumps.some((j) => Math.abs(j.s - ps) < 15)) break; ps += 8; }
      world.frameAt(ps, f);
      const hw = f.halfWidth || 5, rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
      const span = Math.min(hw - 1.5, 4);
      const addAt = (lat, kind) => {
        const x = f.x + rx * lat, z = f.z + rz * lat;
        pickups.push({ pos: { x, y: world.heightAt(x, z), z }, kind, taken: false, s: ps, lat });
        pickupRespawn.push(0);
      };
      let r = prng(), kind = PICKUP_KINDS[0];
      for (let k = 0; k < PICKUP_KINDS.length; k++) { if (r < PICKUP_WEIGHTS[k]) { kind = PICKUP_KINDS[k]; break; } r -= PICKUP_WEIGHTS[k]; }
      const lat = Math.round((prng() * 2 - 1) * span * 100) / 100;
      addAt(lat, kind);
      if (prng() < 0.35) addAt(lat > 0 ? lat - Math.min(3.5, span) : lat + Math.min(3.5, span), PICKUP_KINDS[Math.floor(prng() * PICKUP_KINDS.length)]);
      s += 95 + prng() * 50;
    }
  }

  const race = {
    phase: holdStart ? 'waiting' : 'countdown', countdown: 3, time: 0, outbox: [],
    riders: R, projectiles: [], pickups, slicks: [], events: [],
    finishZ: finishS, finishS,
    stats: P.map((p) => p.stats),
    update, results, go, setRemoteState, netState, applyRemoteHit,
    _debug: { P, SURF, wallBase, lineAt, tracks, jumps, crests, hopCrests, splits, estTime, flight: (j, v, vy0) => { const q = flight(j, v, vy0); return { ...q, c: { ...cTmp } }; }, simPath: (i, c, b) => simPath(i, c, b) },
  };

  let clock = 0;
  let lastBeep = 4;
  let finishCount = 0;
  let ev = race.events;
  // events emitted between updates (setRemoteState, applyRemoteHit) are delivered with the next update
  let inUpdate = false, pendingEv = [];
  const emit = (e) => { (inUpdate ? ev : pendingEv).push(e); };

  // ------------------------------------------------------------ scoring helpers
  function addPts(i, amount, text) {
    if (race.phase === 'finished' || R[i].finished) return;
    R[i].points += amount;
    emit({ type: 'pts', id: R[i].id, amount, text });
  }
  function addBoost(i, amt) { R[i].boost = clamp(R[i].boost + amt, 0, 1); }
  // seeded stream for combat outcomes (knock-downs, slick spills): deterministic per seed
  const crng = mulberry32(hashSeed(seed, 11));
  crng(); crng(); // the first draws of nearby seeds are correlated
  function setLevel(i, lv) {
    const r = R[i];
    r.level = clamp(lv, 0, WEAPONS.length - 1);
    r.item = WEAPONS[r.level];
  }
  function upgrade(i) {
    const r = R[i];
    const was = r.level;
    setLevel(i, r.level + 1);
    if (r.level >= 4) r.ammo = THROWS;
    return r.level !== was;
  }
  function downgrade(i) {
    const r = R[i];
    if (r.level <= 0) return;
    setLevel(i, r.level - 1);
    if (r.level < 4) r.ammo = 0; else r.ammo = Math.min(r.ammo, THROWS);
    emit({ type: 'downgrade', id: r.id, level: r.level, item: r.item });
  }

  function crash(i, dir, kind) {
    const r = R[i], p = P[i];
    if (r.crashed > 0) return false;
    // what the wipeout animation needs: the state at the moment of impact
    const cev = { type: 'crash', id: r.id, kind: kind || 'other',
      pos: { x: r.pos.x, y: r.pos.y, z: r.pos.z }, vel: { x: r.vel.x, y: r.vel.y, z: r.vel.z }, yaw: r.yaw };
    const bail = kind === "bail";
    p.bail = bail; p.crashDur = bail ? T.BAIL_T : T.CRASH_T; p.crashKind = kind || 'other';
    r.crashed = p.crashDur;
    if (r.trick) p.stats.failedTricks++;
    r.air = false; r.airTime = 0; p.ball = false; r.trick = null; p.trickName = null; p.pending.length = 0;
    r.tuck = false; r.boosting = false; r.sprinting = false; r.slide = 0; r.drift = 0; r.hopPreload = 0; r.hopT = -1;
    r.stagger = 0; r.leanFB = 0;
    p.preload = 0; p.hopRel = 99; p.hopFlight = false;
    if (r.sliding) { r.sliding = false; emit({ type: 'slide', id: r.id, on: false }); }
    p.crashDir = dir || (r.lateral >= 0 ? 1 : -1);
    r.action = { type: 'crash', t: 0, dir: p.crashDir };
    p.wobble = 0; p.kvx = 0; p.kvz = 0;
    p.oob = kind === 'oob';
    if (p.oob) { r.vel.x = 0; r.vel.z = 0; }
    else { r.vel.x *= 0.6; r.vel.z *= 0.6; }
    r.vel.y = 0;
    r.pos.y = world.heightAt(r.pos.x, r.pos.z);
    p.stats.crashes++;
    p.stats.crashKinds[kind || 'other'] = (p.stats.crashKinds[kind || 'other'] || 0) + 1;
    emit(cev);
    if (!bail) downgrade(i); // bailing out never costs a weapon level
    return true;
  }

  function respawn(i) {
    const r = R[i], p = P[i];
    let s = clamp(r.z + (p.respawnAhead || 0) * branchRatio(p.curBranch), 0, endS);
    p.respawnAhead = 0;
    // back onto the trail the rider was on: its branch if it crashed on one
    const br = p.curBranch != null && branchById.has(p.curBranch) ? branchById.get(p.curBranch) : null;
    const onBr = br && s >= br.fromS - 1 && s <= br.toS + 1;
    const frame = (sq) => (onBr ? world.frameAt(clamp(sq, br.fromS, br.toS), p.f, br.id) : world.frameAt(sq, p.f));
    let f = frame(s);
    let hw = f.halfWidth || 5;
    let lat = clamp(p.c.lateral, -0.35 * hw, 0.35 * hw);
    p.bail = false;
    const blocked = (x, z) => {
      const cell = cellAt(x, z);
      if (cell) for (const c of cell) { if (Math.hypot(c.x - x, c.z - z) < c.r + 1.2) return true; }
      return false;
    };
    const at = (l) => [f.x + Math.cos(f.yaw) * l, f.z - Math.sin(f.yaw) * l];
    if (blocked(...at(lat))) lat = 0;
    // still blocked (a rock on the centreline): step forward along the trail
    for (let k = 0; k < 10 && blocked(...at(lat)); k++) {
      s += 2 * (onBr ? branchRatio(br.id) : 1); f = frame(s); hw = f.halfWidth || 5;
      lat = blocked(...at(0)) ? (k % 2 ? 1 : -1) * Math.min(2, hw * 0.4) : 0;
    }
    if (onBr) { p.ai.route = br.id; r.branch = br.id; }
    const [x, z] = at(lat);
    r.pos.x = x; r.pos.z = z; r.pos.y = world.heightAt(x, z);
    r.yaw = f.yaw; r.steer = 0; r.lean = 0;
    const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw);
    r.vel.x = fx * T.RESPAWN_SPEED; r.vel.z = fz * T.RESPAWN_SPEED; r.vel.y = 0;
    r.speed = T.RESPAWN_SPEED;
    r.crashed = 0; r.action = null;
    p.invuln = T.INVULN_T; p.ball = false; p.oob = false;
    p.prevX = x; p.prevZ = z;
    p.ai.dyn = p.ai.dynTarget = lat - lineAt(i, s);
  }

  // relative position of rider j in rider i's heading frame: {along, side, dy}
  const rel = { along: 0, side: 0, dy: 0 };
  function relTo(i, j) {
    const a = R[i], b = R[j];
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
    rel.along = dx * fx + dz * fz;
    rel.side = dx * -fz + dz * fx;
    rel.dy = (b.pos.y + b.y * 0) - a.pos.y;
    return rel;
  }

  // melee target: the nearest rival within MELEE_R in a generous forward arc (beside you, a bit
  // behind your hips, anything in front), or within MELEE_AIM straight ahead (light auto-aim)
  function findTarget(i) {
    let best = -1, bd = 1e9;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const o = R[j];
      if (o.crashed > 0 || P[j].invuln > 0 || o.finished) continue;
      relTo(i, j);
      if (Math.abs(rel.dy) > 1.5 || rel.along < T.MELEE_BACK) continue;
      const d = Math.hypot(rel.along, rel.side);
      const inArc = d <= T.MELEE_R;
      const aim = rel.along > 0 && d <= T.MELEE_AIM && Math.abs(rel.side) < rel.along + 1.5;
      if (!inArc && !aim) continue;
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }

  // v2.4 online: a hit whose victim is a REMOTE rider has no local effect on it. It is emitted
  // (remote: true) and queued in race.outbox for the victim's owner, who applies it with
  // applyRemoteHit. `from` is a point the victim is knocked away from (victim - attacker right * dir).
  let outSeq = 0;
  function sendHit(vi, ai, kind, dir) {
    const v = R[vi], a = R[ai], H = HITS[kind];
    const evKind = kind === 'bottleThrow' ? 'bottle' : kind === 'oilThrow' ? 'oil' : kind;
    const melee = H.lv != null;
    const weapon = melee ? a.item : (kind === 'slick' || evKind === 'oil' ? 'Oil Can' : 'Bottle');
    const vBefore = Math.hypot(v.vel.x, v.vel.z);
    const power = clamp(H.power * (0.8 + 0.2 * Math.min(1, vBefore / 30)), 0, 1);
    const rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
    const fx = v.pos.x - rx * dir, fz = v.pos.z - rz * dir;
    // the side the victim's body should go (+1 = its own right), for checks and effects
    const side = (rx * dir * Math.cos(v.yaw) - rz * dir * Math.sin(v.yaw)) >= 0 ? 1 : -1;
    const seq = ++outSeq;
    race.outbox.push({ seq, target: v.id, kind, weapon, power: Math.round(power * 1000) / 1000,
      from: [Math.round(fx * 100) / 100, Math.round(fz * 100) / 100], by: a.id });
    if (race.outbox.length > 16) race.outbox.shift();
    emit({ type: 'hit', id: a.id, target: v.id, by: a.id, kind: evKind, weapon, power, remote: true, seq, side,
      pos: { x: (a.pos.x + v.pos.x) * 0.5, y: v.pos.y + 1.1, z: (a.pos.z + v.pos.z) * 0.5 } });
    if (ai === vi || a.remote) return;
    P[ai].stats.hitsGiven++;
    if (melee) { const hx = -Math.sin(a.yaw), hz = -Math.cos(a.yaw); a.vel.x += hx * T.ATK_DV; a.vel.z += hz * T.ATK_DV; }
    const label = kind === 'slick' ? 'OIL SLICK' : kind === 'bottleThrow' ? 'BOTTLE' : kind === 'oilThrow' ? 'OIL CAN' : a.item.toUpperCase();
    addPts(ai, H.pts, label + '!'); // a takedown bonus is not known here (the victim's client rolls it)
    addBoost(ai, 0.12);
  }

  // ext (applyRemoteHit only): { from: [x, z], power, weapon, by }; ai may be -1 then
  function applyHit(vi, ai, kind, dir, ext) {
    if (R[vi].remote && !ext) { sendHit(vi, ai, kind, dir); return; }
    const v = R[vi], pv = P[vi], a = ai >= 0 ? R[ai] : v;
    const H = HITS[kind];
    const evKind = kind === 'bottleThrow' ? 'bottle' : kind === 'oilThrow' ? 'oil' : kind;
    const offBalance = pv.wobble > 0 || v.air || v.trick || v.sliding;
    const melee = H.lv != null;
    const q = melee ? H.lv / 5 : 0;
    const keep = melee ? 1 - (T.LOSS0 + (T.LOSS5 - T.LOSS0) * q) : H.mul;
    const knock = melee ? T.KNOCK0 + (T.KNOCK5 - T.KNOCK0) * q : H.knock;
    const stag = melee ? T.STAGGER0 + (T.STAGGER5 - T.STAGGER0) * q : H.wob;
    const vBefore = Math.hypot(v.vel.x, v.vel.z);
    v.vel.x *= keep; v.vel.z *= keep;
    // knocked sideways, away from the attacker (along the attacker's right * dir)
    let kx, kz;
    if (ext) { // knocked away from the sender's `from` point
      let dx = v.pos.x - ext.from[0], dz = v.pos.z - ext.from[1];
      const d = Math.hypot(dx, dz);
      if (d < 1e-6) { dx = Math.cos(v.yaw); dz = -Math.sin(v.yaw); } else { dx /= d; dz /= d; }
      kx = dx; kz = dz;
    } else { kx = Math.cos(a.yaw) * dir; kz = -Math.sin(a.yaw) * dir; }
    pv.kvx = kx * knock; pv.kvz = kz * knock;
    pv.wobble = pv.wobbleDur = stag;
    // +1 = the victim's body is knocked to the victim's own right
    v.staggerSide = (kx * Math.cos(v.yaw) - kz * Math.sin(v.yaw)) >= 0 ? 1 : -1;
    if (ext) dir = v.staggerSide; // crash direction follows the knock
    pv.stats.hitsTaken++;
    if (ai !== vi && ai >= 0 && !ext) P[ai].stats.hitsGiven++;
    const power = ext && ext.power != null ? clamp(+ext.power, 0, 1) : clamp(H.power * (0.8 + 0.2 * Math.min(1, vBefore / 30)), 0, 1);
    const fromX = ext ? ext.from[0] : a.pos.x, fromZ = ext ? ext.from[1] : a.pos.z;
    emit({ type: 'hit', id: ext ? ext.by : a.id, target: v.id, by: ext ? ext.by : a.id, kind: evKind,
      weapon: ext && ext.weapon ? ext.weapon : melee ? a.item : (kind === 'slick' ? 'Oil Can' : evKind === 'oil' ? 'Oil Can' : 'Bottle'), power,
      ...(ext ? { net: true, side: v.staggerSide } : {}),
      pos: { x: (fromX + v.pos.x) * 0.5, y: v.pos.y + 1.1, z: (fromZ + v.pos.z) * 0.5 } });
    let down = false;
    // Kick and above can knock a balanced rider down, likelier with the level and the speed
    // (and a slick at 40 m/s is worse than at 15); an off-balance rider (staggering, in the air,
    // mid-trick, sliding) goes down to Kick and above, and sometimes even to a punch
    let pDown;
    if (melee) {
      const spd = clamp(vBefore / 30, 0.5, 1.5);
      pDown = H.lv >= 2 ? (T.DOWN_BASE + T.DOWN_LV * (H.lv - 2)) * spd : 0;
      if (offBalance) pDown = H.lv >= 2 ? 1 : 0.15 + 0.2 * H.lv;
      if (H.lv >= 3) pDown = 1; // v2.8: the Stick (and anything above it) always wipes the rider out
    } else if (kind === 'slick') pDown = clamp(0.15 + 0.5 * (v.speed - 18) / 22 + 0.3 * Math.abs(v.steer), 0.1, 0.75);
    else pDown = offBalance ? 1 : H.down;
    if (pDown > 0 && (pDown >= 1 || crng() < pDown)) down = crash(vi, dir, kind === 'slick' ? 'slick' : 'hit');
    if (!down) {
      v.action = { type: 'hit', t: 0, dir };
      if (H.hard) downgrade(vi);
    }
    if (ai === vi || ext || ai < 0) return;
    if (melee) { // the attacker carries the momentum through
      const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw);
      a.vel.x += fx * T.ATK_DV; a.vel.z += fz * T.ATK_DV;
    }
    const label = kind === 'slick' ? 'OIL SLICK' : kind === 'bottleThrow' ? 'BOTTLE' : kind === 'oilThrow' ? 'OIL CAN' : a.item.toUpperCase();
    addPts(ai, H.pts + (down ? TAKEDOWN_PTS : 0), down ? 'TAKEDOWN!' : label + '!');
    addBoost(ai, down ? 0.2 : 0.12);
  }

  // ballistic landing prediction traced against the real ground (not flat-ground maths)
  function predictAirTime(r) {
    let x = r.pos.x, y = r.pos.y, z = r.pos.z, vy = r.vel.y;
    const vx = r.vel.x, vz = r.vel.z, h = 1 / 60;
    let t = 0;
    while (t < 4) {
      t += h; x += vx * h; z += vz * h; vy -= T.G_AIR * h; y += vy * h;
      if (y <= world.heightAt(x, z) + 0.15) break; // a grazing skim is not air worth a trick
    }
    return t;
  }
  // ground pitch (rad, + = nose up) along heading yaw at (x, z)
  function groundPitch(x, z, yaw) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    return Math.atan((world.heightAt(x + fx * 0.75, z + fz * 0.75) - world.heightAt(x - fx * 0.75, z - fz * 0.75)) / 1.5);
  }
  // where and how an airborne rider will touch down (refreshed every ~0.1 s in the air):
  // p.land = { x, z, t (s from now), slope (ground pitch there along the heading), vn }
  function predictLanding(i) {
    const r = R[i], L = P[i].land;
    let x = r.pos.x, y = r.pos.y, z = r.pos.z, vy = r.vel.y, t = 0;
    const vx = r.vel.x, vz = r.vel.z, h = 1 / 30;
    while (t < 4) {
      t += h; x += vx * h; z += vz * h; vy -= T.G_AIR * h; y += vy * h;
      if (y <= world.heightAt(x, z)) break;
    }
    L.x = x; L.z = z; L.t = t; L.age = 0;
    L.slope = groundPitch(x, z, r.yaw);
    world.normalAt(x, z, nTmp);
    L.vn = -(vx * nTmp.x + vy * nTmp.y + vz * nTmp.z);
    return L;
  }

  // ------------------------------------------------------------ AI
  // forward-simulate a held steering command (kinematic bicycle, dirt grip) for ~1.4 s and
  // score it: hitting a collider or leaving the course is terrible (later is less bad),
  // otherwise prefer progress and ending near the racing line.
  const cSim = newCourse(), fSim = newFrame();
  function simPath(i, cmd, brake) {
    const r = R[i], A = P[i].ai;
    let x = r.pos.x, z = r.pos.z, yaw = r.yaw, st = r.steer, v = Math.max(0, r.speed), off = 0;
    const h = 0.1;
    const pursue = cmd === 'P';
    let sNow = r.z;
    for (let t = h; t <= 1.4 + 1e-9; t += h) {
      let c0 = cmd;
      if (pursue) {
        // the racing-line follower itself (what we will really do if nothing overrides it)
        const Ld = clamp(4 + 0.42 * v, 5, 20), sT = aheadS(i, sNow, Ld);
        tFrame(trackOf(i, sT), sT, fSim);
        const l = lineAt(i, sT) + A.dyn;
        const tx = fSim.x + Math.cos(fSim.yaw) * l - x, tz = fSim.z - Math.sin(fSim.yaw) * l - z;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const side = tx * -fz + tz * fx, ahead = tx * fx + tz * fz;
        let kap = (2 * side) / Math.max(4, tx * tx + tz * tz);
        if (ahead < 0) kap = Math.sign(side || 1);
        c0 = clamp(Math.atan(kap * T.WB) / Math.max(1e-3, maxSteer(v)), -1, 1);
      }
      const back = Math.abs(c0) < Math.abs(st) || c0 * st < 0;
      st = approach(st, c0, (back ? T.STEER_CENTER : T.STEER_RAMP) * h);
      if (brake) v = Math.max(3, v - T.BRAKE * h);
      let yr = (-v * Math.tan(st * maxSteer(v))) / T.WB;
      if (v > 3) yr = clamp(yr, -24 / v, 24 / v);
      yaw += yr * h;
      const nx = x - Math.sin(yaw) * v * h, nz = z - Math.cos(yaw) * v * h;
      const cell = cellAt(nx, nz);
      if (cell) {
        const sx = nx - x, sz = nz - z, sl2 = sx * sx + sz * sz;
        for (const c of cell) {
          if (onTopOf(c, r)) continue; // riding on its roof
          const tt = sl2 > 1e-9 ? clamp(((c.x - x) * sx + (c.z - z) * sz) / sl2, 0, 1) : 0;
          if (Math.hypot(x + sx * tt - c.x, z + sz * tt - c.z) < c.r + T.BODY_R + 0.3) return -1000 + t * 300;
        }
      }
      x = nx; z = nz;
      const c = world.courseAt(x, z, cSim);
      sNow = c.s;
      if (c.outOfBounds) return -900 + t * 300;
      const ex = Math.abs(c.lateral) - (c.halfWidth - 0.5);
      if (ex > 0) off += ex * h * 2;
    }
    return cSim.s * 0.3 - Math.abs(cSim.lateral - (lineAt(i, cSim.s) + A.dyn)) - off;
  }

  // ---- route choice. At each split a CPU weighs main / shortcut / trick / alt by skill,
  // aggression, race position and its own dice: trailing and aggressive riders gamble on
  // shortcuts (less so when unskilled and the shortcut is risky), skilled riders like the trick
  // lines, everybody sometimes takes the alt.
  function setRoute(i, id) {
    const A = P[i].ai;
    if (A.route === id) return;
    A.route = id; A.dyn = A.dynTarget = 0;
  }
  function chooseRoute(i, sp) {
    const r = R[i], p = P[i], A = p.ai, sk = A.skill;
    const trail = n > 1 ? (r.place - 1) / (n - 1) : 0;
    const opts = [{ id: null, w: 1.0 }];
    for (const b of sp.branches) {
      const risk = b.risk == null ? 0.5 : b.risk;
      let w;
      if (b.kind === 'shortcut') w = 0.35 + 1.5 * trail + 0.8 * A.aggro + 0.4 * sk - 1.1 * risk * (1 - sk);
      else if (b.kind === 'trick') w = 0.15 + 2.0 * Math.max(0, sk - 0.6) * A.trickRate + 0.3 * (1 - trail);
      else w = 0.8;
      // the time it is expected to win or lose (estTime); skilled riders care more, trick riders
      // accept a slower line for the points
      const t = trackById.get(b.id), dT = t && Number.isFinite(t.estDT) ? t.estDT : 0;
      const sense = (0.12 + 0.25 * sk) * (b.kind === 'trick' ? 0.35 : 1);
      w *= clamp(Math.exp(-dT * sense), 0.1, 3);
      opts.push({ id: b.id, w: Math.max(0.05, w) });
    }
    let tot = 0; for (const o of opts) tot += o.w;
    let x = p.rng() * tot, pick = opts[0].id;
    for (const o of opts) { if (x < o.w) { pick = o.id; break; } x -= o.w; }
    const key = pick == null ? 'main@' + Math.round(sp.s) : pick;
    p.stats.choices = p.stats.choices || {};
    p.stats.choices[key] = (p.stats.choices[key] || 0) + 1;
    setRoute(i, pick);
  }
  const fRoute = newFrame();
  function routeThink(i) {
    const r = R[i], p = P[i], A = p.ai, s = r.z;
    if (r.branch != null && r.branch !== A.route && trackById.has(r.branch)) {
      // we are on it. But at a fork the corridors overlap and the inside of the main line can
      // already count as the branch: only give in when we are really off the route we chose.
      const cur = A.route == null ? tracks[0] : trackById.get(A.route);
      let onCur = false;
      if (cur && s >= cur.s0 && s <= cur.s1) {
        tFrame(cur, s, fRoute);
        onCur = Math.hypot(r.pos.x - fRoute.x, r.pos.z - fRoute.z) < (fRoute.halfWidth || 5) + 0.5;
      }
      if (!onCur) setRoute(i, r.branch);
    }
    if (A.route != null) {
      const t = trackById.get(A.route);
      if (!t || s > t.s1 + 2) setRoute(i, null);
      else if (r.branch == null && s > t.s0 + 25 * t.ratio && r.crashed <= 0) { // missed the entry?
        tFrame(t, s, fRoute);
        if (Math.hypot(r.pos.x - fRoute.x, r.pos.z - fRoute.z) > (fRoute.halfWidth || 5) + 8) setRoute(i, null);
      }
    }
    while (A.nextSplit < splits.length && splits[A.nextSplit].s < s - 2) A.nextSplit++;
    const sp = splits[A.nextSplit];
    // decide early enough to brake for what the branch holds (about 3.5 s ahead at speed)
    if (sp && A.route == null && sp.s - s < Math.max(60, 3.5 * Math.max(0, r.speed)) && A.decided !== A.nextSplit) {
      A.decided = A.nextSplit;
      chooseRoute(i, sp);
    }
  }

  const fa = newFrame();
  function aiThink(i, dt) {
    const r = R[i], p = P[i], A = p.ai, inp = p.input;
    for (const k of KEYS) inp[k] = false;
    inp.steer = 0; A.evading = false;
    if (r.crashed > 0) return inp;
    const rng = p.rng, v = Math.max(0, r.speed), sk = A.skill;
    const s = r.z;
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw), rx = -fz, rz = fx;
    const done = r.finished || race.phase === 'finished';
    if (!done) routeThink(i); else if (A.route != null) setRoute(i, null);

    // ---- dynamic line offset: pickups, traffic, kickers, colliders
    A.dynHold -= dt;
    let want = 0, wantSet = false;
    if (!done) {
      const myLat = (s2) => lineAt(i, s2) + A.dyn;
      // ramps on our route: line up with the lip
      const ratioHere = trackOf(i, s).ratio;
      for (const j of jumps) {
        const d = (j.s - s) / ratioHere;
        if (d > 3 && d < 45 && j.branch === trackOf(i, j.s).id) {
          const c = world.courseAt(j.x, j.z, p.cAI);
          want = c.lateral - lineAt(i, j.s); wantSet = true; break;
        }
      }
      // pickups: steer at crates (combat until the top level is full, boost unless full, points)
      if (!wantSet) {
        for (let k = 0; k < pickups.length; k++) {
          const pk = pickups[k];
          if (pk.taken) continue;
          const d = pk.s - s;
          if (d < 8 || d > 40) continue;
          if (pk.kind === 'Combat' && r.level >= WEAPONS.length - 1 && r.ammo >= THROWS) continue;
          if (pk.kind === 'Boost' && r.boost > 0.85) continue;
          if (trackOf(i, pk.s) !== MAIN) continue;
          if (Math.abs(pk.lat - myLat(pk.s)) < 3.5) { want = pk.lat - lineAt(i, pk.s); wantSet = true; break; }
        }
      }
      // traffic: pass slower riders ahead, aggressive riders with a weapon pull alongside
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = R[j];
        if (o.crashed > 0) continue;
        relTo(i, j);
        if (rel.along > 2 && rel.along < 16 && Math.abs(rel.side) < 1.6 && o.speed < v + 0.5) {
          const base = wantSet ? want : A.dyn;
          if (r.level >= 1 && !(r.level >= 4 && r.ammo > 0) && A.aggro > 0.5) want = base + (rel.side > 0 ? rel.side - 1.2 : rel.side + 1.2);
          else want = base + (rel.side > 0 ? rel.side - 2.2 : rel.side + 2.2);
          wantSet = true; break;
        }
      }
      // colliders on the planned line ahead
      for (let d = 6; d <= 50; d += 4) {
        const s2 = aheadS(i, s, d);
        tFrame(trackOf(i, s2), s2, fa);
        const l = lineAt(i, s2) + (wantSet ? want : A.dyn);
        const crx = Math.cos(fa.yaw), crz = -Math.sin(fa.yaw);
        const qx = fa.x + crx * l, qz = fa.z + crz * l;
        const cell = cellAt(qx, qz);
        let hit = null;
        // oil slicks are obstacles too (skilled riders see them earlier)
        if (d <= 18 + 16 * sk) for (const sl of race.slicks) { if (sl.owner !== r.id && Math.hypot(sl.pos.x - qx, sl.pos.z - qz) < sl.r + 0.6) { hit = { x: sl.pos.x, z: sl.pos.z, r: sl.r }; break; } }
        if (!cell && !hit) continue;
        if (!hit) for (const c of cell) { if (!onTopOf(c, r) && Math.hypot(c.x - qx, c.z - qz) < c.r + 1.4) { hit = c; break; } }
        if (hit) {
          const off = (qx - hit.x) * crx + (qz - hit.z) * crz; // collider-relative lateral
          const side = off !== 0 ? Math.sign(off) : (l > 0 ? -1 : 1);
          want = (wantSet ? want : A.dyn) + side * (hit.r + 2.0) - off;
          wantSet = true; A.dynHold = 0.8; break;
        }
      }
    }
    if (wantSet) A.dynTarget = want;
    else if (A.dynHold <= 0) A.dynTarget = 0;
    A.dyn = approach(A.dyn, A.dynTarget, (2.5 + 1.5 * sk) * dt);

    // ---- steering: pure pursuit on the racing line
    if (r.air) {
      // in the air: line the bike up with the direction of travel for the landing
      const vyaw = Math.atan2(-r.vel.x, -r.vel.z);
      inp.steer = clamp(-wrap(vyaw - r.yaw) * 4, -1, 1);
    } else {
      let Ld = clamp(4 + 0.42 * v, 5, 20);
      // a crest ahead that will throw us into the air: aim at the landing zone, not at the
      // line just ahead, so the bike leaves the ground pointing where it has to come down
      A.peekT = (A.peekT || 0) - dt;
      if (A.peekT <= 0) {
        A.peekT = 0.1; A.flightD = 0;
        if (v > 10) {
          for (const tt of [0.3, 0.6]) {
            const yB = r.pos.y + r.vel.y * tt - 0.5 * T.G_AIR * tt * tt;
            if (yB > world.heightAt(r.pos.x + r.vel.x * tt, r.pos.z + r.vel.z * tt) + 0.25) { A.flightD = v * (tt + 0.5); break; }
          }
        }
      }
      if (A.flightD > Ld) Ld = Math.min(A.flightD + 4, 45);
      const sT = aheadS(i, s, Ld);
      tFrame(trackOf(i, sT), sT, fa);
      const room = Math.max(0, fa.halfWidth - 1.2);
      const l = done ? 0 : clamp(lineAt(i, sT) + A.dyn, -room, room);
      const tx = fa.x + Math.cos(fa.yaw) * l, tz = fa.z - Math.sin(fa.yaw) * l;
      const dx = tx - r.pos.x, dz = tz - r.pos.z;
      const side = dx * rx + dz * rz, ahead = dx * fx + dz * fz;
      const L2 = Math.max(4, dx * dx + dz * dz);
      let kappa = (2 * side) / L2;
      if (ahead < 0) kappa = Math.sign(side || 1) * 1; // target behind: turn hard toward it
      const delta = Math.atan(kappa * T.WB);
      const lim = maxSteer(v) * (r.tuck ? T.TUCK_STEER : 1);
      inp.steer = clamp(delta / Math.max(1e-3, lim), -1, 1);
      // last-moment threat avoidance: a collider on our actual path (after a knock, a wide
      // landing, a drift) beats the racing line
      if (v > 5) {
        const horizon = v * (0.9 + 0.5 * sk);
        let tc = null, ta = 1e9, tside = 0;
        // project along the arc we are actually turning on (a straight ray off a fast bend
        // always "hits" the trees on the outside)
        const yr0 = clamp(r.yawRate, -2, 2);
        for (let d = 0; d <= horizon + CELL; d += CELL * 0.5) {
          const a = r.yaw + yr0 * (d / Math.max(5, v)) * 0.5; // mean heading over the arc so far
          const px = r.pos.x - Math.sin(a) * d, pz = r.pos.z - Math.cos(a) * d;
          const hx = -Math.sin(r.yaw + yr0 * d / Math.max(5, v)), hz = -Math.cos(r.yaw + yr0 * d / Math.max(5, v));
          const cell = cellAt(px, pz);
          if (!cell) continue;
          for (const c of cell) {
            if (onTopOf(c, r)) continue;
            const cx = c.x - px, cz = c.z - pz;
            const al = d + cx * hx + cz * hz, sd = cx * -hz + cz * hx;
            if (Math.abs(cx * hx + cz * hz) < CELL * 0.5 && al > 0.5 && al < horizon && Math.abs(sd) < c.r + 0.9 && al < ta) { ta = al; tc = c; tside = sd; }
          }
        }
        const cNow = world.courseAt(r.pos.x, r.pos.z, p.cAI);
        const offTrail = Math.abs(cNow.lateral) > cNow.halfWidth + 1;
        // only override the racing line when following it really ends in a tree or off the course
        if ((tc || offTrail) && simPath(i, T.EVADE_P ? 'P' : inp.steer, false) < -100) {
          // try a few steering commands, simulate ~1.4 s ahead, keep the best
          const cands = [inp.steer, -1, -0.6, -0.3, 0, 0.3, 0.6, 1];
          let best = inp.steer, bestScore = -1e9, bestBrake = false;
          for (let ci = 0; ci < cands.length; ci++) {
            for (const brk of [false, true]) {
              const sc = simPath(i, cands[ci], brk);
              const score = sc - (brk ? 3 : 0) - (ci === 0 ? 0 : 0.5);
              if (score > bestScore) { bestScore = score; best = cands[ci]; bestBrake = brk; }
            }
          }
          inp.steer = best;
          if (bestBrake) inp.down = true;
          A.dynHold = 0.5; A.evading = true;
        }
      }
    }

    if (done) {
      if (r.z > finishS + 12) inp.down = true;
      return inp;
    }

    // ---- speed control: corner speeds ahead within braking distance
    const B = T.AI_BRAKE;
    let vt = 60, vtt = 60;
    {
      let s2 = s;
      for (let d = 0; d <= 200; d += 4) {
        const t2 = trackOf(i, s2), L = A.lines[t2.index];
        const vcs = tLerp(t2, L.vc, s2);
        const lim = Math.sqrt(vcs * vcs + 2 * B * d);
        if (lim < vt) vt = lim;
        if (d <= 48) { const vct = tLerp(t2, L.vct, s2); const l2 = Math.sqrt(vct * vct + 2 * B * d); if (l2 < vtt) vtt = l2; }
        // the trail narrows ahead (a bridge, a gate) and we are wide: slow enough to get back in.
        // Lateral reach at full lock over d metres is about 0.45 d^2 / v.
        if (T.NARROW_AI && d >= 8 && d <= 80) {
          const m = Math.abs(r.lateral) - (tLerp(t2, t2.CHW, s2) - 1.6);
          if (m > 0) { const lw = Math.max(12, 0.45 * d * d / m); if (lw < vt) vt = lw; }
        }
        s2 += 4 * t2.ratio;
      }
    }
    A.tuckT -= dt;
    if (A.tuckT <= 0) { A.tuckT = 1 + rng() * 2; A.tuckOk = rng() < A.tuckPref; }
    // ramps on our route: brake down to the ramp's speed window (doubles, gaps, step-ups must
    // clear the landing without overshooting), never brake on the ramp face itself
    let jumpAhead = false, needV = 0, nearD = 1e9;
    const vtCorner = vt;
    if (A.runLock && (A.runLock.j.s - s) < -2) A.runLock = null;
    {
      const ratioHere = trackOf(i, s).ratio;
      for (const j of jumps) {
        const d = (j.s - s) / ratioHere;
        if (d < -1 || d > 140 || j.branch !== trackOf(i, j.s).id) continue;
        if (d < 5) jumpAhead = true;
        let lo = j.vmin, hi = j.vmax;
        if (T.AI_RUNS && j.runs && j.runs.length > 1) {
          // which speed run can we make? (optimistic: gravity plus pedalling over the run-up,
          // capped by the corners on the way). Locked in once we are close.
          let run = A.runLock && A.runLock.j === j ? A.runLock.run : null;
          if (!run) {
            const reach = Math.min(vtCorner, Math.sqrt(v * v + 2 * 3.5 * Math.max(0, d - 3)));
            let best = -1e9;
            for (const q of j.runs) if (q.lo <= reach - 1 && q.score > best) { best = q.score; run = q; }
            if (!run) run = j.runs[0];
            if (d < 25) A.runLock = { j, run };
          }
          lo = run.lo; hi = run.hi;
        }
        if (hi < 99) { const lim = Math.sqrt(hi * hi + 2 * B * Math.max(0, d - 4)); if (lim < vt) vt = lim; }
        if (d > 0 && d < 60 && d < nearD) { nearD = d; needV = lo; } // only the next ramp sets a minimum
      }
      for (const c of crests) {
        const d = (c.s - s) / ratioHere;
        if (d < 0 || d > 140 || c.branch !== trackOf(i, c.s).id) continue;
        const lim = Math.sqrt(c.vmax * c.vmax + 2 * B * Math.max(0, d - 2)); if (lim < vt) vt = lim;
      }
    }
    if (v > vt + 0.8 && (!jumpAhead || v > vt + 2.5)) inp.down = true;
    else if (needV > 0 && v < needV + 0.5 && v < vt - 1) {
      // too slow to clear what is coming: get on the gas
      if (v < 13) inp.up = true; else inp.tuck = true;
      if (r.boost > 0.05) inp.boost = true;
    }
    else if (v > 14 && A.tuckOk && vtt > v + 1.5 && !r.air && !A.evading && Math.abs(inp.steer || 0) < 0.45) inp.tuck = true; // no tuck at big lock
    else if (v < vt - 0.5 && v < T.PEDAL_ZERO) inp.up = true;

    // boost on straights
    // full lock and still well off the line: scrub speed (braking also tightens the turn)
    if (!r.air && !jumpAhead && v > 15 && Math.abs(inp.steer) > 0.95 && Math.abs(r.lateral - lineAt(i, s) - A.dyn) > 2.5) { inp.down = true; inp.tuck = false; }
    if (r.boost > 0.35 && vt > v + 6 && !r.air && v > 12 && !A.evading && Math.abs(inp.steer) < 0.4) A.boostHold = true;
    if (r.boost < 0.03 || vt < v + 1 || A.evading || Math.abs(inp.steer) > 0.7) A.boostHold = false; // never boost at full lock
    if (A.boostHold) { inp.boost = true; inp.down = false; }

    // ---- v2.3 riding controls: sprint out of corners, powerslide hairpins, hop crests, and in
    // the air keep the bike's pitch matched to the landing (weight back for a hard one)
    if (!r.air && !p.ball) {
      const tH = trackOf(i, s), LH = A.lines[tH.index];
      const vcNow = Math.min(tLerp(tH, LH.vc, s), tLerp(tH, LH.vc, aheadS(i, s, 6)));
      // sprint: slow, bars nearly straight, room to accelerate, stamina left
      if (T.AI_SPRINT && v < 16 && vt > v + 3 && Math.abs(inp.steer) < 0.5 && !inp.down && !A.evading &&
          (r.sprinting ? r.stamina > 0.02 : r.stamina > 0.4)) { inp.sprint = true; inp.up = false; inp.tuck = false; }
      // powerslide: a tight hairpin at full lock, still a bit fast for it
      A.slideT = (A.slideT || 0) - dt;
      if (A.slideT <= 0) { A.slideT = 1.5 + rng(); A.slideOk = rng() < 0.35 + 0.5 * sk; }
      const kNow = Math.abs(tLerp(tH, tH.KAP, s));
      if (T.AI_SLIDE && A.slideOk && v > 10 && vcNow < 18 && kNow > 0.025 && Math.abs(inp.steer) > 0.85 && v > vcNow + 0.5 && !A.evading && !jumpAhead) {
        inp.slide = true; inp.down = v > vcNow + 6; inp.tuck = false; inp.sprint = false;
      }
      // bunny hop at a crest (more air, more tricks) when the crest is not already at our limit
      if (T.AI_HOP && !A.hopC && v > 12) {
        const ratioHere = tH.ratio;
        for (const c of hopCrests) {
          if (c.branch !== trackOf(i, c.s).id) continue;
          const d = (c.s - s) / ratioHere;
          if (d < v * 0.15 || d > v * 0.45) continue;
          if (A.lastHopC !== c) {
            A.lastHopC = c;
            const fi = clamp((v - 15) / 3, 0, c.ok.length - 1);
            let safe = c.ok[Math.floor(fi)] && c.ok[Math.ceil(fi)] && v < c.vmax - 5 && Math.abs(r.steer) < 0.35;
            if (safe && rng() < 0.12 + 0.3 * sk * A.trickRate) {
              // fly it from where we will really take off (our line, not the centreline)
              const lat = r.lateral, j = c.cj;
              const hj = { x: j.x - j.fz * lat, z: j.z + j.fx * lat, fx: j.fx, fz: j.fz, slope: j.slope, kind: 'crest' };
              const q = flight(hj, v, v * j.slope + T.HOP_V1 * 0.9);
              safe = !q.off && !q.cased && q.vn < 11 && q.t < 1.3;
              if (safe) A.hopC = c;
            }
          }
          break;
        }
      }
      if (A.hopC) {
        const d = (A.hopC.s - s) / tH.ratio;
        if (d <= v * 0.04 || d > v * 0.7) A.hopC = null;  // release right at the crest
        else if (d < v * 0.32) inp.hop = true;            // ~0.28 s of preload
      }
    } else {
      A.hopC = null;
      inp.tuck = false; inp.up = false; inp.sprint = false;
      if (r.air) {
        const L = p.land.age > 0.1 ? predictLanding(i) : p.land;
        const err = r.pitch - L.slope;               // + = nose too high for the landing
        const slop = 0.05 + 0.12 * (1 - sk);
        if (err > slop) inp.leanFwd = true;
        else if (err < -slop) inp.leanBack = true;
        // a hard landing coming: weight back in the last moment
        if (L.t - L.age < 0.15 && L.vn > T.LAND_SOFT_VN && err > -0.1 && rng() < 0.5 + 0.5 * sk) { inp.leanFwd = false; inp.leanBack = true; }
      }
    }

    // ---- tricks
    if (r.air) {
      if (!A.trickDecided && !r.trick) {
        A.trickDecided = true;
        const tLand = predictAirTime(r);
        const onTrickLine = r.branch != null && trackById.has(r.branch) && trackById.get(r.branch).kind === 'trick';
        // drops: the landing is a long way down and steep, only trick when there is plenty of air
        const safety = 0.12 + (1 - sk) * 0.2 + (p.launchKind === 'drop' ? 0.3 : 0) + (p.launchKind === 'natural' || p.launchKind === 'hop' ? 0.1 : 0);
        if (rng() < Math.min(1, A.trickRate + (onTrickLine ? 0.3 : 0))) {
          const greedy = rng() < 0.04 + 0.1 * (1 - sk);
          const budget = tLand - safety + (greedy && p.launchKind !== 'drop' ? 0.25 : 0);
          let pick = null;
          for (const nm of ['360', 'Backflip', 'Tail Whip', 'Bar Spin', 'Superman', 'Can-Can', 'No-Hander']) {
            if (TRICKS[nm].dur <= budget) { pick = nm; break; }
          }
          A.plan = pick;
          A.chain = pick ? budget - TRICKS[pick].dur > 0.45 + 0.1 * (1 - sk) && rng() < (onTrickLine ? 0.85 : 0.6) : false;
        } else A.plan = null;
      }
      if (A.plan && !r.trick) {
        const nm = A.plan;
        if (nm === '360') { inp.trick1 = inp.trick2 = inp.trick3 = true; }
        else if (nm === 'Bar Spin') { inp.trick1 = true; inp.trick3 = true; }
        else if (nm === 'Backflip') { inp.trick2 = true; inp.trick3 = true; }
        else if (nm === 'Tail Whip') { inp.trick1 = true; inp.trick2 = true; }
        else inp['trick' + (TRICK_BY_KEY.indexOf(nm) + 1)] = true;
        if (p.prev.trick1 || p.prev.trick2 || p.prev.trick3) { inp.trick1 = inp.trick2 = inp.trick3 = false; }
        else if (A.chain) {
          // re-check the remaining air before chaining
          A.chain = false;
          const left = predictAirTime(r) - TRICKS[nm].dur;
          A.plan = left > TRICKS['No-Hander'].dur + 0.12 + (1 - sk) * 0.2 ? 'No-Hander' : null;
        } else A.plan = null;
      }
    } else { A.trickDecided = false; A.plan = null; }

    // ---- combat
    if (race.phase === 'racing' && !r.air) {
      let alongside = -1;
      for (let j = 0; j < n; j++) {
        if (j === i || R[j].crashed > 0 || R[j].finished || P[j].invuln > 0) continue;
        relTo(i, j);
        if (rel.along > T.MELEE_BACK && Math.hypot(rel.along, rel.side) < T.MELEE_R * 0.9 && Math.abs(rel.dy) < 1.5) { alongside = j; break; }
      }
      if (alongside >= 0 && p.atkCd <= 0 && clock >= A.nextAtk) {
        A.attackDelay += dt;
        if (A.attackDelay > 0.15 + (1 - A.aggro) * 0.5 && rng() < A.aggro * dt * 8 * (R[alongside].human ? 1.6 : 0.5)) {
          inp.attack = true; A.attackDelay = 0; A.nextAtk = clock + 4 + (1 - A.aggro) * 4;
        }
      } else A.attackDelay = 0;
      if (r.level >= 4 && r.ammo > 0 && p.throwCd <= 0) {
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const o = R[j];
          if (o.crashed > 0 || o.finished) continue;
          relTo(i, j);
          if (rel.along > 4 && rel.along < (r.level >= 5 ? 22 : 16) && Math.abs(rel.side) < 1.3 + (r.level >= 5 ? 1.5 : 0)) {
            A.throwDelay += dt;
            if (A.throwDelay > 0.3 && rng() < A.aggro * dt * 6) { inp.throw = true; A.throwDelay = 0; }
            break;
          }
        }
      }
    }
    return inp;
  }

  // ------------------------------------------------------------ rider physics
  function stepCrashed(i, dt) {
    const r = R[i], p = P[i], vel = r.vel, pos = r.pos;
    r.crashed -= dt;
    const hv = Math.hypot(vel.x, vel.z);
    if (hv > 0) { const k = Math.max(0, hv - 12 * dt) / hv; vel.x *= k; vel.z *= k; }
    if (!p.oob) { pos.x += vel.x * dt; pos.z += vel.z * dt; }
    pos.y = world.heightAt(pos.x, pos.z);
    r.speed = Math.hypot(vel.x, vel.z);
    r.y = 0; r.lean = p.crashDir * 1.2; r.steer = 0;
    r.action.t = clamp(1 - r.crashed / p.crashDur, 0, 1);
    if (r.crashed <= 0) respawn(i);
  }

  function stepRider(i, inp, dt, rb, frozen) {
    const r = R[i], p = P[i], prev = p.prev, pos = r.pos, vel = r.vel, st = p.stats;
    const live = race.phase === 'racing' && !r.finished;

    p.atkCd = Math.max(0, p.atkCd - dt);
    p.throwCd = Math.max(0, p.throwCd - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    if (p.wobble > 0) p.wobble = Math.max(0, p.wobble - dt);
    r.stagger = p.wobble > 0 ? clamp(p.wobble / Math.max(0.1, p.wobbleDur), 0, 1) : 0;
    p.hopCd = Math.max(0, p.hopCd - dt);
    p.hopRel += dt; p.launchT += dt;
    if (r.action && r.action.type !== 'crash') {
      r.action.t += dt / p.actionDur;
      if (r.action.t >= 1) r.action = null;
    }
    if (r.crashed > 0) {
      stepCrashed(i, dt);
      for (const k of KEYS) prev[k] = inp[k];
      return;
    }

    // ---- controls
    const leanF = !!(inp.leanFwd || inp.leanF || inp.tuck);
    const leanB = !!(inp.leanBack || inp.leanB) && !leanF;
    r.leanFB = approach(r.leanFB, leanF ? 1 : leanB ? -1 : 0, T.LEAN_RATE * dt);
    // a staggering rider has only part of the steering
    let target = typeof inp.steer === 'number' ? clamp(inp.steer, -1, 1) : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    target *= 1 - T.STAGGER_STEER * r.stagger;
    const back = Math.abs(target) < Math.abs(r.steer) || target * r.steer < 0;
    r.steer = approach(r.steer, target, (back ? T.STEER_CENTER : T.STEER_RAMP) * dt);
    const braking = !!inp.down;
    r.braking = braking;
    const tuck = leanF && !braking;
    const boosting = T.BOOST_ON && !!inp.boost && r.boost > 0 && !frozen;
    if (boosting) r.boost = Math.max(0, r.boost - T.BOOST_DRAIN * dt);
    if (boosting && !p.wasBoosting) { emit({ type: 'boost', id: r.id }); st.boosts++; }
    if (p.kickT > 0) p.kickT -= dt;
    p.wasBoosting = boosting; r.boosting = boosting || p.kickT > 0; // speed lines after a trick kick

    const nrm = world.normalAt(pos.x, pos.z, p.n);
    const surf = world.surfaceAt(pos.x, pos.z);
    r.surface = surf;
    const S = surfOf(surf);
    const grounded = !r.air && r.y < 0.3;
    const onGround = !p.ball;
    r.tuck = tuck && grounded;

    if (frozen) { // countdown: hold on the grid
      vel.x = vel.y = vel.z = 0; r.speed = 0;
      r.lean *= 0.9;
      for (const k of KEYS) prev[k] = inp[k];
      return;
    }

    // ---- bail out: jump off the bike on purpose (a controlled crash: short recovery, no downgrade)
    if (inp.bail && !prev.bail && live) {
      crash(i, r.steer > 0 ? 1 : r.steer < 0 ? -1 : (r.lateral >= 0 ? 1 : -1), 'bail');
      for (const k of KEYS) prev[k] = inp[k];
      return;
    }

    let fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    let u = vel.x * fx + vel.z * fz;

    // ---- sprint (stamina) and powerslide
    if (r.stamina <= 0) p.sprintLock = true;
    if (!inp.sprint || r.stamina > 0.3) p.sprintLock = false;
    const sprinting = !!inp.sprint && !p.sprintLock && r.stamina > 0 && grounded && !braking && !tuck;
    if (sprinting) r.stamina = Math.max(0, r.stamina - T.STAMINA_DRAIN * dt);
    else r.stamina = Math.min(1, r.stamina + T.STAMINA_FILL * dt);
    r.sprinting = sprinting;
    if (sprinting && live) st.sprintT += dt;
    const sliding = !!inp.slide && grounded && u > T.SLIDE_MIN_V;
    if (sliding !== r.sliding) {
      r.sliding = sliding;
      emit({ type: 'slide', id: r.id, on: sliding });
      if (sliding) st.slides++;
    }
    if (sliding && live) st.slideT += dt;

    // ---- heading (bicycle model on the ground, limited control in the air)
    if (grounded) {
      let d = r.steer * maxSteer(u) * (tuck ? T.TUCK_STEER : 1) * (braking && u > 1 ? T.BRAKE_STEER : 1);
      if (p.wobble > 0) d += Math.sin(clock * 17 + i * 2.1) * 0.35 * maxSteer(u) * r.stagger;
      let yr = (-Math.max(0, u) * Math.tan(d)) / T.WB;
      // the front tyre washes out: the heading cannot rotate faster than grip (plus the bank
      // of a berm) can turn the velocity, so loose surfaces understeer and drift a little
      // instead of spinning the bike round its own velocity. A powerslide kicks the rear out on
      // purpose: the heading may run up to SLIDE_DRIFT ahead of the velocity.
      if (u > 3) {
        const ny = Math.max(0.2, nrm.y), G = T.G * T.GK;
        const gRr = G * ny * (nrm.x * Math.cos(r.yaw) - nrm.z * Math.sin(r.yaw)); // + = gravity pulls right
        const turnDir = yr < 0 ? 1 : -1;                                        // + = turning right
        const latMax = S.grip * ny + Math.max(0, gRr * turnDir);
        // slip angle toward the outside of the turn (velocity lagging the heading)
        const wNow = vel.x * Math.cos(r.yaw) - vel.z * Math.sin(r.yaw);
        const slipOut = (-wNow * turnDir) / u;
        if (!sliding) {
          const yrMax = Math.max(0, latMax / u + (T.SLIP_MAX - slipOut) * T.SLIP_K);
          if (Math.abs(yr) > yrMax) yr = Math.sign(yr) * yrMax;
        } else {
          // powerslide: up to SLIDE_YAW x the normal (grip-limited) rate, until the drift angle
          // reaches SLIDE_DRIFT; then the heading only turns as fast as the velocity can
          // (the normal rate at the bike's real speed: in a drift the forward component u is lower)
          const hvS = Math.hypot(vel.x, vel.z);
          const yrB = (hvS * Math.tan(Math.abs(r.steer) * maxSteer(hvS) * (tuck ? T.TUCK_STEER : 1))) / T.WB;
          const yrN = Math.min(yrB, Math.max(0, latMax / hvS + T.SLIP_MAX * T.SLIP_K));
          const yrMax = Math.max(0, latMax / u + (T.SLIDE_DRIFT - slipOut) * 8);
          yr = Math.sign(yr) * Math.min(yrN * (1 + (T.SLIDE_YAW - 1) * Math.abs(r.steer)), yrMax);
        }
      }
      r.yawRate = yr;
    } else {
      let rate = -r.steer * T.AIR_YAW;
      if (Math.hypot(vel.x, vel.z) > 2) rate += wrap(Math.atan2(-vel.x, -vel.z) - r.yaw) * T.AIR_ALIGN;
      r.yawRate = rate;
    }
    r.yaw = wrap(r.yaw + r.yawRate * dt);
    fx = -Math.sin(r.yaw); fz = -Math.cos(r.yaw);
    const rx = -fz, rz = fx;

    // ---- forces in the heading frame
    let draft = false;
    if (grounded && !r.finished) {
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = R[j];
        if (o.air || o.crashed > 0) continue;
        relTo(i, j);
        if (rel.along > 1.5 && rel.along < 10 && Math.abs(rel.side) < 1.0) { draft = true; break; }
      }
    }
    r.draft = draft;
    const dragMul = (tuck ? T.TUCK_DRAG : 1) * (leanB && grounded ? T.LEANB_DRAG : 1) * (draft ? T.DRAFT_DRAG : 1) * (1 - rb * 1.2);
    u = vel.x * fx + vel.z * fz;
    let w = vel.x * rx + vel.z * rz;
    let pedaling = false;
    if (grounded) {
      const ny = Math.max(0.2, nrm.y), G = T.G * T.GK;
      const ghx = G * ny * nrm.x, ghz = G * ny * nrm.z; // gravity along the ground, horizontal part
      const gF = ghx * fx + ghz * fz, gR = ghx * rx + ghz * rz;
      let aDrive = gF + (boosting ? T.BOOST_ACC : 0) + (draft ? T.DRAFT_ACC : 0);
      if (sprinting) {
        const sf = u <= T.SPRINT_FULL ? 1 : Math.max(0, 1 - (u - T.SPRINT_FULL) / (T.SPRINT_ZERO - T.SPRINT_FULL));
        aDrive += T.SPRINT_ACC * sf * (1 + rb);
        pedaling = true;
      } else if (inp.up && !tuck && !braking) {
        const pf = u <= T.PEDAL_FULL ? 1 : Math.max(0, 1 - (u - T.PEDAL_FULL) / (T.PEDAL_ZERO - T.PEDAL_FULL));
        aDrive += T.PEDAL * pf * (1 + rb);
        pedaling = pf > 0;
      }
      const uu = Math.max(0, u);
      let aFric = S.roll * ny + T.CD * dragMul * uu * uu + (uu > T.V_HI ? T.CD_HI * (uu - T.V_HI) * (uu - T.V_HI) : 0);
      if (braking) aFric += T.BRAKE;
      if (sliding) aFric += T.SLIDE_SCRUB * Math.min(1, uu / 8);
      if (S.bumpy) aFric += T.BUMP_ROLL * S.bumpy * clamp((uu - 10) / 15, 0, 2); // chatter on stairs / cobbles
      // lateral: tyres kill slip at the surface rate, limited by grip; gravity across the slope
      // (and the bank of a berm) adds to what the tyres can do. Sliding: the rear lets go, so
      // slip decays slowly and the velocity lags the heading (the drift angle).
      const slipRate = sliding ? Math.min(S.slip, T.SLIDE_SLIP) : S.slip;
      const aDes = (-w * (1 - Math.exp(-slipRate * dt))) / dt;
      const lim = S.grip * ny * (p.wobble > 0 ? 0.6 + 0.4 * (1 - r.stagger) : 1);
      const tyre = clamp(aDes - gR, -lim, lim);
      w += (gR + tyre) * dt;
      aFric += T.SCRUB * Math.abs(tyre) * Math.min(1, uu / 6);
      u += aDrive * dt;
      u = u > 0 ? Math.max(0, u - aFric * dt) : Math.min(0, u + aFric * dt);
      if (u < 0) u = Math.max(u, -0.5); // no rolling backwards
      if (sliding && u > 0 && Math.abs(w) > u * Math.tan(T.SLIDE_DRIFT)) { // drift angle cap
        const m = Math.hypot(u, w); u = m * Math.cos(T.SLIDE_DRIFT); w = Math.sign(w) * m * Math.sin(T.SLIDE_DRIFT);
      }
      vel.x = u * fx + w * rx; vel.z = u * fz + w * rz;
    } else {
      const hv = Math.hypot(vel.x, vel.z);
      const k = Math.max(0, 1 - T.CD * 0.6 * dragMul * hv * dt);
      vel.x *= k; vel.z *= k;
      if (boosting) { vel.x += fx * T.BOOST_ACC * 0.5 * dt; vel.z += fz * T.BOOST_ACC * 0.5 * dt; }
    }
    r.pedaling = pedaling;
    if (pedaling) r.pedal = (r.pedal + dt * (sprinting ? 5 : 3) + dt * Math.max(0, u) * (sprinting ? 0.7 : 0.5)) % TAU;
    {
      const hv = Math.hypot(vel.x, vel.z);
      // + = heading rotated right of the velocity (a drift in a right-hand turn), like steer
      r.drift = hv > 2 && grounded ? wrap(Math.atan2(-vel.x, -vel.z) - r.yaw) : 0;
      r.slide = sliding ? clamp(r.drift / T.SLIDE_DRIFT, -1, 1) : 0;
    }

    // ---- move (knock-back is a separate decaying shove)
    const x0 = pos.x, z0 = pos.z;
    pos.x += (vel.x + p.kvx) * dt;
    pos.z += (vel.z + p.kvz) * dt;
    const kd = Math.exp(-T.KNOCK_DECAY * dt); p.kvx *= kd; p.kvz *= kd;

    // ---- hop input: hold to preload (crouch), release to pop
    const hopRelease = !!prev.hop && !inp.hop;
    if (inp.hop && onGround && p.hopCd <= 0) p.preload = Math.min(T.HOP_PRELOAD, p.preload + dt);
    let hopV = 0;
    if (hopRelease && p.preload > 0) {
      const power = clamp(p.preload / T.HOP_PRELOAD, 0, 1);
      hopV = T.HOP_V0 + (T.HOP_V1 - T.HOP_V0) * power;
      p.hopPower = power;
    }
    if (!inp.hop) p.preload = 0;
    r.hopPreload = clamp(p.preload / T.HOP_PRELOAD, 0, 1);

    // ---- vertical: ground following, natural airs, kickers, hops, ballistic flight, landing
    const h = world.heightAt(pos.x, pos.z);
    // a kicker lip crossed this step (on the ground, or just after a hop off its face)
    let kick = null;
    if (!p.ball || (p.hopFlight && p.ballT < T.POP_WINDOW + 0.05 && pos.y - h < 0.8)) {
      for (const j of jumps) {
        const d0 = (x0 - j.x) * j.fx + (z0 - j.z) * j.fz, d1 = (pos.x - j.x) * j.fx + (pos.z - j.z) * j.fz;
        if (d0 < 0 && d1 >= 0) {
          const sideD = (pos.x - j.x) * -j.fz + (pos.z - j.z) * j.fx;
          if (Math.abs(sideD) < T.JUMP_HALF_W) { kick = j; break; }
        }
      }
    }
    const along = kick ? vel.x * kick.fx + vel.z * kick.fz : 0;
    let launched = null;
    if (kick && along > 4) {
      // designed ramp: launch along the lip slope plus the ramp pop; a hop released just before
      // the lip (or right now) adds to it
      const hopped = p.ball && p.hopFlight;
      const extra = hopped ? p.hopV : hopV;
      vel.y = Math.max(hopped ? 0 : vel.y, along * kick.slope) + (kick.kind === 'drop' ? 0.3 : T.POP) + extra * 0.9 + (leanB ? T.LEANB_POP * along * 0.5 : 0);
      if (extra > 0) { if (!hopped) { hopV = 0; p.hopV = extra; p.hopRel = 0; st.hops++; } st.hopLaunch++; emit({ type: 'hop', id: r.id, power: p.hopPower || 0, perfect: true }); p.hopFlight = true; }
      p.ball = true; p.ballT = 0; p.launchT = 0;
      p.launchKind = kick.kind;
      pos.y = Math.max(h, pos.y) + vel.y * dt;
      r.air = true; r.airTime = 0;
      st.jumps++; st.kickers++;
      p.ai.trickDecided = false;
      p.land.age = 99;
      launched = 'kicker';
      emit({ type: 'jump', id: r.id, kicker: true, kind: kick.kind });
    } else if (!p.ball) {
      const uh = Math.hypot(vel.x, vel.z);
      // natural launch: the ground ahead (along the velocity) falls away faster than a ballistic
      // path leaving along the ground tangent: v^2 * kappa > G_AIR * cos(slope) + margin
      let nat = false, vyT = 0;
      // ...except over the side edge of the trail: rolling off the edge of the corridor sideways
      // (the outside of a hairpin above a drop) the rider still hangs on to the ground
      const cPrev = p.c, hwP = cPrev.halfWidth || 5;
      const latV = (p.latRate || 0) * Math.sign(cPrev.lateral || 1); // m/s outward across the trail
      const edge = Math.abs(cPrev.lateral) > hwP - 1.5 && (latV > 0.3 || Math.abs(cPrev.lateral) > hwP);
      const gL = T.G_AIR + (edge ? T.EDGE_HOLD : 0);
      if (uh > 6) {
        const ux = vel.x / uh, uz = vel.z / uh;
        vyT = (world.heightAt(pos.x + ux * 0.5, pos.z + uz * 0.5) - world.heightAt(pos.x - ux * 0.5, pos.z - uz * 0.5)) * uh;
        const t2 = T.LAUNCH_T, t1 = t2 * 0.5;
        const gap2 = h + vyT * t2 - 0.5 * gL * t2 * t2 - world.heightAt(pos.x + vel.x * t2, pos.z + vel.z * t2);
        if (gap2 > T.LAUNCH_CLEAR) {
          const gap1 = h + vyT * t1 - 0.5 * gL * t1 * t1 - world.heightAt(pos.x + vel.x * t1, pos.z + vel.z * t1);
          nat = gap1 > T.LAUNCH_CLEAR * 0.2;
        }
      }
      // ...or a sudden step down this very step (a ledge, a plank edge)
      const yPred = pos.y + vel.y * dt - 0.5 * (gL + T.STEP_HOLD) * dt * dt;
      if (nat) {
        p.ball = true; p.ballT = 0; p.launchT = 0;
        vel.y = vyT + (leanB ? T.LEANB_POP * uh : 0);
        pos.y = h + 0.005;
        p.launchKind = 'natural';
        launched = 'natural';
      } else if (yPred > h + 0.03) {
        p.ball = true; p.ballT = 0; p.launchT = 0;
        pos.y = yPred; vel.y -= T.G_AIR * dt;
        p.launchKind = 'natural';
        launched = 'natural';
      } else {
        let vy = (h - pos.y) / dt;
        if (vy > uh * 0.08 + 0.3 && uh > 1) {
          // rising ground: judge it by its slope over 2.5 m, not by one step, so a seam, a plank
          // edge or a small hump is absorbed by the suspension and not a launch ramp
          const ux = vel.x / uh, uz = vel.z / uh;
          const slope = (world.heightAt(pos.x + ux * 1.25, pos.z + uz * 1.25) - world.heightAt(pos.x - ux * 1.25, pos.z - uz * 1.25)) / 2.5;
          vy = Math.min(vy, Math.max(0, slope) * uh + 0.5);
        }
        vel.y = clamp(vy, -60, Math.max(0, u) * 1.0 + 2);
        pos.y = h;
      }
    } else {
      vel.y -= T.G_AIR * dt;
      pos.y += vel.y * dt;
      p.ballT += dt;
    }
    // the hop itself: on the ground a pop along the ground normal; just after leaving the ground
    // (a crest or a lip, within POP_WINDOW) it adds to the launch
    if (hopV > 0) {
      if (launched || (p.ball && p.launchT <= T.POP_WINDOW && !p.hopFlight)) {
        vel.y += hopV * 0.9;
        st.hops++; st.hopLaunch++;
        p.hopFlight = true; p.hopV = hopV; p.hopRel = 0; p.hopCd = T.HOP_CD;
        emit({ type: 'hop', id: r.id, power: p.hopPower || 0, perfect: true });
      } else if (onGround && p.hopCd <= 0) {
        const n2 = world.normalAt(pos.x, pos.z, p.n);
        vel.x += n2.x * hopV; vel.y += n2.y * hopV; vel.z += n2.z * hopV;
        p.ball = true; p.ballT = 0; p.launchT = 0;
        pos.y = Math.max(pos.y, h) + 0.01;
        p.launchKind = 'hop';
        p.hopFlight = true; p.hopV = hopV; p.hopRel = 0; p.hopCd = T.HOP_CD;
        st.hops++;
        emit({ type: 'hop', id: r.id, power: p.hopPower || 0, perfect: false });
      }
    }
    r.hopT = p.hopFlight || p.hopRel < 0.3 ? p.hopRel : -1;
    if (p.ball && !r.air && (p.ballT > T.AIR_MIN_T || pos.y - h > T.AIR_MIN_H)) {
      r.air = true; r.airTime = p.ballT;
      st.jumps++;
      if (p.launchKind === 'natural') st.natural++;
      p.ai.trickDecided = false;
      p.land.age = 99;
      emit({ type: 'jump', id: r.id, kicker: false, kind: p.launchKind === 'hop' ? 'hop' : 'natural' });
    } else if (r.air && !launched) r.airTime += dt;

    // ---- tricks
    if (r.air) {
      const e1 = inp.trick1 && !prev.trick1, e2 = inp.trick2 && !prev.trick2, e3 = inp.trick3 && !prev.trick3;
      const h1 = inp.trick1, h2 = inp.trick2, h3 = inp.trick3;
      const combo = comboOf(h1, h2, h3);
      if (!r.trick && (e1 || e2 || e3)) {
        startTrick(i, combo || (e1 ? TRICK_BY_KEY[0] : e2 ? TRICK_BY_KEY[1] : TRICK_BY_KEY[2]));
      } else if (r.trick && combo && p.trickEl < COMBO_UPGRADE_WINDOW && p.trickName !== combo && TRICKS[p.trickName].pts < TRICKS[combo].pts) {
        startTrick(i, combo);
      }
      if (r.trick) {
        p.trickEl += dt;
        r.trick.t = clamp(p.trickEl / p.trickDur, 0, 1);
        if (p.trickEl >= p.trickDur) {
          const pts = TRICKS[p.trickName].pts;
          p.pending.push(p.trickName);
          emit({ type: 'trick', id: r.id, name: p.trickName, pts });
          r.trick = null; p.trickName = null;
        }
      }
    }

    // ---- pitch: on the ground it follows the slope; in flight lean keys rotate the bike
    // (nose down / up at AIR_PITCH) and with no input it slowly self-levels toward the slope of
    // the predicted landing spot
    // (a lean key already held at takeoff, e.g. a tuck, only pitches after it is let go once)
    if (onGround && !p.ball) p.leanArmed = !leanF && !leanB;
    if (p.ball) {
      const L = p.land;
      L.age += dt;
      if (r.air && L.age > 0.1) predictLanding(i);
      if (!leanF && !leanB) p.leanArmed = true;
      const tgt = r.air ? L.slope : groundPitch(pos.x, pos.z, r.yaw);
      if (leanF && p.leanArmed) r.pitch -= T.AIR_PITCH * dt;
      else if (leanB && p.leanArmed) r.pitch += T.AIR_PITCH * dt;
      else r.pitch += (tgt - r.pitch) * (1 - Math.exp(-(r.air ? T.AUTO_LEVEL : 12) * dt));
      r.pitch = clamp(r.pitch, -T.PITCH_MAX, T.PITCH_MAX);
    }

    if (p.ball && pos.y <= h) {
      // touchdown
      const wasAir = r.air;
      const n2 = world.normalAt(pos.x, pos.z, p.n);
      const vn = -(vel.x * n2.x + vel.y * n2.y + vel.z * n2.z);
      pos.y = h; p.ball = false;
      if (vn > 0) { vel.x += vn * n2.x; vel.y += vn * n2.y; vel.z += vn * n2.z; } // keep the along-ground part
      r.air = false;
      if (p.hopFlight) { p.hopFlight = false; p.hopCd = Math.max(p.hopCd, T.HOP_CD); }
      if (wasAir) {
        const hv = Math.hypot(vel.x, vel.z);
        const mis = hv > 4 ? Math.abs(wrap(Math.atan2(-vel.x, -vel.z) - r.yaw)) : 0;
        if (r.airTime > st.maxAir) st.maxAir = r.airTime;
        if (p.launchKind === 'natural') { st.naturalAir += r.airTime; if (r.airTime > st.naturalMaxAir) st.naturalMaxAir = r.airTime; }
        // weight back absorbs the hit: harder impacts and a worse pitch survive
        const back = r.leanFB < -0.5;
        const pitchErr = Math.abs(r.pitch - groundPitch(pos.x, pos.z, r.yaw));
        const pitchTol = T.LAND_PITCH + (back ? T.LEANB_PITCH : 0) + (r.airTime < T.SHORT_AIR ? T.LAND_PITCH_SHORT : 0);
        const maxVn = T.LAND_MAX_VN * (back ? T.LEANB_VN : 1);
        r.landPitchErr = pitchErr;
        if (r.trick) { emit({ type: 'land', id: r.id, clean: false }); crash(i, 0, 'trick'); }
        else if (mis > T.LAND_MISALIGN || pitchErr > pitchTol) { emit({ type: 'land', id: r.id, clean: false, pitch: pitchErr }); crash(i, 0, 'landing'); }
        else if (vn > maxVn) { emit({ type: 'land', id: r.id, clean: false }); crash(i, 0, 'impact'); }
        else {
          if (back && (vn > T.LAND_MAX_VN || pitchErr > pitchTol - T.LEANB_PITCH)) st.leanSaves++;
          emit({ type: 'land', id: r.id, clean: true });
          if (vn > T.LAND_SOFT_VN) { const k = 1 - Math.min(0.2, (vn - T.LAND_SOFT_VN) * (back ? 0.01 : 0.02)); vel.x *= k; vel.z *= k; }
          if (p.pending.length) {
            let sum = 0;
            for (const nm of p.pending) sum += TRICKS[nm].pts;
            const cnt = p.pending.length;
            const tb = p.curBranch != null && branchById.has(p.curBranch) && branchById.get(p.curBranch).kind === 'trick';
            const total = Math.round((sum * (1 + 0.5 * (cnt - 1)) * (tb ? T.TRICK_LINE_MUL : 1)) / 10) * 10;
            if (tb) st.trickPtsBranch += total;
            st.tricks += cnt;
            const text = (cnt > 1 ? p.pending.join(' + ').toUpperCase() + ' x' + cnt : p.pending[0].toUpperCase()) + (tb ? ' x1.5 LINE' : '');
            addPts(i, total, text);
            // v2.6: a landed trick is an instant speed kick along the direction of travel
            // (No-Hander about +3 m/s, big combos up to +8 m/s)
            {
              const dv = Math.min(T.TRICK_KICK_MAX, T.TRICK_KICK_BASE + total / T.TRICK_KICK_PER);
              const sp = Math.hypot(vel.x, vel.z);
              if (sp > 0.5) { const k = (sp + dv) / sp; vel.x *= k; vel.z *= k; }
              p.kickT = 0.9;
              emit({ type: 'trickBoost', id: r.id, dv });
            }
            // trick rewards: every trick landed cleanly for the first time this race is a combat
            // upgrade, exactly like a Combat crate (refilling the throws at the top level)
            for (const nm of p.pending) {
              if (r.tricksDone.includes(nm)) continue;
              r.tricksDone.push(nm);
              st.trickRewards++;
              const up = upgrade(i);
              if (!up && r.level >= 4) r.ammo = THROWS;
              emit({ type: 'trickReward', id: r.id, trick: nm, level: r.level, item: r.item });
              emit({ type: 'pickup', id: r.id, kind: 'Combat', level: r.level, item: r.item, upgrade: true, refill: !up, source: 'trick', trick: nm });
            }
            p.pending.length = 0;
          } else if (r.airTime > 1.1) {
            addPts(i, 50, 'BIG AIR');
            addBoost(i, 0.04);
          }
        }
        r.airTime = 0;
      }
    }
    if (r.crashed > 0) { for (const k of KEYS) prev[k] = inp[k]; return; }

    r.y = Math.max(0, pos.y - h);
    fx = -Math.sin(r.yaw); fz = -Math.cos(r.yaw);
    r.speed = vel.x * fx + vel.z * fz;
    if (r.speed > st.maxSpeed) st.maxSpeed = r.speed;

    // ---- pose: lean (+ = left) from the turn, pitch from the ground
    const wantLean = r.air ? r.lean * 0.97 : clamp(Math.atan((Math.max(0, r.speed) * r.yawRate) / T.G), -0.85, 0.85);
    r.lean += (wantLean - r.lean) * Math.min(1, dt * 10);
    if (!p.ball) {
      const nn = p.n;
      const wantPitch = Math.atan(-(nn.x * fx + nn.z * fz) / Math.max(0.2, nn.y));
      r.pitch += (wantPitch - r.pitch) * Math.min(1, dt * 12);
      // stairs / cobbles: the bike chatters (deterministic: a function of the distance ridden)
      if (S.bumpy && !r.air) {
        p.bumpD = (p.bumpD || 0) + Math.abs(r.speed) * dt;
        const q = p.bumpD;
        r.pitch += T.BUMP_PITCH * S.bumpy * Math.min(1, Math.abs(r.speed) / 8) * (0.6 * Math.sin(q * 5.3 + i) + 0.4 * Math.sin(q * 11.9 + 2 * i)) * Math.min(1, dt * 30);
      }
    }

    // ---- course position, bounds
    const latPrev = p.c.lateral, brPrev = p.c.branch;
    const c = world.courseAt(pos.x, pos.z, p.c);
    p.latRate = c.branch === brPrev && Math.abs(c.lateral - latPrev) < 2 ? (c.lateral - latPrev) / dt : 0;
    // progress: courseAt s is main-equivalent (a shortcut advances s faster than you ride). Its
    // growth per step is capped by speed x the branch ratio, and a discontinuous reading (the
    // nearest centreline flipped to another leg of the course) is ignored and dead-reckoned
    // for up to 1.5 s before we resync to it.
    let br = c.branch == null ? null : c.branch;
    {
      const ratioCur = branchRatio(p.curBranch), ratioNew = branchRatio(br);
      const k = Math.max(1.5, 1.3 * Math.max(ratioCur, ratioNew));
      const jumpS = c.s - r.z;
      // a change of trail is believed only when progress is continuous or it happens at the
      // ends of a branch; otherwise (a shortcut crossing a main-line leg, a main rider brushing
      // a branch corridor) we stay on the trail we were on
      let suspicious = Math.abs(jumpS) > 40;
      if (br !== p.curBranch && Math.abs(jumpS) > 8 * Math.max(ratioCur, ratioNew)) {
        const bNew = br != null ? branchById.get(br) : null, bOld = p.curBranch != null ? branchById.get(p.curBranch) : null;
        // near a fork or a merge (within ~25 m of branch travel, the corridors overlap there)
        const near = (a, b2, rr) => Math.abs(a - b2) < 25 * rr + 5;
        const atEnds = (bNew && near(c.s, bNew.fromS, ratioNew)) || (bOld && (near(r.z, bOld.toS, ratioCur) || near(r.z, bOld.fromS, ratioCur)));
        if (!atEnds) suspicious = true;
      }
      if (suspicious && p.snapT < 1.2) {
        p.snapT += dt;
        r.z += Math.max(0, r.speed) * dt * ratioCur;
        br = p.curBranch;
      } else {
        p.snapT = 0;
        r.z = Math.min(c.s, r.z + Math.abs(r.speed) * dt * k + 1.5);
      }
    }
    if (br !== p.curBranch) {
      if (br != null && br !== p.lastRoute) {
        const b = branchById.get(br);
        emit({ type: 'route', id: r.id, branch: br, name: b ? b.name || '' : '', kind: b ? b.kind || '' : '' });
        p.stats.routes[br] = (p.stats.routes[br] || 0) + 1;
        p.lastRoute = br;
      }
      p.curBranch = br;
    }
    if (br == null && p.lastRoute != null) {
      const b = branchById.get(p.lastRoute);
      if (!b || r.z > b.toS + 5 || r.z < b.fromS - 30) p.lastRoute = null;
    }
    r.branch = br;
    r.s = r.z;
    r.lateral = c.lateral;
    r.x = c.lateral / (c.halfWidth || 5);
    if (race.phase === 'racing' && !r.finished) {
      if (braking) p.stats.brakeT += dt;
      if (tuck) p.stats.tuckT += dt;
      if (!c.onTrail) p.stats.offT += dt;
      if (r.air) p.stats.airT += dt;
    }
    if (c.outOfBounds || (S.oob && !r.air && r.y < 0.3)) { // lava and the like: touching it is a wipeout
      if (r.finished) { vel.x = vel.z = 0; pos.x = x0; pos.z = z0; }
      else { crash(i, c.lateral > 0 ? 1 : -1, 'oob'); for (const k of KEYS) prev[k] = inp[k]; return; }
    }

    // ---- colliders (swept)
    {
      const cell = cellAt(pos.x, pos.z) || cellAt(x0, z0);
      if (cell) {
        const sx = pos.x - x0, sz = pos.z - z0, sl2 = sx * sx + sz * sz;
        for (const col of cell) {
          if (r.y > colliderClear(col)) continue;
          let t = sl2 > 1e-9 ? ((col.x - x0) * sx + (col.z - z0) * sz) / sl2 : 1;
          t = clamp(t, 0, 1);
          const qx = x0 + sx * t - col.x, qz = z0 + sz * t - col.z;
          const d = Math.hypot(qx, qz), rr = col.r + T.BODY_R;
          if (d >= rr) continue;
          const solid = SOLID.has(col.kind), railK = col.kind === 'rail';
          // a wall / building with a height: passed over only by a rider on top of something at
          // least that tall (a roof deck), never hopped from below
          if (solid && Number.isFinite(col.h) && pos.y > wallBase(col) + col.h - 0.25 && h > wallBase(col) + 0.5 * col.h) continue;
          const hv = Math.hypot(vel.x, vel.z);
          const nxw = d > 1e-6 ? qx / d : -fx, nzw = d > 1e-6 ? qz / d : -fz;
          // walls and rails: a glancing contact scrapes along them; only a square hit crashes
          if ((solid || railK) && !r.finished && -(vel.x * nxw + vel.z * nzw) <= (solid ? T.WALL_VN : T.RAIL_VN)) {
            // push the END of the step out (sliding along), unless it tunnelled past the centre
            let ex = pos.x - col.x, ez = pos.z - col.z, de = Math.hypot(ex, ez);
            if (de < 1e-6 || ex * nxw + ez * nzw < 0) { ex = nxw; ez = nzw; de = 1; pos.x = col.x + nxw * rr; pos.z = col.z + nzw * rr; }
            else if (de < rr) { pos.x = col.x + (ex / de) * rr; pos.z = col.z + (ez / de) * rr; }
            const nx2 = ex / de, nz2 = ez / de;
            const vd = vel.x * nx2 + vel.z * nz2;
            if (vd < 0) { vel.x -= vd * nx2; vel.z -= vd * nz2; vel.x *= 1 - 0.6 * dt; vel.z *= 1 - 0.6 * dt; }
            // the wall turns the bike: the heading may not point into it
            const hd = -Math.sin(r.yaw) * nx2 - Math.cos(r.yaw) * nz2;
            if (hd < 0) {
              let tx = -nz2, tz = nx2;
              if (tx * -Math.sin(r.yaw) + tz * -Math.cos(r.yaw) < 0) { tx = -tx; tz = -tz; }
              const ax = tx + nx2 * 0.08, az = tz + nz2 * 0.08; // a touch away from the wall
              r.yaw = Math.atan2(-ax, -az);
            }
            continue;
          }
          if (hv > T.COLLIDE_MIN_V && !r.finished) {
            pos.x = col.x + (qx / (d || 1)) * rr; pos.z = col.z + (qz / (d || 1)) * rr;
            crash(i, (qx * rx + qz * rz) > 0 ? 1 : -1, 'collider');
            for (const k of KEYS) prev[k] = inp[k];
            return;
          }
          // slow: just block
          const nx = d > 1e-6 ? qx / d : -fx, nz = d > 1e-6 ? qz / d : -fz;
          pos.x = col.x + nx * rr; pos.z = col.z + nz * rr;
          const vd = vel.x * nx + vel.z * nz;
          if (vd < 0) { vel.x -= vd * nx; vel.z -= vd * nz; }
        }
      }
    }

    // ---- combat (ground only, not mid-trick)
    if (!r.air && race.phase === 'racing' && !r.finished) {
      if (inp.attack && p.atkCd <= 0) {
        p.atkCd = T.ATTACK_CD;
        const kind = MELEE[r.level] || 'shove';
        const ti = findTarget(i);
        let dir;
        p.stats.swings++;
        if (ti >= 0) {
          relTo(i, ti); dir = rel.side >= 0 ? 1 : -1;
          // auto-aim: the bars snap a little toward the victim
          r.yaw = wrap(r.yaw - clamp(Math.atan2(rel.side, Math.max(0.5, rel.along)), -0.06, 0.06));
        } else { dir = Math.sign(r.steer) || (r.lateral > 0 ? -1 : 1); p.stats.whiffs++; }
        // a whiff still swings (the swing is faster and snappier than v2.2)
        r.action = { type: HITS[kind].act, t: 0, dir, weapon: r.item, hit: ti >= 0, id: ++p.actSeq };
        p.actionDur = 0.3;
        if (ti >= 0) applyHit(ti, i, kind, dir);
      }
      if (inp.throw && !prev.throw && r.level >= 4 && r.ammo > 0 && p.throwCd <= 0) {
        p.throwCd = T.THROW_CD;
        const oil = r.level >= 5;
        // lobbed forward at +THROW_V relative; aim assist toward the best rider in a cone ahead
        // (time of flight from the closing speed, lead the target's vertical motion), else at
        // body height on the ground 12 m ahead
        const sp = Math.max(0, r.speed) + T.THROW_V;
        const bx = pos.x + fx * 1.0, by = pos.y + 1.4, bz = pos.z + fz * 1.0;
        // v2.7 aim assist: a wide cone ahead (about +-25 degrees, 2..32 m), the easiest target
        // (near and central) wins; the throw goes straight at where they will be, and the bottle
        // homes in a little in flight (see stepProjectiles)
        let tgt = -1, tb = 1e9;
        for (let j = 0; j < n; j++) {
          if (j === i || R[j].crashed > 0 || R[j].finished) continue;
          relTo(i, j);
          if (rel.along < 2 || rel.along > 32 || Math.abs(rel.side) > 2.5 + rel.along * 0.75) continue;
          const score = rel.along + 2.5 * Math.abs(rel.side);
          if (score < tb) { tb = score; tgt = j; }
        }
        let vx, vz, vyT;
        if (tgt >= 0) {
          const o = R[tgt];
          // lead the target: solve the flight time against the throw speed (3 fixed-point passes)
          let tf = 0.5, px = o.pos.x, py = o.pos.y, pz = o.pos.z;
          for (let it = 0; it < 3; it++) {
            px = o.pos.x + o.vel.x * tf; pz = o.pos.z + o.vel.z * tf; py = o.pos.y + (o.air ? o.vel.y * tf : 0);
            tf = clamp(Math.hypot(px - bx, pz - bz) / sp, 0.12, 1.6);
          }
          vx = (px - bx) / tf; vz = (pz - bz) / tf;
          vyT = clamp((py + 1.0 - by) / tf + 0.5 * 9.8 * tf, -12, 10);
        } else {
          const tf = 12 / T.THROW_V;
          const dy = world.heightAt(pos.x + fx * (12 + r.speed * tf), pos.z + fz * (12 + r.speed * tf)) + 1.0 - by;
          vx = fx * sp; vz = fz * sp; vyT = clamp(dy / tf + 0.5 * 9.8 * tf, -12, 9);
        }
        race.projectiles.push({
          pos: { x: bx, y: by, z: bz },
          vel: { x: vx, y: vyT, z: vz },
          kind: oil ? 'oil' : 'bottle', owner: r.id, life: 2.5, target: tgt >= 0 ? R[tgt].id : null,
        });
        r.action = { type: 'throw', t: 0, dir: 1, weapon: r.item, id: ++p.actSeq };
        p.actionDur = 0.4;
        p.stats.throws++;
        emit({ type: 'throw', id: r.id, kind: oil ? 'oil' : 'bottle' });
        r.ammo--;
        // v2.7: out of throws = down one weapon (Oil Can -> a fresh set of Bottles, Bottle -> Stick)
        if (r.ammo <= 0) {
          downgrade(i);
          if (r.level >= 4) r.ammo = THROWS;
        }
      }
    }

    // ---- oil slicks: riding through one (not your own) makes the bike wobble or go down
    if (r.y < 0.25 && race.slicks.length && !r.finished) { // hopping over a slick is safe
      let inS = null;
      for (const sl of race.slicks) {
        if (sl.owner === r.id || sl.visual) continue;
        if (Math.hypot(pos.x - sl.pos.x, pos.z - sl.pos.z) < sl.r) { inS = sl; break; }
      }
      if (inS && inS !== p.inSlick && p.invuln <= 0) {
        const oi = R.findIndex((q) => q.id === inS.owner);
        p.stats.slicks = (p.stats.slicks || 0) + 1;
        applyHit(i, oi >= 0 ? oi : i, 'slick', r.steer >= 0 ? 1 : -1);
        if (r.crashed > 0) { for (const k of KEYS) prev[k] = inp[k]; return; }
      }
      p.inSlick = inS;
    }

    // ---- pickups (swept, horizontal)
    if (r.y < 1.5) {
      const sx = pos.x - x0, sz = pos.z - z0, sl2 = sx * sx + sz * sz;
      for (let k = 0; k < pickups.length; k++) {
        const pk = pickups[k];
        if (pk.taken || Math.abs(pk.s - r.z) > 30) continue;
        let t = sl2 > 1e-9 ? ((pk.pos.x - x0) * sx + (pk.pos.z - z0) * sz) / sl2 : 1;
        t = clamp(t, 0, 1);
        if (Math.hypot(x0 + sx * t - pk.pos.x, z0 + sz * t - pk.pos.z) > PICKUP_R) continue;
        pk.taken = true; pickupRespawn[k] = PICKUP_RESPAWN;
        p.tkn.push(++p.takeSerial * 256 + k); if (p.tkn.length > 8) p.tkn.shift();
        p.stats.pickups++;
        if (pk.kind === 'Boost') { addBoost(i, 0.4); emit({ type: 'pickup', id: r.id, kind: pk.kind }); }
        else if (pk.kind === 'Points') { emit({ type: 'pickup', id: r.id, kind: pk.kind, amount: POINTS_CRATE }); addPts(i, POINTS_CRATE, 'POINTS +' + POINTS_CRATE); }
        else {
          const up = upgrade(i);
          if (!up && r.level >= 4) r.ammo = THROWS; // top level: a crate refills the throws
          emit({ type: 'pickup', id: r.id, kind: pk.kind, level: r.level, item: r.item, upgrade: true, refill: !up });
        }
      }
    }

    for (const k of KEYS) prev[k] = inp[k];
  }

  function startTrick(i, nm) {
    const r = R[i], p = P[i];
    p.trickName = nm; p.trickEl = 0; p.trickDur = TRICKS[nm].dur;
    r.trick = { name: nm, t: 0 };
  }

  // ------------------------------------------------------------ projectiles (3D, swept vs riders)
  function stepProjectiles(dt) {
    const pr = race.projectiles;
    for (let k = pr.length - 1; k >= 0; k--) {
      const b = pr[k];
      const bx0 = b.pos.x, by0 = b.pos.y, bz0 = b.pos.z;
      // v2.7 guided throw: a bottle locked on a rider turns toward them (max 4 rad/s), keeps at
      // least 8 m/s on them, and its arc is re-solved each step to arrive at body height, so a
      // rider pulling away or curving is still hit; a sharp dodge late in the flight can escape
      let guided = false;
      if (b.target != null && !b.visual) {
        const o = R.find((q) => q.id === b.target);
        if (o && o.crashed <= 0 && !o.finished) {
          const dx = o.pos.x - b.pos.x, dz = o.pos.z - b.pos.z, hd = Math.hypot(dx, dz);
          let hs = Math.hypot(b.vel.x, b.vel.z);
          if (hs > 1 && dx * b.vel.x + dz * b.vel.z > 0) { // only while the rider is still ahead of it
            const ospd = Math.hypot(o.vel.x, o.vel.z);
            hs = Math.max(hs, ospd + 8);
            const cur = Math.atan2(b.vel.x, b.vel.z), want = Math.atan2(dx, dz);
            const turn = clamp(wrap(want - cur), -4 * dt, 4 * dt);
            b.vel.x = Math.sin(cur + turn) * hs; b.vel.z = Math.cos(cur + turn) * hs;
            const close = Math.max(3, hs - Math.max(0, (o.vel.x * dx + o.vel.z * dz) / Math.max(hd, 0.01)));
            const tgo = clamp(hd / close, 0.05, 1.5);
            const dyB = o.pos.y + (o.air ? o.vel.y * tgo : 0) + 1.0 - b.pos.y;
            b.vel.y = clamp(dyB / tgo + 0.5 * 9.8 * tgo, -14, 12);
            guided = true;
          }
        }
      }
      b.vel.y -= 9.8 * dt;
      if (guided && b.pos.y + b.vel.y * dt < world.heightAt(b.pos.x, b.pos.z) + 0.3) b.vel.y = Math.max(b.vel.y, 0); // skim, don't smash into a bump
      b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; b.pos.z += b.vel.z * dt;
      b.life -= dt;
      let hit = false;
      if (race.phase === 'racing') {
        for (let j = 0; j < n; j++) {
          const o = R[j];
          if (b.visual) break; // a remote rider's throw: its hit comes from the thrower's outbox
          if (o.id === b.owner || o.crashed > 0 || o.finished || P[j].invuln > 0) continue;
          // relative motion: segment from (b0 - o0) to (b1 - o1), body centre 1 m up
          const ox1 = o.pos.x, oy1 = o.pos.y + 1.0, oz1 = o.pos.z;
          const ox0 = ox1 - o.vel.x * dt, oy0 = oy1 - o.vel.y * dt, oz0 = oz1 - o.vel.z * dt;
          const ax = bx0 - ox0, ay = by0 - oy0, az = bz0 - oz0;
          const dx = b.pos.x - ox1 - ax, dy = b.pos.y - oy1 - ay, dz = b.pos.z - oz1 - az;
          const l2 = dx * dx + dy * dy + dz * dz;
          let t = l2 > 1e-9 ? -(ax * dx + ay * dy + az * dz) / l2 : 0;
          t = clamp(t, 0, 1);
          const cx = ax + dx * t, cy = (ay + dy * t) * 0.7, cz = az + dz * t;
          if (cx * cx + cy * cy + cz * cz > 0.95 * 0.95) continue; // v2.7: was 0.8
          const oi = R.findIndex((q) => q.id === b.owner);
          const side = (b.pos.x - o.pos.x) * Math.cos(R[oi].yaw) - (b.pos.z - o.pos.z) * Math.sin(R[oi].yaw);
          applyHit(j, oi, b.kind === 'oil' ? 'oilThrow' : 'bottleThrow', side <= 0 ? 1 : -1);
          if (b.kind === 'oil') P[j].inSlick = addSlick(o.pos.x, o.pos.z, b.owner); // the can hit them: no second spill
          hit = true; break;
        }
      }
      const gy = world.heightAt(b.pos.x, b.pos.z);
      if (!hit && b.kind === 'oil' && b.pos.y < gy) addSlick(b.pos.x, b.pos.z, b.owner, b.visual);
      if (hit || b.life <= 0 || b.pos.y < gy) pr.splice(k, 1);
    }
    const sl = race.slicks;
    for (let k = sl.length - 1; k >= 0; k--) { sl[k].life -= dt; if (sl[k].life <= 0) sl.splice(k, 1); }
  }
  function addSlick(x, z, owner, visual) {
    if (race.slicks.length >= SLICK_MAX) race.slicks.shift();
    const s = { pos: { x, y: world.heightAt(x, z), z }, r: SLICK_R, life: SLICK_LIFE, owner };
    if (visual) s.visual = true; // a remote rider's slick: hits on local riders come from its owner
    race.slicks.push(s);
    return s;
  }

  // rider-rider contact: soft circle push (0.5 m radius each)
  function contacts(dt) {
    const D = T.RIDER_R * 2;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = R[i], b = R[j];
      if (a.crashed > 0 || b.crashed > 0) continue;
      if (a.remote && b.remote) continue; // bumps move only the LOCAL rider (its owner moves the other)
      if (Math.abs(a.pos.y - b.pos.y) > 1.2) continue;
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      let d = Math.hypot(dx, dz);
      if (d >= D) continue;
      if (d < 1e-6) { dx = Math.cos(a.yaw); dz = -Math.sin(a.yaw); d = 1e-6; if (i > j) { dx = -dx; dz = -dz; } }
      const nx = dx / Math.max(d, 1e-6), nz = dz / Math.max(d, 1e-6);
      const push = (D - d) * Math.min(1, dt * 15) * 0.5;
      if (!a.remote) { a.pos.x -= nx * push; a.pos.z -= nz * push; }
      if (!b.remote) { b.pos.x += nx * push; b.pos.z += nz * push; }
      // damp approaching velocity along the normal (equal masses)
      const vr = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (vr < 0) {
        const imp = -vr * 0.5 * 0.8;
        if (!a.remote) { a.vel.x -= nx * imp; a.vel.z -= nz * imp; }
        if (!b.remote) { b.vel.x += nx * imp; b.vel.z += nz * imp; }
      }
    }
  }

  function updatePlaces() {
    const order = R.map((r, i) => i);
    order.sort((a, b) => {
      const ra = R[a], rb2 = R[b];
      if (ra.finished && rb2.finished) return ra.finishTime - rb2.finishTime || a - b;
      if (ra.finished) return -1;
      if (rb2.finished) return 1;
      return rb2.z - ra.z || a - b;
    });
    for (let k = 0; k < order.length; k++) R[order[k]].place = k + 1;
  }

  function finishRider(i, t) {
    const r = R[i];
    r.finished = true; r.finishTime = t;
    finishCount++;
    r.place = finishCount;
    const pp = PLACE_PTS[Math.min(PLACE_PTS.length - 1, finishCount - 1)];
    r.points += pp; P[i].placePts = pp;
    emit({ type: 'finish', id: r.id, place: finishCount });
    emit({ type: 'pts', id: r.id, amount: pp, text: ['1ST', '2ND', '3RD', '4TH'][Math.min(3, finishCount - 1)] + ' PLACE' });
  }

  function endRace() {
    const rest = [];
    for (let i = 0; i < n; i++) {
      const r = R[i];
      if (r.finished) continue;
      const avg = race.time > 0 ? r.z / race.time : 10;
      const est = Math.max(8, avg * 0.7 + Math.max(r.speed, T.RESPAWN_SPEED) * 0.3);
      rest.push({ i, t: race.time + Math.max(0, finishS - r.z) / est });
    }
    rest.sort((a, b) => a.t - b.t || a.i - b.i);
    for (const e of rest) finishRider(e.i, Math.round(e.t * 100) / 100);
    race.phase = 'finished';
    updatePlaces();
  }

  // ------------------------------------------------------------ main update
  function update(dt, inputs) {
    ev = race.events = pendingEv; pendingEv = [];
    if (!(dt > 0)) return;
    inUpdate = true;
    try { updateInner(dt, inputs); } finally { inUpdate = false; }
  }
  function updateInner(dt, inputs) {
    dt = Math.min(dt, 0.05);

    if (race.phase === 'waiting') { // holdStart: nothing moves until go()
      for (let i = 0; i < n; i++) if (R[i].remote) stepRemote(i, dt);
      return;
    }
    if (race.phase === 'countdown') {
      if (lastBeep === 4) { lastBeep = 3; emit({ type: 'beep', n: 3 }); }
      race.countdown -= dt;
      const c = Math.ceil(race.countdown);
      if (c < lastBeep && c >= 1) { lastBeep = c; emit({ type: 'beep', n: c }); }
      if (race.countdown <= 0) {
        dt = -race.countdown;
        race.countdown = 0;
        race.phase = 'racing';
        emit({ type: 'go' });
        if (dt <= 0) return;
      } else {
        for (let i = 0; i < n; i++) { if (R[i].remote) stepRemote(i, dt); else stepRider(i, P[i].input, dt, 0, true); }
        return;
      }
    }

    clock += dt;
    const racing = race.phase === 'racing';
    if (racing) race.time += dt;

    // rubber-band reference
    let refZ = -1;
    if (humans > 0) { for (const r of R) if (r.human && !r.finished) refZ = Math.max(refZ, r.z); }
    else { for (const r of R) if (!r.finished) refZ = Math.max(refZ, r.z); }

    for (let i = 0; i < n; i++) {
      const r = R[i], p = P[i];
      if (r.remote) { stepRemote(i, dt); continue; }
      let inp, rb = 0;
      if (r.human && racing && !r.finished) {
        inp = (inputs && inputs[r.id]) || p.input;
        if (inp === p.input) { for (const k of KEYS) inp[k] = false; inp.steer = null; }
      } else {
        inp = aiThink(i, dt);
        if (!r.human && racing && refZ >= 0) {
          const ds = r.z - refZ;
          rb = humans > 0 ? clamp(-ds / 80, -0.06, 0.10) : clamp(-ds / 150, 0, 0.04);
        }
      }
      stepRider(i, inp, dt, rb, false);
      // stuck failsafe: stalled against a landing face or in a pit (a CPU always, a human only
      // while pedalling) for 2.5 s: put back on the trail a few metres further on
      if (racing && !r.finished && r.crashed <= 0 && !p.ball && Math.abs(r.speed) < 1 && (!r.human || inp.up)) {
        p.stuckT = (p.stuckT || 0) + dt;
        if (p.stuckT > 2.5) { p.stuckT = 0; p.respawnAhead = 8; respawn(i); }
      } else p.stuckT = 0;
      if (racing && !r.finished && r.z >= finishS) {
        const over = (r.z - finishS) / Math.max(1, r.speed);
        finishRider(i, Math.round(Math.max(0, race.time - over) * 1000) / 1000);
      }
    }
    stepProjectiles(dt);
    contacts(dt);
    for (let k = 0; k < pickups.length; k++) {
      if (pickups[k].taken) { pickupRespawn[k] -= dt; if (pickupRespawn[k] <= 0) pickups[k].taken = false; }
    }
    if (racing) {
      updatePlaces();
      const allDone = R.every((r) => r.finished);
      if (online) {
        // every rider finished, or 25 s after the local human(s) finished
        let localDone = -1;
        for (const r of R) if (r.human && !r.remote) localDone = r.finished ? Math.max(localDone, r.finishTime) : 1e9;
        if (allDone || (localDone >= 0 && localDone < 1e9 && race.time >= localDone + T.NET_FINISH_WAIT) || race.time > 400) endOnline();
      } else {
        const allHumansDone = humans > 0 && R.every((r) => !r.human || r.finished);
        if (allHumansDone || allDone || race.time > 400) endRace();
      }
    }
  }

  // ------------------------------------------------------------ v2.4 online multiplayer
  // holdStart: phase 'waiting' until go() starts the normal countdown
  function go() {
    if (race.phase !== 'waiting') return false;
    race.phase = 'countdown';
    return true;
  }
  const idx = (id) => R.findIndex((q) => q.id === id);
  const r2 = (x) => Math.round((+x || 0) * 100) / 100, r3 = (x) => Math.round((+x || 0) * 1000) / 1000;

  // compact JSON-safe state of a LOCALLY simulated rider (about 300 bytes)
  function netState(id) {
    const i = idx(id);
    if (i < 0 || R[i].remote) return null;
    const r = R[i], p = P[i], a = r.action;
    p.netSeq = (p.netSeq || 0) + 1;
    return {
      n: p.netSeq,
      p: [r2(r.pos.x), r2(r.pos.y), r2(r.pos.z)], v: [r2(r.vel.x), r2(r.vel.y), r2(r.vel.z)],
      yw: r3(r.yaw), pt: r3(r.pitch), ln: r3(r.lean), st: r2(r.steer), sp: r2(r.speed), s: r2(r.z),
      br: r.branch == null ? null : r.branch, air: r.air ? 1 : 0, cr: r2(r.crashed), ck: r.crashed > 0 ? p.crashKind || 'other' : 0,
      tk: r.tuck ? 1 : 0, lv: r.level, it: r.item, am: r.ammo,
      act: a ? [a.type, r2(a.t), a.id || 0, a.dir || 0] : 0,
      trk: r.trick ? [r.trick.name, r2(r.trick.t)] : 0,
      sl: r.sliding ? 1 : 0, dr: r3(r.drift), hp: r2(r.hopPreload), ht: r2(r.hopT), lfb: r2(r.leanFB),
      spr: r.sprinting ? 1 : 0, stg: r2(r.stagger), sts: r.staggerSide, bs: r.boosting ? 1 : 0,
      pts: r.points - (p.placePts || 0), fin: r.finished ? 1 : 0, ft: r.finished ? r.finishTime : 0,
      tkn: p.tkn.slice(),
    };
  }

  // where a remote rider is now: its last state extrapolated (at most NET_EXTRAP s)
  const tgt = { x: 0, y: 0, z: 0 };
  function remoteTarget(i) {
    const p = P[i], st = p.net;
    const te = Math.min(p.netAge + p.netT, T.NET_EXTRAP);
    tgt.x = st.p[0] + st.v[0] * te; tgt.z = st.p[2] + st.v[2] * te;
    const gy = world.heightAt(tgt.x, tgt.z);
    tgt.y = st.air ? Math.max(gy, st.p[1] + st.v[1] * te - 0.5 * T.G_AIR * te * te) : gy;
    return te;
  }

  function setRemoteState(id, st, ageMs) {
    const i = idx(id);
    if (i < 0 || !R[i].remote || !st || !Array.isArray(st.p) || !Array.isArray(st.v)) return false;
    const r = R[i], p = P[i], prev = p.net;
    if (prev && st.n != null && prev.n != null && st.n <= prev.n) return false; // late or duplicate
    const bx = r.pos.x, by = r.pos.y, bz = r.pos.z;
    p.net = st; p.netAge = Math.max(0, (+ageMs || 0) / 1000); p.netT = 0;
    const respawned = !!prev && prev.cr > 0 && !(st.cr > 0);
    if (prev && !(prev.cr > 0) && st.cr > 0) {
      emit({ type: 'crash', id: r.id, kind: st.ck || 'other', remote: true,
        pos: { x: st.p[0], y: st.p[1], z: st.p[2] }, vel: { x: st.v[0], y: st.v[1], z: st.v[2] }, yaw: st.yw });
    }
    if (respawned) p.invuln = T.INVULN_T;
    remoteTarget(i);
    const err = Math.hypot(bx - tgt.x, bz - tgt.z);
    if (!prev || respawned || err > T.NET_SNAP) { p.ex = p.ey = p.ez = 0; }
    else { p.ex = bx - tgt.x; p.ey = by - tgt.y; p.ez = bz - tgt.z; }
    // pickups this rider took (ids serial * 256 + pickup index)
    if (Array.isArray(st.tkn)) {
      for (const t of st.tkn) {
        if (p.seenTkn.has(t)) continue;
        p.seenTkn.add(t);
        const k = t & 255;
        if (pickups[k]) { pickups[k].taken = true; pickupRespawn[k] = PICKUP_RESPAWN; }
      }
    }
    // a new throw: a visual bottle / can (the hit itself comes from the thrower's outbox)
    if (Array.isArray(st.act) && st.act[2] > p.lastActId) {
      p.lastActId = st.act[2];
      if (st.act[0] === 'throw' && race.phase === 'racing' && prev) {
        const fx = -Math.sin(st.yw), fz = -Math.cos(st.yw);
        const sp = Math.max(0, st.sp) + T.THROW_V, oil = st.lv >= 5;
        race.projectiles.push({
          pos: { x: tgt.x + fx, y: tgt.y + 1.4, z: tgt.z + fz },
          vel: { x: fx * sp, y: 3, z: fz * sp }, kind: oil ? 'oil' : 'bottle', owner: r.id, life: 2.5, visual: true,
        });
        emit({ type: 'throw', id: r.id, kind: oil ? 'oil' : 'bottle', remote: true });
      }
    }
    if (st.fin && !r.finished && race.phase === 'racing') finishRider(i, Math.max(0, +st.ft || race.time));
    if (!prev) { r.pos.x = tgt.x; r.pos.y = tgt.y; r.pos.z = tgt.z; }
    copyNet(i);
    return true;
  }

  function copyNet(i) {
    const r = R[i], p = P[i], st = p.net;
    r.vel.x = st.v[0]; r.vel.y = st.v[1]; r.vel.z = st.v[2];
    r.yaw = +st.yw || 0; r.pitch = +st.pt || 0; r.lean = +st.ln || 0; r.steer = +st.st || 0; r.speed = +st.sp || 0;
    r.air = !!st.air; r.tuck = !!st.tk; r.boosting = !!st.bs;
    r.crashed = st.cr > 0 ? Math.max(0.01, st.cr - p.netT) : 0;
    if (st.lv != null) { r.level = clamp(st.lv | 0, 0, WEAPONS.length - 1); r.item = st.it || WEAPONS[r.level]; }
    r.ammo = st.am | 0;
    const a = st.act;
    if (Array.isArray(a)) {
      if (!r.action || r.action.id !== a[2] || r.action.type !== a[0]) r.action = { type: a[0], t: 0, dir: a[3], id: a[2], weapon: r.item };
      r.action.t = (+a[1] || 0) + p.netT;
    } else r.action = null;
    r.trick = Array.isArray(st.trk) ? { name: st.trk[0], t: (+st.trk[1] || 0) + p.netT } : null;
    r.sliding = !!st.sl; r.drift = +st.dr || 0; r.slide = r.sliding ? 1 : 0;
    r.hopPreload = +st.hp || 0; r.hopT = st.ht == null ? -1 : +st.ht; r.leanFB = +st.lfb || 0;
    r.sprinting = !!st.spr; r.stagger = +st.stg || 0; r.staggerSide = st.sts | 0;
    r.points = (+st.pts || 0) + (P[i].placePts || 0);
  }

  // per step: extrapolate, decay the correction offset, course position, slicks it rides into
  function stepRemote(i, dt) {
    const r = R[i], p = P[i], st = p.net;
    if (p.invuln > 0) p.invuln -= dt;
    if (!st) return;
    p.netT += dt;
    const te = remoteTarget(i);
    const k = Math.exp(-T.NET_SMOOTH * dt);
    p.ex *= k; p.ey *= k; p.ez *= k;
    r.pos.x = tgt.x + p.ex; r.pos.z = tgt.z + p.ez;
    const gy = world.heightAt(r.pos.x, r.pos.z);
    r.pos.y = st.air ? Math.max(gy, tgt.y + p.ey) : gy;
    r.y = r.pos.y - gy;
    copyNet(i);
    if (st.air) r.vel.y = st.v[1] - T.G_AIR * te;
    r.z = r.s = (+st.s || 0) + Math.hypot(st.v[0], st.v[2]) * te;
    r.branch = st.br == null ? null : st.br; p.curBranch = r.branch;
    const c = world.courseAt(r.pos.x, r.pos.z, p.c);
    r.lateral = c.lateral; r.x = c.lateral / (c.halfWidth || 5);
    // a slick of a LOCAL rider: its owner's client (this one) decides the hit
    if (race.phase === 'racing' && !r.finished && r.crashed <= 0 && r.y < 0.25 && race.slicks.length) {
      let inS = null;
      for (const sl of race.slicks) {
        if (sl.visual || sl.owner === r.id) continue;
        if (Math.hypot(r.pos.x - sl.pos.x, r.pos.z - sl.pos.z) < sl.r) { inS = sl; break; }
      }
      if (inS && inS !== p.inSlick && p.invuln <= 0) {
        const oi = idx(inS.owner);
        if (oi >= 0) applyHit(i, oi, 'slick', r.steer >= 0 ? 1 : -1);
      }
      p.inSlick = inS;
    }
  }

  // a hit received from the network on a LOCAL rider: { target, kind (HITS key as in the
  // outbox), weapon, power, from: [x, z], by, seq? } (seq, when given, drops duplicates)
  const seenHits = new Set();
  function applyRemoteHit(h) {
    if (!h || race.phase !== 'racing') return false;
    const vi = idx(h.target);
    if (vi < 0 || R[vi].remote || !HITS[h.kind]) return false;
    if (h.seq != null) { const key = h.by + '|' + h.seq; if (seenHits.has(key)) return false; seenHits.add(key); }
    const v = R[vi];
    if (v.crashed > 0 || v.finished || P[vi].invuln > 0) return false;
    const from = Array.isArray(h.from) && h.from.length >= 2 ? h.from : [v.pos.x - Math.cos(v.yaw), v.pos.z + Math.sin(v.yaw)];
    applyHit(vi, idx(h.by), h.kind, 1, { from, power: h.power, weapon: h.weapon, by: h.by });
    return true;
  }

  // online finish: places by finish time (the owner's clock), place points re-dealt in that
  // order on every client, riders still out are DNF in order of progress
  function endOnline() {
    const fin = [], rest = [];
    for (let i = 0; i < n; i++) (R[i].finished ? fin : rest).push(i);
    fin.sort((a, b) => R[a].finishTime - R[b].finishTime || a - b);
    rest.sort((a, b) => R[b].z - R[a].z || a - b);
    fin.forEach((i, k) => {
      const pp = PLACE_PTS[Math.min(PLACE_PTS.length - 1, k)];
      R[i].points += pp - (P[i].placePts || 0); P[i].placePts = pp; R[i].place = k + 1;
    });
    rest.forEach((i, k) => { R[i].dnf = true; R[i].place = fin.length + k + 1; });
    race.phase = 'finished';
  }

  function results() {
    const list = R.map((r) => ({ id: r.id, name: r.name, place: r.place, time: r.finished ? r.finishTime : null, points: r.points, ...(online ? { dnf: r.dnf, remote: r.remote } : {}) }));
    list.sort((a, b) => a.place - b.place);
    return list;
  }

  return race;
}
