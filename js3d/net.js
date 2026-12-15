// Slippery Slope online play: lobby + race sync over the claude.ai `room` capability.
// Presence only (viewers may not emit topics): every page publishes its own state and reads
// everyone else's. On localhost (no claude runtime) a BroadcastChannel shim with the same
// shape lets two tabs of one browser play each other for testing.

const PREFIX = 'ss-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

// ---- transport ---------------------------------------------------------------------------

let roomPromise = null;
/** Resolves the room namespace, a local shim, or null (online play unavailable). */
export function getRoom() {
  if (roomPromise) return roomPromise;
  roomPromise = (async () => {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (window.claude && typeof window.claude.use === 'function') {
      const r = await Promise.race([
        window.claude.use('room').catch(() => null),
        new Promise((res) => setTimeout(() => res(null), 15000)),
      ]);
      if (r) return r;
    }
    if (local && /[?&]net=local\b/.test(location.search) && 'BroadcastChannel' in window) return createShim();
    try { return await createPeerRoom(); } catch (e) { console.warn('p2p unavailable', e); }
    return local && 'BroadcastChannel' in window ? createShim() : null;
  })();
  return roomPromise;
}

// ---- peer-to-peer rooms (any web host) ----------------------------------------------------
// Same shape as the room capability: join(name) -> {presence, peers, onPeers, leave}.
// Star network over WebRTC data channels (PeerJS; its public server only introduces browsers).
// The first browser to claim the id `slipperyslope-<room>` is the relay: it forwards every
// player's presence to everyone else. If the relay leaves, the others race to claim the id.
const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm';
async function createPeerRoom() {
  const mod = await import(PEERJS_URL);
  const Peer = mod.Peer || mod.default;
  if (!Peer) throw new Error('PeerJS failed to load');
  const myKey = Math.random().toString(36).slice(2, 10); // stable identity across relay changes

  function join(name) {
    const hubId = 'slipperyslope-v1-' + name.replace(/[^a-z0-9-]/gi, '');
    const r = { mine: {}, others: new Map(), listeners: new Set(), dirty: true, snap: [], closed: false };
    let peer = null, hubConn = null, isHub = false;
    const clients = new Map(); // hub only: conn.peer -> conn
    const keyOf = new Map();   // hub only: conn.peer -> player key
    let connected = false;
    const connListeners = new Set();
    const setConnected = (v) => { if (connected !== v) { connected = v; for (const fn of connListeners) fn(v); } };

    const upsert = (key, presence) => {
      if (key === myKey) return;
      const json = JSON.stringify(presence);
      const prev = r.others.get(key);
      r.others.set(key, { presence, json, seen: Date.now(), updatedAt: prev && prev.json === json ? prev.updatedAt : Date.now() });
      r.dirty = true;
    };
    const drop = (key) => { if (r.others.delete(key)) r.dirty = true; };
    const sendAll = (msg, except) => { for (const [id, c] of clients) if (id !== except && c.open) try { c.send(msg); } catch (e) {} };

    function onMessage(m, conn) {
      if (!m || typeof m !== 'object') return;
      if (isHub) {
        if (m.t === 'p' && typeof m.key === 'string') {
          keyOf.set(conn.peer, m.key);
          upsert(m.key, m.presence || {});
          sendAll({ t: 'p', key: m.key, presence: m.presence || {} }, conn.peer);
        }
      } else {
        if (m.t === 'p') upsert(m.key, m.presence || {});
        else if (m.t === 'bye') drop(m.key);
        else if (m.t === 'all') { for (const x of m.list || []) upsert(x.key, x.presence || {}); }
      }
    }

    function becomeHub(p) {
      isHub = true; peer = p; setConnected(true);
      p.on('connection', (conn) => {
        conn.on('open', () => {
          clients.set(conn.peer, conn);
          const list = [{ key: myKey, presence: r.mine }, ...[...r.others].map(([key, v]) => ({ key, presence: v.presence }))];
          try { conn.send({ t: 'all', list }); } catch (e) {}
        });
        conn.on('data', (m) => onMessage(m, conn));
        const gone = () => {
          clients.delete(conn.peer);
          const key = keyOf.get(conn.peer); keyOf.delete(conn.peer);
          if (key) { drop(key); sendAll({ t: 'bye', key }); }
        };
        conn.on('close', gone); conn.on('error', gone);
      });
      p.on('disconnected', () => { if (!r.closed) try { p.reconnect(); } catch (e) {} });
    }

    function becomeClient(p) {
      isHub = false; peer = p;
      const conn = p.connect(hubId, { reliable: true, serialization: 'json' });
      hubConn = conn;
      let opened = false;
      const t = setTimeout(() => { if (!opened) retry(); }, 8000);
      conn.on('open', () => { opened = true; clearTimeout(t); setConnected(true); send(); });
      conn.on('data', (m) => onMessage(m, conn));
      const lost = () => { clearTimeout(t); if (hubConn === conn) { hubConn = null; setConnected(false); retry(); } };
      conn.on('close', lost); conn.on('error', lost);
      p.on('error', (e) => { if (e && e.type === 'peer-unavailable') lost(); });
    }

    let attempt = 0, retryTimer = null;
    function retry() {
      if (r.closed || retryTimer) return;
      try { if (peer) peer.destroy(); } catch (e) {}
      peer = null; hubConn = null; clients.clear(); keyOf.clear();
      // everyone but me is unknown until the new relay answers
      r.others.clear(); r.dirty = true;
      retryTimer = setTimeout(() => { retryTimer = null; connect(); }, 300 + Math.random() * 900 + Math.min(4000, attempt * 500));
    }
    function connect() {
      if (r.closed) return;
      attempt++;
      const p = new Peer(hubId, { debug: 0 });
      let settled = false;
      p.on('open', () => { settled = true; attempt = 0; becomeHub(p); });
      p.on('error', (e) => {
        if (settled) return;
        settled = true;
        try { p.destroy(); } catch (x) {}
        if (e && e.type === 'unavailable-id') {
          const c = new Peer({ debug: 0 });
          c.on('open', () => becomeClient(c));
          c.on('error', (err) => { if (err && err.type !== 'peer-unavailable' && !hubConn) retry(); });
        } else retry();
      });
    }
    connect();

    // presence out: throttled, plus a heartbeat so a restarted relay relearns everyone
    let pending = false;
    function send() {
      if (isHub) sendAll({ t: 'p', key: myKey, presence: r.mine });
      else if (hubConn && hubConn.open) try { hubConn.send({ t: 'p', key: myKey, presence: r.mine }); } catch (e) {}
    }
    const beat = setInterval(send, 1000);
    const tick = setInterval(() => {
      if (!r.dirty) return;
      r.dirty = false;
      const now = Date.now();
      r.snap = Object.freeze([
        { peer: myKey, isMe: true, sameTab: true, kind: 'viewer', guest: false, by: null, presence: r.mine, updatedAt: now },
        ...[...r.others].map(([peerKey, v]) => ({ peer: peerKey, isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null, presence: v.presence, updatedAt: v.updatedAt })),
      ]);
      for (const fn of r.listeners) fn({ peers: r.snap, joined: [], left: [], updated: [] });
    }, 33);
    function leave() {
      r.closed = true;
      clearInterval(beat); clearInterval(tick); clearTimeout(retryTimer);
      try { if (!isHub && hubConn && hubConn.open) hubConn.send({ t: 'p', key: myKey, presence: {} }); } catch (e) {}
      try { if (peer) peer.destroy(); } catch (e) {}
      return Promise.resolve();
    }
    addEventListener('pagehide', leave);

    return Promise.resolve({
      name,
      presence(patch) {
        const next = { ...r.mine };
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete next[k]; else next[k] = v; }
        r.mine = next; r.dirty = true;
        if (!pending) { pending = true; setTimeout(() => { pending = false; send(); }, 33); }
        return Promise.resolve();
      },
      peers: () => r.snap,
      onPeers(fn) { r.listeners.add(fn); setTimeout(() => fn({ peers: r.snap, joined: r.snap, left: [], updated: [] }), 0); return () => r.listeners.delete(fn); },
      connected: () => connected,
      onConnection(fn) { connListeners.add(fn); setTimeout(() => fn(connected), 0); return () => connListeners.delete(fn); },
      leave,
      get relay() { return isHub; },
    });
  }
  return { p2p: true, join };
}

