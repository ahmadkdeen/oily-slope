// Downhill Dynasty synthesized audio. Owner: hud agent.
// createAudio() -> { resume(), handle(events, humanId?), setRide(speed, air), mute(bool), play(name) }
// Pure WebAudio, no files. Every method is safe to call when WebAudio is missing or suspended.

const MAX_VOICES = 12;

// Player sound settings, shared by every audio instance and saved between visits.
// setVolume(0..1), setMuted(bool), toggleMuted(), getSound() -> { volume, muted }, onSound(fn)
const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
// Kept on globalThis so two copies of this module (e.g. audio.js and audio.js?v=...) share one setting.
const shared = globalThis.__ssSound || (globalThis.__ssSound = {
  sound: {
    volume: (() => { const v = parseFloat(store && store.getItem('ss-vol')); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8; })(),
    muted: !!(store && store.getItem('ss-mute') === '1'),
  },
  instances: new Set(),
  listeners: new Set(),
});
const { sound, instances, listeners } = shared;
function soundChanged() {
  try { if (store) { store.setItem('ss-vol', String(sound.volume)); store.setItem('ss-mute', sound.muted ? '1' : '0'); } } catch (e) { /* ignore */ }
  for (const a of instances) a._applyLevel();
  for (const fn of listeners) { try { fn(getSound()); } catch (e) { /* ignore */ } }
}
export function getSound() { return { volume: sound.volume, muted: sound.muted }; }
export function setVolume(v) { sound.volume = Math.min(1, Math.max(0, +v || 0)); if (sound.volume > 0 && sound.muted) sound.muted = false; soundChanged(); }
export function setMuted(b) { sound.muted = !!b; soundChanged(); }
export function toggleMuted() { setMuted(!sound.muted); return sound.muted; }
export function onSound(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function createAudio() {
  let ac = null;
  let master = null, sfxBus = null, rideBus = null;
  let noiseBuf = null;
  let muted = false;
  let voices = 0;
  let ride = null; // { wind, windFilter, rumble, rumbleFilter }
  let failed = false;
  const lastPlay = new Map(); // per-sound rate limiting
  let quiet = null; // shared gain for other riders' sounds
  let out = null;

  // 0.8 was the old fixed master level; the player's volume scales it (squared, so the slider feels even)
  const level = () => (muted || sound.muted ? 0 : 0.8 * sound.volume * sound.volume);
  function ensure() {
    if (ac || failed) return !!ac;
    try {
      const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!C) { failed = true; return false; }
      ac = new C();
      master = ac.createGain();
      master.gain.value = level();
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6;
      comp.attack.value = 0.003; comp.release.value = 0.2;
      master.connect(comp); comp.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
      rideBus = ac.createGain(); rideBus.gain.value = 1; rideBus.connect(master);
      // 2 s of white noise, shared by every noisy sound.
      const len = Math.floor(ac.sampleRate * 2);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) {
      failed = true; ac = null;
      return false;
    }
  }
  const live = () => ac && ac.state === 'running';

  function startRide() {
    if (ride || !ac) return;
    try {
      const wind = ac.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
      const windFilter = ac.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.7;
      const windGain = ac.createGain(); windGain.gain.value = 0;
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(rideBus);
      const rumble = ac.createBufferSource(); rumble.buffer = noiseBuf; rumble.loop = true; rumble.loopStart = 0.5; rumble.playbackRate.value = 0.6;
      const rumbleFilter = ac.createBiquadFilter(); rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.value = 160; rumbleFilter.Q.value = 2.5;
      const rumbleGain = ac.createGain(); rumbleGain.gain.value = 0;
      // slow wobble so the tyre noise feels like it is rolling over ground
      const lfo = ac.createOscillator(); lfo.frequency.value = 7;
      const lfoAmt = ac.createGain(); lfoAmt.gain.value = 0;
      lfo.connect(lfoAmt); lfoAmt.connect(rumbleGain.gain);
      rumble.connect(rumbleFilter); rumbleFilter.connect(rumbleGain); rumbleGain.connect(rideBus);
      wind.start(); rumble.start(0, 0.5); lfo.start();
      ride = { windGain, windFilter, rumbleGain, rumbleFilter, lfo, lfoAmt };
    } catch (e) { ride = null; }
  }

  // ------------------------------------------------------------------ building blocks
  function voice(dur) {
    if (!live() || voices >= MAX_VOICES) return false;
    voices++;
    setTimeout(() => { voices = Math.max(0, voices - 1); }, Math.ceil((dur + 0.05) * 1000));
    return true;
  }
  function env(g, t0, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }
  function tone({ type = 'square', f0 = 440, f1 = null, t = 0, a = 0.005, d = 0.15, vol = 0.2, out: o2 = null }) {
    const t0 = ac.currentTime + t;
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + a + d);
    const g = ac.createGain(); env(g, t0, a, vol, d);
    o.connect(g); g.connect(o2 || out || sfxBus);
    o.start(t0); o.stop(t0 + a + d + 0.02);
  }
  function noise({ type = 'bandpass', f0 = 1000, f1 = null, q = 1, t = 0, a = 0.003, d = 0.1, vol = 0.3, rate = 1 }) {
    const t0 = ac.currentTime + t;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = rate;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + a + d);
    const g = ac.createGain(); env(g, t0, a, vol, d);
    s.connect(f); f.connect(g); g.connect(out || sfxBus);
    s.start(t0, Math.random() * 1.5); s.stop(t0 + a + d + 0.02);
  }

  // ------------------------------------------------------------------ sounds
  const SFX = {
    beep: () => voice(0.2) && tone({ type: 'square', f0: 660, d: 0.16, vol: 0.18 }),
    go: () => { if (!voice(0.5)) return; tone({ type: 'square', f0: 1320, d: 0.45, vol: 0.2 }); tone({ type: 'triangle', f0: 660, d: 0.45, vol: 0.15 }); },
    jump: () => voice(0.35) && noise({ type: 'bandpass', f0: 400, f1: 2400, q: 1.2, a: 0.08, d: 0.25, vol: 0.9 }),
    land: () => { if (!voice(0.3)) return; tone({ type: 'sine', f0: 140, f1: 40, d: 0.2, vol: 0.55 }); noise({ type: 'lowpass', f0: 600, f1: 150, d: 0.12, vol: 0.35 }); },
    punch: () => { if (!voice(0.25)) return; noise({ type: 'bandpass', f0: 1400, f1: 500, q: 1.5, d: 0.08, vol: 0.6 }); tone({ type: 'triangle', f0: 320, f1: 70, d: 0.12, vol: 0.5 }); },
    kick: () => { if (!voice(0.3)) return; noise({ type: 'bandpass', f0: 900, f1: 260, q: 1.2, d: 0.11, vol: 0.6 }); tone({ type: 'sine', f0: 220, f1: 45, d: 0.18, vol: 0.6 }); tone({ type: 'square', f0: 90, f1: 50, d: 0.06, vol: 0.12 }); },
    stick: () => { if (!voice(0.25)) return; noise({ type: 'highpass', f0: 2500, d: 0.04, vol: 0.4 }); tone({ type: 'square', f0: 520, f1: 180, d: 0.08, vol: 0.2 }); tone({ type: 'sine', f0: 180, f1: 60, d: 0.12, vol: 0.4 }); },
    smash: () => {
      if (!voice(0.6)) return;
      noise({ type: 'highpass', f0: 3000, d: 0.25, vol: 0.45 });
      noise({ type: 'bandpass', f0: 5200, q: 3, d: 0.4, vol: 0.3 });
      for (let i = 0; i < 6; i++) tone({ type: 'sine', f0: 2200 + Math.random() * 3200, t: 0.02 + Math.random() * 0.25, a: 0.002, d: 0.08 + Math.random() * 0.1, vol: 0.08 });
    },
    throw: () => voice(0.25) && noise({ type: 'bandpass', f0: 900, f1: 2500, q: 2, a: 0.03, d: 0.15, vol: 0.8 }),
    pickup: () => { if (!voice(0.4)) return; [988, 1319, 1976].forEach((f, i) => tone({ type: 'triangle', f0: f, t: i * 0.06, d: 0.14, vol: 0.18 })); },
    boost: () => { if (!voice(0.7)) return; noise({ type: 'bandpass', f0: 300, f1: 3500, q: 1.5, a: 0.05, d: 0.55, vol: 0.8 }); tone({ type: 'sawtooth', f0: 110, f1: 440, a: 0.03, d: 0.5, vol: 0.13 }); },
    crash: () => {
      if (!voice(0.9)) return;
      tone({ type: 'sine', f0: 120, f1: 35, d: 0.35, vol: 0.6 });
      for (let i = 0; i < 7; i++) noise({ type: 'bandpass', f0: 600 + Math.random() * 3500, q: 4, t: i * 0.06 + Math.random() * 0.04, d: 0.07, vol: 0.35 });
      tone({ type: 'square', f0: 700, f1: 200, t: 0.1, d: 0.25, vol: 0.06 });
    },
    cheer: () => {
      if (!voice(2.6)) return;
      const t0 = ac.currentTime;
      const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.3); g.gain.setValueAtTime(0.35, t0 + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);
      const lfo = ac.createOscillator(); lfo.frequency.value = 9; const la = ac.createGain(); la.gain.value = 0.12;
      lfo.connect(la); la.connect(g.gain);
      s.connect(f); f.connect(g); g.connect(out || sfxBus);
      s.start(t0); s.stop(t0 + 2.5); lfo.start(t0); lfo.stop(t0 + 2.5);
      // whistles
      tone({ type: 'sine', f0: 1800, f1: 2600, t: 0.2, a: 0.02, d: 0.35, vol: 0.08 });
      tone({ type: 'sine', f0: 2400, f1: 1500, t: 0.7, a: 0.02, d: 0.4, vol: 0.07 });
      [523, 659, 784, 1047].forEach((fq, i) => tone({ type: 'square', f0: fq, t: i * 0.09, d: 0.16, vol: 0.07 }));
    },
    trick: () => { if (!voice(0.5)) return; [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f0: f, t: i * 0.055, d: i === 3 ? 0.25 : 0.08, vol: 0.12 })); },
    pts: () => voice(0.15) && tone({ type: 'triangle', f0: 1568, f1: 2093, d: 0.08, vol: 0.1 }),
    ouch: () => { if (!voice(0.3)) return; tone({ type: 'square', f0: 300, f1: 120, d: 0.2, vol: 0.12 }); noise({ type: 'bandpass', f0: 800, d: 0.06, vol: 0.4 }); },
  };

  function play(name, vol = 1) {
    if (!ac || !live() || muted) return; // context is only created by resume() (user gesture)
    const fn = SFX[name];
    if (!fn) return;
    const now = ac.currentTime;
    if (now - (lastPlay.get(name) || -1) < 0.05) return; // de-dupe same-frame repeats
    lastPlay.set(name, now);
    try {
      if (vol !== 1) { if (!quiet) { quiet = ac.createGain(); quiet.connect(sfxBus); } quiet.gain.value = vol; out = quiet; }
      fn();
      out = null;
    } catch (e) { out = null; /* never throw from audio */ }
  }

  const api = {
    resume() {
      if (!ensure()) return;
      try {
        const p = ac.resume && ac.resume();
        if (p && p.then) p.then(startRide).catch(() => {});
        else startRide();
        if (ac.state === 'running') startRide();
      } catch (e) { /* ignore */ }
    },
    // humanId (optional extension): events by other riders play quieter, and their
    // trick/pickup/pts sounds are skipped.
    handle(events, humanId) {
      if (!events || !events.length || !ac || !live() || muted) return;
      for (const ev of events) {
        if (!ev) continue;
        const mine = humanId == null || ev.id === humanId || ev.by === humanId;
        const v = mine ? 1 : 0.4;
        switch (ev.type) {
          case 'beep': play('beep'); break;
          case 'go': play('go'); break;
          case 'jump': if (mine) play('jump'); break;
          case 'land': play('land', v); break;
          case 'hit': {
            const k = String(ev.kind || '').toLowerCase();
            const pw = 0.6 + 0.6 * (ev.power ?? 0.5);
            play(k === 'bottle' || k === 'oil' ? 'smash' : k === 'stick' ? 'stick' : k === 'punch' || k === 'shove' ? 'punch' : 'kick', v * pw);
            if (humanId != null && (ev.target ?? ev.id) === humanId) play('ouch');
            break;
          }
          case 'throw': play('throw', v); break;
          case 'pickup': if (mine) play('pickup'); break;
          case 'boost': case 'trickBoost': play('boost', v); break;
          case 'crash': play('crash', v); break;
          case 'trick': if (mine) play('trick'); break;
          case 'pts': if (mine) play('pts'); break;
          case 'finish': if (mine) play('cheer'); break;
          default: break;
        }
      }
    },
    setRide(speed, air) {
      if (!ride || !ac) return;
      try {
        const s = Math.max(0, Math.min(1, (speed || 0) / 38));
        const t = ac.currentTime;
        const windV = muted ? 0 : (0.02 + 0.16 * s * s) * (air ? 0.35 : 1);
        const rumV = muted || air ? 0 : 0.03 + 0.18 * s;
        ride.windGain.gain.setTargetAtTime(windV, t, 0.08);
        ride.windFilter.frequency.setTargetAtTime(500 + 1800 * s, t, 0.1);
        ride.rumbleGain.gain.setTargetAtTime(rumV, t, air ? 0.03 : 0.08);
        ride.lfoAmt.gain.setTargetAtTime(rumV * 0.35, t, 0.1);
        ride.lfo.frequency.setTargetAtTime(4 + 14 * s, t, 0.1);
        ride.rumbleFilter.frequency.setTargetAtTime(110 + 200 * s, t, 0.1);
      } catch (e) { /* ignore */ }
    },
    mute(b) { // this instance only (used when a race is torn down); the player's mute is setMuted()
      muted = !!b;
      if (muted) instances.delete(api); else instances.add(api);
      api._applyLevel();
    },
    _applyLevel() {
      if (master && ac) { try { master.gain.setTargetAtTime(level(), ac.currentTime, 0.02); } catch (e) { /* ignore */ } }
    },
    play, // extra: play a named sfx directly (test page buttons)
    get state() { return ac ? ac.state : failed ? 'unavailable' : 'idle'; },
    get voices() { return voices; },
    get riding() { return !!ride; },
  };
  instances.add(api);
  return api;
}
