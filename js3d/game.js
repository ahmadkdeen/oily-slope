// Slippery Slope (Oily Party): game loop, chase camera, input and HUD overlay.
// Oily Party entry point: create({ container, players, seed, onFinish }).
import * as THREE from 'three';
import { W, H, CAST } from '../js/palette.js';
import { buildWorld } from './world.js';
import * as castMod from './cast.js';
const { createRider } = castMod;
import { createRace } from './race.js';
import { createHud } from '../js/hud.js';
import { createAudio } from '../js/audio.js';
import { CAST_COLORS } from '../js/riders.js';
import { createMinimap } from './minimap.js';
import { createRaceSync } from './net.js';

// Simple controls (v2.6): six keys. Raw keys are translated into the full RaceInput each step
// by mapKeys(): the same key does the sensible thing for the situation.
//   arrows / WASD  steer; up = pedal (sprints from low speed), down = brake
//                  (down + steer at speed = powerslide); in the air up/down lean the bike
//   Space          hop on the ground (hold to load); in the air a trick, combined with Q / E
//   Q / E          tricks in the air; Q, E, Space and every combination of them is its own trick
//   F              attack, or throw when you carry a throwable
//   Shift          tuck (on the ground)
//   X              hold to look behind
//   (no boost: landing a trick gives a speed kick)
const KEYMAP = {
  ArrowLeft: 'left', ArrowRight: 'right', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'up', ArrowDown: 'down', KeyW: 'up', KeyS: 'down',
  Space: 'action',
  KeyF: 'fire', KeyJ: 'fire',
  KeyQ: 'trickA', KeyE: 'trickB',
  KeyX: 'lookBack',
  ShiftLeft: 'tuck', ShiftRight: 'tuck',
};
const blankKeys = () => ({ left: false, right: false, up: false, down: false, action: false, fire: false, tuck: false, trickA: false, trickB: false, lookBack: false });
const blankInput = () => ({ left: false, right: false, up: false, down: false, tuck: false,
  sprint: false, leanFwd: false, leanBack: false, hop: false, slide: false, bail: false,
  attack: false, throw: false, boost: false, trick1: false, trick2: false, trick3: false });

export const meta = {
  name: 'Slippery Slope',
  hint: () => 'Race down the mountain to the beach! Arrows ride, Space hops and tricks, F attacks',
  bubble: (d) => (d && d.done ? 'Wipeout city!' : 'First one to the sand wins!'),
};

// Chase camera tuning (see CONTRACT3D.md): low and close, lagging a little on turns.
const CAM = { back: 3.9, up: 2.9, lookAhead: 9, lookUp: 0.2, slopeFollow: 0.55, yawLag: 5, posLag: 8, fov: 62 };