// Same-browser stand-in for the room capability: join(name) -> {presence, peers, onPeers, leave}.
function createShim() {
  const me = Math.random().toString(36).slice(2, 10);
  const bc = new BroadcastChannel('slippery-slope-net');
  const rooms = new Map();
  bc.onmessage = (e) => {
    const m = e.data;
    const r = rooms.get(m.room);
    if (!r || m.peer === me) return;
    if (m.type === 'bye') { r.others.delete(m.peer); r.dirty = true; return; }
    const prev = r.others.get(m.peer);
    r.others.set(m.peer, { presence: m.presence, seen: Date.now(), updatedAt: prev && prev.json === m.json ? prev.updatedAt : Date.now(), json: m.json });
    r.dirty = true;
  };
  function join(name) {
    const r = { name, mine: {}, others: new Map(), listeners: new Set(), dirty: true, snap: [] };
    rooms.set(name, r);
    const send = () => { const json = JSON.stringify(r.mine); bc.postMessage({ type: 'p', room: name, peer: me, presence: r.mine, json }); };
    const beat = setInterval(send, 500);
    const tick = setInterval(() => {
      const now = Date.now();
      for (const [k, v] of r.others) if (now - v.seen > 3000) { r.others.delete(k); r.dirty = true; }
      if (!r.dirty) return;
      r.dirty = false;
      r.snap = Object.freeze([
        { peer: me, isMe: true, sameTab: true, kind: 'viewer', guest: false, by: null, presence: r.mine, updatedAt: now },
        ...[...r.others].map(([peer, v]) => ({ peer, isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null, presence: v.presence, updatedAt: v.updatedAt })),
      ]);
      for (const fn of r.listeners) fn({ peers: r.snap, joined: [], left: [], updated: [] });
    }, 33);
    let pending = false;
    return Promise.resolve({
      name,
      presence(patch) {
        const next = { ...r.mine };
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete next[k]; else next[k] = v; }
        r.mine = next; r.dirty = true;
        if (!pending) { pending = true; setTimeout(() => { pending = false; send(); }, 33); }
        return Promise.resolve();
      },
      peers: () => r.snap,
      onPeers(fn) { r.listeners.add(fn); setTimeout(() => fn({ peers: r.snap, joined: r.snap, left: [], updated: [] }), 0); return () => r.listeners.delete(fn); },
      connected: () => true,
      onConnection(fn) { setTimeout(() => fn(true), 0); return () => {}; },
      leave() { clearInterval(beat); clearInterval(tick); bc.postMessage({ type: 'bye', room: name, peer: me }); rooms.delete(name); return Promise.resolve(); },
    });
  }
  addEventListener('pagehide', () => { for (const name of rooms.keys()) bc.postMessage({ type: 'bye', room: name, peer: me }); });
  return { shim: true, join };
}

// ---- lobby -------------------------------------------------------------------------------

/**
 * Join lobby `code`. Returns a lobby object:
 *   me, code, players(), host(), isHost(), setRider(name), start(seed), onChange(fn), leave(),
 *   room (the named room, used by the race sync below).
 */
export async function joinLobby(code, rider) {
  const room = await getRoom();
  if (!room) throw new Error('Online play is not available here.');
  const named = await room.join(PREFIX + code.toLowerCase());
  const since = Date.now();
  const listeners = new Set();
  let mePeer = null;
  await named.presence({ app: 'slippery-slope', v: 1, rider, since });

  const players = () => named.peers()
    .filter((p) => p.presence && p.presence.app === 'slippery-slope')
    .map((p) => ({ peer: p.peer, me: p.isMe && p.sameTab, rider: String(p.presence.rider || ''), since: Number(p.presence.since) || 0,
      start: p.presence.start || null, guest: p.guest, p }))
    .sort((a, b) => a.since - b.since || (a.peer < b.peer ? -1 : 1));
  const host = () => players()[0] || null;
  const lobby = {
    code, room: named,
    get me() { if (!mePeer) { const m = players().find((p) => p.me); mePeer = m && m.peer; } return mePeer; },
    players, host,
    isHost: () => { const h = host(); return !!h && h.me; },
    setRider: (name) => named.presence({ rider: name }),
    setTrack: (id) => named.presence({ track: id }),
    track: () => { const h = host(); return (h && h.p.presence.track) || 'coast'; },
    start(seed, track = 'coast') {
      const roster = players().slice(0, 4).map((p) => ({ peer: p.peer, rider: p.rider }));
      const start = { nonce: Math.random().toString(36).slice(2, 8), seed, roster, track };
      named.presence({ start, go: null, st: null, cpu: null, hits: null, loaded: null, fin: null });
      return start;
    },
    clearStart: () => named.presence({ start: null, go: null, st: null, cpu: null, hits: null, loaded: null, fin: null }),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    leave: () => named.leave(),
  };
  named.onPeers(() => { for (const fn of listeners) fn(lobby); });
  return lobby;
}