export async function create({ container, players, seed = (Date.now() & 0xffff) || 1, onFinish,
  keyTarget = window, pixelScale = 1, quality = 'high', online = null, track = 'coast', graphics = 'auto' }) {
  // --- canvases: WebGL world underneath, 384x216 pixel HUD on top
  container.innerHTML = '';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const glCanvas = document.createElement('canvas');
  const hudCanvas = document.createElement('canvas');
  hudCanvas.width = W; hudCanvas.height = H;
  for (const c of [glCanvas, hudCanvas]) Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  hudCanvas.style.imageRendering = 'pixelated';
  hudCanvas.style.pointerEvents = 'none';
  container.append(glCanvas, hudCanvas);
  const hctx = hudCanvas.getContext('2d');
  let showFps = /[?&]fps\b/.test(location.search); // G toggles the frame-rate readout

  // Graphics level 0..4 (see GFX). 'auto' guesses from the GPU, then the governor adapts it.
  const gfxPref = graphics === 'auto' ? null : GFX_NAMED[graphics];
  let gfx = gfxPref != null ? gfxPref : guessLevel();
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: gfx >= 3, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAM.fov, 16 / 9, 0.1, 2400);

  function resize() {
    const w = container.clientWidth || 1280, h = container.clientHeight || 720;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  // --- world, riders, race
  if (online && online.start.track) track = online.start.track;
  const world = await buildWorld(scene, { seed: online ? online.start.seed : seed, quality, track });
  if (world.configureRenderer) world.configureRenderer(renderer);
  // --- frame-rate governor: drop a level when frames run slow, try a level up when there is headroom
  const gov = { acc: 0, n: 0, slow: 0, good: 0, hold: 2.5, ceiling: 4, ceilingT: 0, fps: 60 };
  function applyGfx(level) {
    gfx = Math.max(0, Math.min(4, level));
    const L = GFX[gfx];
    renderer.setPixelRatio(Math.min(L.dpr, window.devicePixelRatio || 1) / pixelScale);
    resize();
    renderer.shadowMap.enabled = L.shadows !== 'off';
    renderer.shadowMap.type = L.shadows === 'soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    renderer.shadowMap.needsUpdate = true;
    if (world.sun) world.sun.castShadow = L.shadows !== 'off';
    if (world.setDetail) world.setDetail(L.detail);
    gov.hold = 1.5; gov.acc = gov.n = gov.slow = gov.good = 0;
  }
  function governFrame(interval) {
    if (interval > 0.1) return; // tab switch or hitch, not a steady frame rate
    gov.fps += (1 / Math.max(interval, 1e-3) - gov.fps) * 0.05;
    if (gfxPref != null) return;
    if (gov.ceilingT > 0 && (gov.ceilingT -= interval) <= 0) gov.ceiling = 4;
    if (gov.hold > 0) { gov.hold -= interval; return; }
    gov.acc += interval; gov.n++;
    if (gov.acc < 1) return;
    const avg = gov.acc / gov.n; gov.acc = gov.n = 0;
    if (avg > 1 / 48) { gov.slow++; gov.good = 0; } else if (avg < 1 / 57) { gov.good++; gov.slow = 0; } else { gov.slow = gov.good = 0; }
    if (gov.slow >= 2 && gfx > 0) { gov.ceiling = gfx - 1; gov.ceilingT = 90; applyGfx(gfx - 1); }
    else if (gov.good >= 8 && gfx < gov.ceiling && gfx < 4) applyGfx(gfx + 1);
  }
  applyGfx(gfx);

  // Online: roster comes from the host's start record; this page owns its own human, the host
  // also owns the CPUs, everything else is remote (driven by network state).
  if (online) {
    const me = online.lobby.me;
    seed = online.start.seed;
    players = online.start.roster.map((x) => ({ id: 'h-' + x.peer, name: x.rider, human: x.peer === me, remote: x.peer !== me }));
  }
  const cpuRemote = !!online && online.start.roster[0].peer !== online.lobby.me;
  const roster = players.slice(0, 4);
  const used = new Set(roster.map((p) => p.name));
  for (const name of CAST) {
    if (roster.length >= 4) break;
    if (!used.has(name)) { roster.push({ id: 'cpu-' + name, name, human: false, remote: cpuRemote }); used.add(name); }
  }
  const human = roster.find((p) => p.human && !p.remote) || null;
  const race = createRace({ world, riders: roster, seed, holdStart: !!online });
  const models = new Map();
  for (const r of race.riders) {
    const m = createRider(r.name);
    m.object.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    scene.add(m.object);
    models.set(r.id, m);
  }

  // Props: bottles in flight and item crates.
  const bottleGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.3, 8);
  const bottleMat = new THREE.MeshStandardMaterial({ color: 0xffdc24, roughness: 0.2, metalness: 0.1, emissive: 0x332200 });
  const crateGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  const crateTex = makeCrateTexture();
  const crateMats = {};
  for (const [k, col] of Object.entries({ Punch: 0xff4060, Kick: 0x3452b7, Bottle: 0xffdc24, Stick: 0xb04a23, Boost: 0x54ffef })) {
    crateMats[k] = new THREE.MeshStandardMaterial({ color: col, map: crateTex, roughness: 0.6, emissive: col, emissiveIntensity: 0.25 });
  }
  for (const [k, col] of Object.entries({ Combat: 0xff4060, Points: 0x7bea38 })) {
    crateMats[k] = new THREE.MeshStandardMaterial({ color: col, map: crateTex, roughness: 0.6, emissive: col, emissiveIntensity: 0.25 });
  }
  // Oil slicks (v2.8): a puddle decal that follows the ground (a radial grid whose vertices
  // sit on the terrain), glossy black with a rainbow sheen and a bright green rim so it reads on
  // dirt, snow, rock and in shade. Unlit, so the colours hold on any slope or lighting.
  const slickTex = (() => {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    // a lumpy puddle: overlapping blobs, drawn twice (lime rim, then the dark oil inset)
    const blobs = [[64, 64, 40], [44, 56, 24], [86, 52, 22], [70, 88, 24], [42, 82, 18], [92, 80, 17], [60, 36, 18], [30, 66, 13], [100, 64, 12]];
    g.fillStyle = '#7bea38';
    for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + 7, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#0d0b09';
    for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + 1, 0, Math.PI * 2); g.fill(); }
    // rainbow sheen, only on the oil
    g.globalCompositeOperation = 'source-atop';
    const sheen = [['#b04bff', 50, 50, 26], ['#2fd3ff', 78, 70, 22], ['#ffe24a', 58, 82, 16], ['#ff4fa3', 84, 46, 14]];
    for (const [col, x, y, r] of sheen) {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.45; g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 0.9; g.fillStyle = '#ffffff';
    for (const [x, y, rx, ry] of [[52, 46, 9, 3], [80, 62, 6, 2], [62, 80, 4, 1.5]]) { g.beginPath(); g.ellipse(x, y, rx, ry, -0.5, 0, Math.PI * 2); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const slickMat = new THREE.MeshBasicMaterial({ map: slickTex, transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const SLICK_RINGS = 6, SLICK_SEGS = 28;
  function makeSlickGeo() { // centre + rings, UVs over the unit disc; heights are filled per slick
    const nV = 1 + SLICK_RINGS * SLICK_SEGS, pos = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), idx = [];
    uv[0] = 0.5; uv[1] = 0.5;
    for (let k = 1; k <= SLICK_RINGS; k++) for (let s = 0; s < SLICK_SEGS; s++) {
      const v = 1 + (k - 1) * SLICK_SEGS + s, a = (s / SLICK_SEGS) * Math.PI * 2, rr = k / SLICK_RINGS;
      uv[v * 2] = 0.5 + 0.5 * rr * Math.cos(a); uv[v * 2 + 1] = 0.5 + 0.5 * rr * Math.sin(a);
      const s2 = (s + 1) % SLICK_SEGS;
      if (k === 1) idx.push(0, 1 + s2, 1 + s);
      else { const a0 = 1 + (k - 2) * SLICK_SEGS, a1 = 1 + (k - 1) * SLICK_SEGS; idx.push(a0 + s, a0 + s2, a1 + s2, a0 + s, a1 + s2, a1 + s); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }
  function fitSlick(mesh, s) { // drape the grid over the terrain around the slick
    const R = (s.r || 1.5) * 1.15, base = world.heightAt(s.pos.x, s.pos.z), P = mesh.geometry.attributes.position.array, U = mesh.geometry.attributes.uv.array;
    const rot = (((s.pos.x * 12.9898 + s.pos.z * 78.233) % 1) + 1) * Math.PI * 2; // each puddle a different way round
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let v = 0; v < P.length / 3; v++) {
      const ux = (U[v * 2] - 0.5) * 2 * R, uz = (U[v * 2 + 1] - 0.5) * 2 * R;
      const lx = ux * cr - uz * sr, lz = ux * sr + uz * cr;
      P[v * 3] = lx; P[v * 3 + 2] = lz; P[v * 3 + 1] = world.heightAt(s.pos.x + lx, s.pos.z + lz) - base + 0.08;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
    mesh.position.set(s.pos.x, base, s.pos.z);
    mesh.userData.slick = s;
  }
  const propPool = { bottles: [], crates: [], slicks: [] };
  function poolMesh(list, i, make) {
    if (!list[i]) { list[i] = make(); scene.add(list[i]); }
    list[i].visible = true;
    return list[i];
  }

  const hud = createHud();
  const minimap = createMinimap(world, (n) => CAST_COLORS[n] || { main: '#ffffff' });
  const audio = createAudio();

  // --- input
  const input = blankInput();
  let paused = false, done = false, raf = 0, last = performance.now(), t = 0;
  function onKey(e, down) {
    // Never steal keys from text fields (room code etc.), and the demo race behind the menu
    // (no local human) takes no keys at all.
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''))) return;
    if (!human) return;
    if (e.code === 'KeyG' && down) { showFps = !showFps; e.preventDefault(); return; }
    if (e.code === 'KeyP' && down && !online) { paused = !paused; e.preventDefault(); return; }
    if (e.code === 'Enter' && down && race.phase === 'finished') { finish(); e.preventDefault(); return; }
    const k = KEYMAP[e.code];
    if (!k) return;
    keys[k] = down;
    e.preventDefault();
    audio.resume();
  }
  const keys = blankKeys();
  // Translate the six keys into the full RaceInput for this step.
  const km = { wasAir: false, trickArmed: false, prevAction: false, upLock: false, downLock: false };
  function mapKeys() {
    const r = race.riders.find((x) => x.id === human.id);
    if (!r) return;
    Object.assign(input, blankInput());
    const steerKey = keys.left || keys.right;
    input.left = keys.left; input.right = keys.right;
    const v = r.speed || 0;
    // Space pressed while airborne is a trick press until it is let go (even if a hop bounce
    // touches the ground for a moment); pressed on the ground it is a hop.
    if (keys.action && !km.prevAction) km.trickArmed = !!r.air;
    if (!keys.action) km.trickArmed = false;
    km.prevAction = keys.action;
    if (r.air) {
      // Q = Superman, E = Can-Can, Space = No-Hander; Q+E Tail Whip, Space+Q Bar Spin,
      // Space+E Backflip, Space+Q+E 360. The race starts a trick on a fresh press and upgrades
      // to the bigger combo if the other keys follow within a moment. Arrows only lean.
      input.trick1 = keys.trickA; input.trick2 = keys.trickB;
      input.trick3 = keys.action && km.trickArmed;
      // 'up' or 'down' held from the ground (pedalling, braking) does not lean: press it again in the air
      if (!km.wasAir) { km.upLock = keys.up; km.downLock = keys.down; }
      if (!keys.up) km.upLock = false;
      if (!keys.down) km.downLock = false;
      input.leanFwd = keys.up && !km.upLock; input.leanBack = keys.down && !km.downLock;
    } else {
      input.hop = keys.action && !km.trickArmed;
      if (keys.down && steerKey && v > 9) input.slide = true;                    // powerslide
      else if (keys.down) input.down = true;                                      // brake
      else if (keys.tuck) input.tuck = true;                                      // tuck
      else if (keys.up) {
        // pedal; sprint out of the saddle from low speed while stamina lasts
        const canSprint = r.sprinting ? r.stamina > 0.02 : r.stamina > 0.4;
        if (v < 16 && canSprint && !steerKey) input.sprint = true;
        input.up = true;
      }
    }
    // F: throw when carrying a throwable, otherwise swing.
    if (keys.fire) { if (r.level >= 4 && r.ammo > 0) input.throw = true; else input.attack = true; }
    km.wasAir = !!r.air;
  }
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false), blur = () => { Object.assign(keys, blankKeys()); Object.assign(input, blankInput()); };
  keyTarget.addEventListener('keydown', kd);
  keyTarget.addEventListener('keyup', ku);
  window.addEventListener('blur', blur);
  container.addEventListener('pointerdown', () => audio.resume());

  const focus = () => (human ? race.riders.find((r) => r.id === human.id) : race.riders.reduce((a, b) => (b.z > a.z ? b : a)));

  // --- camera state (owned here; never shared with riders)
  const cam = { yaw: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };
  // Camera targets, allocated once and updated in place with .set() every frame.
  const camWant = new THREE.Vector3(), camLook = new THREE.Vector3(), camWipeLook = new THREE.Vector3();
  const tmpN = { x: 0, y: 1, z: 0 };
  function updateCamera(dt) {
    const r = focus();
    // Follow the rider's heading, or the velocity direction when sliding or crashed.
    let yawT = r.yaw;
    const vx = r.vel.x, vz = r.vel.z;
    if (r.crashed > 0 && vx * vx + vz * vz > 1) yawT = Math.atan2(-vx, -vz);
    if (!cam.init) cam.yaw = yawT;
    let dy = yawT - cam.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cam.yaw += dy * (1 - Math.exp(-dt * CAM.yawLag));
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    // During a wipeout follow the tumbling body from a little further back.
    const mdl = models.get(r.id);
    const wiping = !!(mdl && mdl.wipeoutActive && mdl.wipeoutFocus);
    const p = wiping ? mdl.wipeoutFocus : r.pos;
    const back = wiping ? CAM.back * 1.9 : CAM.back, up = wiping ? CAM.up * 1.7 : CAM.up;
    const want = camWant.set(p.x - fx * back, p.y + up, p.z - fz * back);
    // Keep the camera above the ground behind the rider.
    const gy = world.heightAt(want.x, want.z) + 0.6;
    if (want.y < gy) want.y = gy;
    const look = camLook.set(p.x + fx * CAM.lookAhead, p.y + CAM.lookUp, p.z + fz * CAM.lookAhead);
    // Look down the slope, but only partly: the camera pitches less than the trail does, so
    // the ground visibly falls away ahead of the rider (the Downhill Domination look).
    // In the air keep aiming near the rider so big airs stay in frame.
    const ahead = world.heightAt(look.x, look.z);
    const follow = Math.max(ahead + 0.4, p.y - (r.air ? 0.6 : 2.5));
    look.y = Math.min(look.y, look.y + (follow - look.y) * CAM.slopeFollow);
    if (!cam.init) { cam.pos.copy(want); cam.look.copy(look); cam.init = true; }
    // Distance stays locked to the rider (yaw is already smoothed above); only the
    // height and aim ease, so drops and landings give a little camera dip.
    const k = 1 - Math.exp(-dt * (r.air ? CAM.posLag * 1.6 : CAM.posLag));
    if (wiping) { // smooth everything while the body tumbles
      cam.pos.lerp(want, 1 - Math.exp(-dt * 4)); cam.look.lerp(camWipeLook.set(p.x, p.y + 0.4, p.z), 1 - Math.exp(-dt * 6));
      if (cam.pos.y < gy) cam.pos.y = gy;
      camera.position.copy(cam.pos); camera.lookAt(cam.look);
      return;
    }
    cam.pos.x = want.x; cam.pos.z = want.z;
    cam.pos.y += (want.y - cam.pos.y) * k;
    if (cam.pos.y < gy) cam.pos.y = gy;
    // Tunnels and other overhead geometry: keep the camera under the ceiling.
    if (world.ceilingAt) { const ceil = world.ceilingAt(cam.pos.x, cam.pos.z); if (cam.pos.y > ceil - 0.4) cam.pos.y = Math.max(gy, ceil - 0.4); }
    cam.look.x = look.x; cam.look.z = look.z;
    cam.look.y += (look.y - cam.look.y) * k;
    // Look behind (hold X): a camera in front of the rider facing back up the trail. The chase
    // camera keeps updating underneath, so letting go snaps straight back to it.
    if (keys.lookBack && human && r.id === human.id) {
      const lbx = p.x + fx * CAM.back * 1.0, lbz = p.z + fz * CAM.back * 1.0;
      let lby = Math.max(p.y + CAM.up * 1.1, world.heightAt(lbx, lbz) + 0.6);
      if (world.ceilingAt) { const ceil = world.ceilingAt(lbx, lbz); if (lby > ceil - 0.4) lby = Math.max(world.heightAt(lbx, lbz) + 0.6, ceil - 0.4); }
      camera.position.set(lbx, lby, lbz);
      // aim just behind the rider (not at the rising trail), so the rider stays in the lower third
      camera.lookAt(camWipeLook.set(p.x - fx * 6, p.y + 1.0, p.z - fz * 6));
      if (Math.abs(camera.fov - CAM.fov) > 0.05) { camera.fov = CAM.fov; camera.updateProjectionMatrix(); }
      return;
    }
    camera.position.copy(cam.pos);
    // Speed shake: tiny high-frequency jitter on the ground above about 25 m/s.
    const sh = (r.air ? 0 : Math.max(0, r.speed - 25) * 0.0022) + hitFx.shake * 0.35;
    hitFx.shake = Math.max(0, hitFx.shake - dt * 1.6);
    camera.position.x += Math.sin(t * 61 + hitFx.shake * 90) * sh; camera.position.y += Math.sin(t * 47 + 1 + hitFx.shake * 70) * sh;
    camera.lookAt(cam.look);
    // FOV kick with speed sells it.
    const fov = CAM.fov + Math.min(16, Math.max(0, r.speed - 18) * 0.55);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * k; camera.updateProjectionMatrix(); }
  }

  // Crank angle per rider, owned here: riders keep spinning the pedals whenever they roll on
  // the ground (downhill riders pedal out of corners and on every straight), coast with level
  // pedals when tucked, and slow the spin in the air.
  const crank = new Map(race.riders.map((r) => [r.id, Math.random() * Math.PI * 2]));
  function advanceCranks(dt) {
    for (const r of race.riders) {
      let a = crank.get(r.id);
      let rps = 0;
      if (r.crashed > 0) rps = 0;
      else if (r.air) rps = 0.6;
      else if (r.tuck) {
        // Settle the cranks level (3 o'clock) while tucked.
        const target = Math.round(a / Math.PI) * Math.PI;
        a += (target - a) * Math.min(1, dt * 6);
      } else rps = Math.min(2.1, 0.6 + r.speed / 14) * (r.braking ? 0.3 : 1);
      a += rps * Math.PI * 2 * dt;
      crank.set(r.id, a % (Math.PI * 200));
    }
  }

  // Wipeouts: the cast module takes over the model in world space for the tumble.
  const wipeKinds = new Map();
  function handleCrashes(dt) {
    for (const e of race.events || []) {
      if (e.type !== 'crash') continue;
      const r = race.riders.find((x) => x.id === e.id);
      const m = r && models.get(r.id);
      if (!m || !m.wipeout || m.wipeoutActive) continue;
      m.wipeout({ pos: e.pos || r.pos, vel: e.vel || r.vel, yaw: e.yaw ?? r.yaw, kind: e.kind || 'impact' },
        (x, z) => world.heightAt(x, z), (x, z, out) => world.normalAt(x, z, out || {}));
      wipeKinds.set(r.id, e.kind);
    }
    for (const r of race.riders) {
      const m = models.get(r.id);
      if (!m.wipeoutActive) continue;
      m.update(dt);
      if (!(r.crashed > 0)) m.endWipeout();
    }
  }

  function syncModels(dt) {
    for (const r of race.riders) {
      const m = models.get(r.id);
      if (m.wipeoutActive) continue;
      m.object.position.set(r.pos.x, r.pos.y, r.pos.z);
      // r.yaw is the bike heading; in a powerslide it already differs from the velocity.
      m.object.rotation.set(r.pitch || 0, r.yaw, r.lean || 0, 'YXZ');
      const slideDir = r.sliding ? Math.sign(r.drift || r.steer || 0) * Math.min(1, Math.abs(r.drift || 0.4) / 0.6) : 0;
      m.setPose({ speed: r.speed, pedal: crank.get(r.id), steer: r.steer, lean: r.lean, tuck: r.tuck, air: r.air,
        action: r.action, trick: r.trick,
        hop: r.hopPreload || 0, hopT: r.hopT ?? -1, leanFB: r.leanFB || 0, slide: slideDir,
        sprint: !!r.sprinting, stagger: r.stagger || 0, staggerSide: r.staggerSide || 1 }, dt);
    }
    if (bursts) bursts.update(dt);
    // Oil slicks from the Oil Can.
    let si = 0;
    for (const s of race.slicks || []) {
      const m = poolMesh(propPool.slicks, si++, () => {
        const mesh = new THREE.Mesh(makeSlickGeo(), slickMat); mesh.renderOrder = 1; return mesh;
      });
      if (m.userData.slick !== s) fitSlick(m, s);
    }
    for (; si < propPool.slicks.length; si++) propPool.slicks[si].visible = false;
    let i = 0;
    for (const p of race.projectiles) {
      const b = poolMesh(propPool.bottles, i++, () => new THREE.Mesh(bottleGeo, bottleMat));
      b.position.set(p.pos.x, p.pos.y, p.pos.z);
      b.rotation.x += dt * 14;
    }
    for (; i < propPool.bottles.length; i++) propPool.bottles[i].visible = false;
    i = 0;
    for (const p of race.pickups) {
      if (p.taken) continue;
      const c = poolMesh(propPool.crates, i++, () => { const m = new THREE.Mesh(crateGeo, crateMats.Boost); m.castShadow = true; return m; });
      c.material = crateMats[p.kind] || crateMats.Boost;
      c.position.set(p.pos.x, p.pos.y + 0.7 + Math.sin(t * 3 + i) * 0.12, p.pos.z);
      c.rotation.y = t * 1.5 + i;
    }
    for (; i < propPool.crates.length; i++) propPool.crates[i].visible = false;
  }

  // --- combat feedback: hit-stop, camera punch, voxel burst, comic word
  const bursts = castMod.createImpactBurst ? castMod.createImpactBurst(scene) : null;
  const hitFx = { stop: 0, shake: 0, words: [] };
  let sync = null;
  const WORDS = { shove: 'SHOVE!', punch: 'POW!', kick: 'WHACK!', stick: 'CRACK!', bottle: 'SMASH!', oil: 'SPLAT!', slick: 'SLIP!' };
  const WORD_COL = { shove: '#fffdeb', punch: '#ffdc24', kick: '#fe9621', stick: '#ff4060', bottle: '#54ffef', oil: '#7bea38', slick: '#7bea38' };
  function handleHits() {
    const me = human ? human.id : focus().id;
    for (const e of race.events || []) {
      if (e.type !== 'hit') continue;
      const tgt = race.riders.find((x) => x.id === e.target);
      const pos = e.pos || (tgt && { x: tgt.pos.x, y: tgt.pos.y + 1.2, z: tgt.pos.z });
      const power = e.power ?? 0.5;
      const mine = e.id === me || e.target === me;
      if (bursts && pos) bursts.spawn(pos, WORD_COL[e.kind] || '#fffdeb', power);
      if (mine) {
        if (!online) hitFx.stop = Math.max(hitFx.stop, 0.05 + power * 0.05);
        hitFx.shake = Math.max(hitFx.shake, 0.12 + power * 0.25);
      }
      if (pos && (mine || Math.hypot(pos.x - focus().pos.x, pos.z - focus().pos.z) < 25)) {
        hitFx.words.push({ text: WORDS[e.kind] || 'POW!', col: WORD_COL[e.kind] || '#ffdc24', pos: { ...pos }, age: 0, size: 10 + power * 5, taken: e.target === me });
      }
    }
  }
  const projV = new THREE.Vector3();
  function drawWords(ctx, dt) {
    hitFx.words = hitFx.words.filter((w) => (w.age += dt) < 0.9);
    if (hitFx.words.length > 3) hitFx.words.splice(0, hitFx.words.length - 3); // at most 3 on screen
    const placed = wordBoxes; placed.length = 0;
    for (const w of hitFx.words) {
      projV.set(w.pos.x, w.pos.y + 0.6 + w.age * 1.2, w.pos.z).project(camera);
      if (projV.z > 1) continue;
      const x = Math.round((projV.x * 0.5 + 0.5) * W);
      let y = Math.round((-projV.y * 0.5 + 0.5) * H);
      // keep clear of earlier words: step up past any box this one would overlap
      const hw = w.text.length * w.size * 0.3 + 4, hh = w.size * 0.6 + 2;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (const b of placed) if (Math.abs(b.x - x) < b.hw + hw && Math.abs(b.y - y) < b.hh + hh) { y = b.y - b.hh - hh; moved = true; }
        if (!moved) break;
      }
      placed.push({ x, y, hw, hh });
      const pop = w.age < 0.12 ? 1.3 - w.age * 2.5 : 1;
      ctx.save();
      ctx.globalAlpha = w.age > 0.6 ? (0.9 - w.age) / 0.3 : 1;
      ctx.translate(x, y); ctx.rotate(-0.12);
      ctx.font = `${Math.round(w.size * pop)}px "Lilita One", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = '#191535'; ctx.strokeText(w.text, 0, 0);
      ctx.fillStyle = w.col; ctx.fillText(w.text, 0, 0);
      ctx.restore();
    }
  }
  const wordBoxes = [];

  function step(dt) {
    if (hitFx.stop > 0) { hitFx.stop -= dt; updateCamera(dt); return; } // hit-stop: world freezes briefly
    t += dt;
    if (sync) sync.update();
    if (human && !api.directInput) mapKeys();
    race.update(dt, human ? { [human.id]: input } : {});
    handleHits();
    hud.update(dt, race);
    minimap.update(dt, race, human ? human.id : focus().id);
    audio.handle(race.events, human ? human.id : null);
    const me = focus();
    audio.setRide(me.speed, me.air);
    advanceCranks(dt);
    handleCrashes(dt);
    updateCamera(dt);
  }

  function draw(dt) {
    syncModels(dt);
    world.update(dt, t, focus().pos);
    renderer.render(scene, camera);
    hctx.clearRect(0, 0, W, H);
    hctx.imageSmoothingEnabled = false;
    drawSpeedLines(hctx, focus(), t);
    drawWords(hctx, dt);
    hud.draw(hctx, race, human ? human.id : focus().id, t);
    if (race.phase !== 'finished') minimap.draw(hctx, race, human ? human.id : focus().id, t);
    if (showFps) {
      hctx.font = '8px Nunito, sans-serif'; hctx.textAlign = 'left';
      const txt = Math.round(gov.fps) + ' FPS  ' + GFX[gfx].name + (gfxPref != null ? '' : ' (AUTO)');
      hctx.fillStyle = 'rgba(25,21,53,0.7)'; hctx.fillRect(2, H - 12, hctx.measureText(txt).width + 6, 10);
      hctx.fillStyle = '#fffdeb'; hctx.fillText(txt, 5, H - 4);
    }    const wait = sync && sync.waitingText();
    if (wait) {
      hctx.fillStyle = 'rgba(25,21,53,0.6)'; hctx.fillRect(0, H / 2 - 16, W, 32);
      hctx.fillStyle = '#ffdc24'; hctx.font = '14px "Lilita One", sans-serif'; hctx.textAlign = 'center';
      hctx.fillText(wait, W / 2, H / 2 + 5); hctx.fillStyle = '#fffdeb'; hctx.font = '9px Nunito, sans-serif';
      hctx.fillText('ROOM ' + online.lobby.code, W / 2, H / 2 + 14); hctx.textAlign = 'left';
    }
    if (paused) {
      hctx.fillStyle = 'rgba(25,21,53,0.55)'; hctx.fillRect(0, 0, W, H);
      hctx.fillStyle = '#fffdeb'; hctx.font = '24px "Lilita One", sans-serif'; hctx.textAlign = 'center';
      hctx.fillText('PAUSED', W / 2, H / 2); hctx.textAlign = 'left';
    }
  }

  function frame(now) {
    governFrame((now - last) / 1000);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused && !api.frozen) {
      let acc = dt;
      while (acc > 1e-6) { const h = Math.min(acc, 1 / 120); step(h); acc -= h; }
    }
    if (!api.frozen) draw(dt);
    if (race.phase === 'finished' && !human && !done) { done = true; setTimeout(finish, 4000); }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (api.finished) return;
    api.finished = true;
    const results = race.results();
    stop();
    if (onFinish) onFinish(results);
  }

  function stop() {
    cancelAnimationFrame(raf);
    keyTarget.removeEventListener('keydown', kd);
    keyTarget.removeEventListener('keyup', ku);
    window.removeEventListener('blur', blur);
    ro.disconnect();
    audio.mute(true);
  }

  // Test hook: step without requestAnimationFrame, then render one frame.
  function advance(seconds, onStep) {
    if (onStep) api.directInput = true; // test pilots write RaceInput directly
    for (let s = 0; s < seconds; s += 1 / 120) { if (onStep) onStep(race, input); step(1 / 120); }
    const p = paused; paused = false; draw(1 / 60); paused = p;
  }

  const api = { stop, race, world, input, keys, directInput: false, advance, camera, renderer, scene, frozen: false, finished: false,
    get gfx() { return { level: gfx, name: GFX[gfx].name, fps: gov.fps, auto: gfxPref == null }; }, setGfx: applyGfx, _govern: governFrame,
    get paused() { return paused; }, set paused(v) { paused = !!v; } };
  sync = online ? createRaceSync(online.lobby, online.start, api) : null;
  api.sync = sync;
  raf = requestAnimationFrame((n) => { last = n; frame(n); });
  return api;
}

// Pixel speed streaks from the screen edges toward the centre, stronger with speed/boost.
// Graphics levels. dpr caps the device pixel ratio (pixel-art HUD, so a full 2x buys little),
// shadows: soft / hard / off, detail: world.setDetail level (draw distance, LOD, shadow map).
const GFX = [
  { name: 'LOWEST', dpr: 0.6, shadows: 'off', detail: 0 },
  { name: 'LOW', dpr: 0.75, shadows: 'off', detail: 1 },
  { name: 'MEDIUM', dpr: 0.9, shadows: 'hard', detail: 1 },
  { name: 'HIGH', dpr: 1.25, shadows: 'hard', detail: 2 },
  { name: 'ULTRA', dpr: 1.75, shadows: 'soft', detail: 2 },
];
const GFX_NAMED = { lowest: 0, low: 1, medium: 2, high: 3, ultra: 4 };
// Starting guess from the GPU name; the governor corrects it within a few seconds.
export function gpuInfo() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { name: '', software: true, none: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const software = /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(name);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { name, software };
  } catch (e) { return { name: '', software: false }; }
}
function guessLevel() {
  const g = gpuInfo();
  if (g.software) return 0;
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[2-9]|apple m1 (pro|max|ultra)/i.test(g.name)) return 4;
  if (/apple|arc|radeon/i.test(g.name)) return 3;
  if (/intel|uhd|iris|mali|adreno|powervr|vega/i.test(g.name)) return 2;
  return 3;
}

const STREAKS = Array.from({ length: 28 }, (_, i) => ({ a: (i / 28) * Math.PI * 2 + (i % 3) * 0.07, ph: (i * 0.618) % 1, len: 18 + (i * 7) % 22 }));
function drawSpeedLines(ctx, r, t) {
  const v = r.speed || 0;
  const k = Math.min(1, Math.max(0, (v - 27) / 14)) + (r.boosting ? 0.35 : 0);
  if (k <= 0 || r.crashed > 0) return;
  ctx.save();
  ctx.fillStyle = `rgba(255,253,235,${Math.min(0.55, 0.18 + k * 0.32)})`;
  const cx = W / 2, cy = H * 0.46;
  for (const s of STREAKS) {
    const ph = (s.ph + t * (1.6 + k * 1.6)) % 1;
    const dist = 150 - ph * 70;            // streaks move outward from 80 to 150 px
    const len = s.len * (0.6 + k * 0.7);
    const dx = Math.cos(s.a), dy = Math.sin(s.a) * 0.62;
    for (let d = 0; d < len; d += 2) {
      const x = Math.round(cx + dx * (dist + d)), y = Math.round(cy + dy * (dist + d));
      if (x < 0 || y < 0 || x >= W || y >= H) break;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.restore();
}

function makeCrateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = '#191535'; x.lineWidth = 6; x.strokeRect(3, 3, 58, 58);
  x.fillStyle = '#191535'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('?', 32, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