// ---- race sync ---------------------------------------------------------------------------

/**
 * Drives one networked race. `game` is the object from game.js create(); `start` is the host's
 * start record; ids: humans are 'h-'+peer, CPUs 'cpu-'+name.
 * Call sync.update() every simulation step (it throttles itself).
 */
export function createRaceSync(lobby, start, game) {
  const room = lobby.room, me = lobby.me;
  const isHost = start.roster[0] && start.roster[0].peer === me;
  const myId = 'h-' + me;
  const race = game.race;
  const cpuIds = race.riders.filter((r) => String(r.id).startsWith('cpu-')).map((r) => r.id);
  const seenHit = new Map();
  let lastSend = 0, went = false;
  const t0 = performance.now();
  room.presence({ loaded: start.nonce });

  function send(now) {
    const st = race.netState(myId);
    const patch = { st, hits: (race.outbox || []).slice(-16), fin: st && st.fin ? 1 : 0 };
    if (isHost) {
      const cpu = {};
      for (const id of cpuIds) cpu[id] = race.netState(id);
      patch.cpu = cpu;
    }
    room.presence(patch);
    lastSend = now;
  }

  function receive() {
    const peers = room.peers();
    const now = Date.now();
    for (const p of peers) {
      if (p.isMe) continue;
      const pr = p.presence || {};
      if (pr.app !== 'slippery-slope') continue;
      const inRace = start.roster.some((x) => x.peer === p.peer);
      if (!inRace) continue;
      const age = Math.max(0, now - (p.updatedAt || now));
      if (pr.st && pr.loaded === start.nonce) race.setRemoteState('h-' + p.peer, pr.st, age);
      if (!isHost && pr.cpu && p.peer === start.roster[0].peer) {
        for (const id of cpuIds) if (pr.cpu[id]) race.setRemoteState(id, pr.cpu[id], age);
      }
      // Hits aimed at riders this page owns.
      const last = seenHit.get(p.peer) ?? -1;
      let max = last;
      for (const h of Array.isArray(pr.hits) ? pr.hits : []) {
        if (!h || typeof h.seq !== 'number' || h.seq <= last) continue;
        max = Math.max(max, h.seq);
        const mine = h.target === myId || (isHost && cpuIds.includes(h.target));
        if (mine) race.applyRemoteHit(h);
      }
      seenHit.set(p.peer, max);
    }
    // Start: host says go once everyone has loaded (or 10 s passed); others follow the host.
    if (!went) {
      const loaded = start.roster.every((x) => peers.some((p) => p.peer === x.peer && p.presence && p.presence.loaded === start.nonce));
      const waited = performance.now() - t0 > 10000;
      if (isHost && (loaded || waited)) { room.presence({ go: start.nonce }); go(); }
      if (!isHost) {
        const h = peers.find((p) => p.peer === start.roster[0].peer);
        if ((h && h.presence && h.presence.go === start.nonce) || performance.now() - t0 > 14000) go();
      }
    }
  }
  function go() { if (went) return; went = true; race.go(); }

  return {
    isHost, myId,
    update() {
      receive();
      const now = performance.now();
      if (now - lastSend > 50) send(now);
    },
    waitingText() {
      if (went) return null;
      const peers = room.peers();
      const n = start.roster.filter((x) => peers.some((p) => p.peer === x.peer && p.presence && p.presence.loaded === start.nonce)).length;
      return `WAITING FOR RIDERS ${n}/${start.roster.length}`;
    },
  };
}
