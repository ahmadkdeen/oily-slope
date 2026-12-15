// Downhill Dynasty HUD (Oily Party style). Owner: hud agent.
// createHud() -> { update(dt, race), draw(ctx, race, humanId, t) }
// Everything is drawn at 384x216 with crisp, thresholded pixel text and cached sprites.

import { W, H, PAL, FONT_PIXEL, FONT_DISPLAY, MPS_TO_MPH } from './palette.js';

// ---------------------------------------------------------------------------
// Optional riders.js (portraits + name colours). Loaded lazily; HUD works without it.
let portraitFn = null;
let castColors = null;
import('./riders.js')
  .then((m) => {
    if (typeof m.drawPortrait === 'function') portraitFn = m.drawPortrait;
    if (m.CAST_COLORS && typeof m.CAST_COLORS === 'object') castColors = m.CAST_COLORS;
  })
  .catch(() => { /* riders.js missing or broken: fallback portraits */ });

const FALLBACK_COLORS = {
  Boozer: { main: '#fe9621', accent: '#ffdb8d' },
  Mack: { main: '#ff4060', accent: '#fffdeb' },
  Rio: { main: '#9064de', accent: '#54ffef' },
  Hank: { main: '#e0a800', accent: '#b04a23' },
  Duke: { main: '#3452b7', accent: '#54ffef' },
  Lou: { main: '#16a162', accent: '#fffdeb' },
};
function colorsFor(name) {
  const c = (castColors && castColors[name]) || FALLBACK_COLORS[name];
  return c && c.main ? c : { main: PAL.violet, accent: PAL.cream };
}

// ---------------------------------------------------------------------------
// Crisp text: render with the canvas font, threshold alpha to hard pixels, then
// add an ink outline + drop shadow by dilation. Cached per string/style.
const mcan = document.createElement('canvas');
mcan.width = mcan.height = 8;
const mctx = mcan.getContext('2d');
const metricsCache = new Map();
const textCache = new Map();
const fontOk = new Map();

function fontStr(font, size) { return `${size}px "${font}", "Trebuchet MS", sans-serif`; }
function fontReady(font) {
  if (fontOk.get(font)) return true;
  let ok = true;
  try { ok = !document.fonts || document.fonts.check(`12px "${font}"`); } catch (e) { ok = true; }
  if (ok) fontOk.set(font, true);
  return ok;
}
if (typeof document !== 'undefined' && document.fonts) {
  const flush = () => { textCache.clear(); metricsCache.clear(); fontOk.clear(); };
  try { document.fonts.addEventListener('loadingdone', flush); document.fonts.ready.then(flush); } catch (e) { /* ignore */ }
}

function metrics(font, size) {
  const k = font + '|' + size;
  let m = metricsCache.get(k);
  if (m) return m;
  mctx.font = fontStr(font, size);
  const a = mctx.measureText('H08');
  const d = mctx.measureText('gjpqy');
  m = { asc: Math.ceil(a.actualBoundingBoxAscent || size * 0.7), desc: Math.ceil(d.actualBoundingBoxDescent || size * 0.2) };
  if (fontReady(font)) metricsCache.set(k, m);
  return m;
}

function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
}
function tinted(src, color) {
  const c = newCanvas(src.width, src.height);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// Chunky 5x7 bitmap font for small HUD text (names, gaps, captions): always pixel-exact.
// Use font: PX with size 7 (1x) or 14 (2x).
const PX = 'px5x7';
const PXG = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###', J: '..###|...#.|...#.|...#.|#..#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '.#.|##.|.#.|.#.|.#.|.#.|###',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....', '-': '...|...|...|###|...|...|...',
  ':': '.|.|#|.|.|#|.', '.': '.|.|.|.|.|.|#', '!': '#|#|#|#|#|.|#', "'": '#|#|.|.|.|.|.',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..', '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#', m: '.....|.....|####.|#.#.#|#.#.#|#.#.#|#.#.#',
  s: '.....|.....|.####|#....|.###.|....#|####.', '*': '.....|#.#.#|.###.|#####|.###.|#.#.#|.....',
  ',': '.|.|.|.|.|#|#',
};
const PXR = {};
for (const k in PXG) PXR[k] = PXG[k].split('|');
function pxGlyph(ch) { return PXR[ch] || PXR[ch.toUpperCase()] || null; }
function pxWidth(str) {
  let w = 0;
  for (const ch of str) { const g = pxGlyph(ch); w += (g ? g[0].length : 3) + 1; }
  return Math.max(1, w - 1);
}
function pxDraw(g, str, x, y, sc) {
  for (const ch of str) {
    const gl = pxGlyph(ch);
    if (!gl) { x += 4 * sc; continue; }
    for (let r = 0; r < gl.length; r++) for (let c = 0; c < gl[r].length; c++) if (gl[r][c] === '#') g.fillRect(x + c * sc, y + r * sc, sc, sc);
    x += (gl[0].length + 1) * sc;
  }
}

// o: { font, size, fill, fill2 (lower half colour), outline (null for none), ow, shadow, shadowColor, ls }
function textSprite(str, o) {
  const font = o.font || FONT_PIXEL;
  const size = Math.max(4, Math.round(o.size || 16));
  const fill = o.fill || PAL.cream;
  const fill2 = o.fill2 || '';
  const ol = o.outline === undefined ? PAL.ink : o.outline;
  const ow = ol ? (o.ow === undefined ? 1 : o.ow) : 0;
  const sh = o.shadow || 0;
  const shc = o.shadowColor || PAL.ink;
  const ls = o.ls || 0;
  const key = `${str}|${font}|${size}|${fill}|${fill2}|${ol}|${ow}|${sh}|${shc}|${ls}`;
  let s = textCache.get(key);
  if (s) return s;

  const isPx = font === PX;
  const pxs = isPx ? Math.max(1, Math.round(size / 7)) : 1;
  const m = isPx ? { asc: 7 * pxs, desc: 0 } : metrics(font, size);
  let tw;
  if (isPx) tw = pxWidth(str) * pxs;
  else {
    mctx.font = fontStr(font, size);
    if ('letterSpacing' in mctx) mctx.letterSpacing = ls + 'px';
    const meas = mctx.measureText(str);
    tw = Math.max(1, Math.ceil(meas.width - ls));
    if ('letterSpacing' in mctx) mctx.letterSpacing = '0px';
  }
  const pad = ow + 2;
  const w = tw + pad * 2;
  const h = m.asc + m.desc + pad * 2 + sh;

  const mask = newCanvas(w, h);
  const g = mask.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  if (isPx) {
    pxDraw(g, str, pad, pad, pxs);
  } else {
    g.font = fontStr(font, size);
    if ('letterSpacing' in g) g.letterSpacing = ls + 'px';
    g.textBaseline = 'alphabetic';
    g.fillText(str, pad, pad + m.asc);
    const id = g.getImageData(0, 0, w, h);
    const px = id.data;
    for (let i = 3; i < px.length; i += 4) {
      const a = px[i] >= 120 ? 255 : 0;
      px[i - 3] = px[i - 2] = px[i - 1] = 255;
      px[i] = a;
    }
    g.putImageData(id, 0, 0);
  }

  const out = newCanvas(w, h);
  const og = out.getContext('2d');
  let dil = null;
  if (ol && ow > 0) {
    dil = newCanvas(w, h);
    const dg = dil.getContext('2d');
    for (let dy = -ow; dy <= ow; dy++) {
      for (let dx = -ow; dx <= ow; dx++) {
        if (ow >= 2 && Math.abs(dx) === ow && Math.abs(dy) === ow) continue;
        dg.drawImage(mask, dx, dy);
      }
    }
  }
  const body = dil || mask;
  if (sh) og.drawImage(tinted(body, shc), 0, sh);
  if (dil) og.drawImage(tinted(dil, ol), 0, 0);
  og.drawImage(tinted(mask, fill), 0, 0);
  if (fill2) {
    const split = pad + Math.round(m.asc * 0.55);
    og.save();
    og.beginPath(); og.rect(0, split, w, h - split); og.clip();
    og.drawImage(tinted(mask, fill2), 0, 0);
    og.restore();
  }
  s = { c: out, pad, w: tw, asc: m.asc };
  if (fontReady(font)) {
    if (textCache.size > 700) textCache.clear();
    textCache.set(key, s);
  }
  return s;
}

// Draw text with its cap-top at y. align: 'left' | 'center' | 'right'. Returns width.
function text(ctx, str, x, y, o = {}) {
  const s = textSprite(String(str), o);
  let ax = x;
  if (o.align === 'center') ax = x - s.w / 2;
  else if (o.align === 'right') ax = x - s.w;
  ctx.drawImage(s.c, Math.round(ax) - s.pad, Math.round(y) - s.pad);
  return s.w;
}
function textW(str, o) { return textSprite(String(str), o).w; }
function capH(o) { if (o.font === PX) return 7 * Math.max(1, Math.round(o.size / 7)); return metrics(o.font || FONT_PIXEL, Math.round(o.size || 16)).asc; }

// ---------------------------------------------------------------------------
// Tiny 3x5 LCD font (bike computer digits, micro labels). Always crisp.
const TINY = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
  '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010',
  '8': '111101111101111', '9': '111101111001111', '-': '000000111000000', '+': '000010111010000',
  A: '010101111101101', B: '110101110101110', C: '111100100100111', D: '110101101101110',
  E: '111100110100111', F: '111100110100100', G: '111100101101111', H: '101101111101101',
  I: '111010010010111', J: '001001001101111', V: '101101101101010', Z: '111001010100111', K: '101101110101101', L: '100100100100111', M: '101111111101101',
  N: '110101101101101', O: '111101101101111', P: '110101110100100', R: '110101110101101',
  S: '111100111001111', T: '111010010010010', U: '101101101101111', W: '101101111111101',
  Y: '101101010010010', X: '101101010101101', Q: '111101101111001', '/': '001001010100100',
  '!': '010010010000010', '?': '111001011000010', '<': '001010100010001', '>': '100010001010100',
};
function tinyW(str, sc = 1) {
  let w = 0;
  for (const ch of str) w += (ch === ':' || ch === '.' || ch === ' ' ? (ch === ' ' ? 2 : 1) : 3) + 1;
  return Math.max(0, w - 1) * sc;
}
function tiny(ctx, str, x, y, color, sc = 1) {
  ctx.fillStyle = color;
  let cx = Math.round(x);
  y = Math.round(y);
  for (const ch of String(str).toUpperCase()) {
    if (ch === ' ') { cx += 3 * sc; continue; }
    if (ch === ':') { ctx.fillRect(cx, y + sc, sc, sc); ctx.fillRect(cx, y + 3 * sc, sc, sc); cx += 2 * sc; continue; }
    if (ch === '.') { ctx.fillRect(cx, y + 4 * sc, sc, sc); cx += 2 * sc; continue; }
    const g = TINY[ch];
    if (g) {
      for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(cx + (i % 3) * sc, y + ((i / 3) | 0) * sc, sc, sc);
    }
    cx += 4 * sc;
  }
  return cx - x;
}

// 7-segment digits for the speedo. Segment box: width dw, height dh, thickness th.
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function seg7(ctx, d, x, y, dw, dh, th, on, off) {
  const mid = Math.floor((dh - th) / 2);
  const rects = {
    a: [1, 0, dw - 2, th], d: [1, dh - th, dw - 2, th], g: [1, mid, dw - 2, th],
    f: [0, 1, th, mid], b: [dw - th, 1, th, mid],
    e: [0, mid + th - 1, th, dh - mid - th], c: [dw - th, mid + th - 1, th, dh - mid - th],
  };
  const lit = SEG[d] || '';
  for (const k of 'abcdefg') {
    const r = rects[k];
    const isOn = lit.includes(k);
    if (!isOn && !off) continue;
    ctx.fillStyle = isOn ? on : off;
    ctx.fillRect(x + r[0], y + r[1], r[2], r[3]);
  }
}

// ---------------------------------------------------------------------------
// Crisp rounded panels made from rects.
const CORNERS = { 0: [], 1: [1], 2: [2, 1], 3: [3, 1, 1], 4: [4, 2, 1, 1], 5: [5, 3, 2, 1, 1], 6: [6, 4, 2, 1, 1, 1] };
function rr(ctx, x, y, w, h, r, color) {
  if (w <= 0 || h <= 0) return;
  x = Math.round(x); y = Math.round(y);
  const c = CORNERS[Math.min(6, Math.max(0, r))];
  const n = Math.min(c.length, Math.floor(h / 2));
  ctx.fillStyle = color;
  ctx.fillRect(x, y + n, w, h - 2 * n);
  for (let i = 0; i < n; i++) {
    const k = c[i];
    ctx.fillRect(x + k, y + i, w - 2 * k, 1);
    ctx.fillRect(x + k, y + h - 1 - i, w - 2 * k, 1);
  }
}
function panel(ctx, x, y, w, h, o = {}) {
  const r = o.r === undefined ? 4 : o.r;
  const ow = o.ow === undefined ? 1 : o.ow;
  const sh = o.shadow === undefined ? 2 : o.shadow;
  if (sh) rr(ctx, x, y + sh, w, h, r, o.shadowColor || PAL.ink);
  rr(ctx, x, y, w, h, r, o.outline || PAL.ink);
  rr(ctx, x + ow, y + ow, w - 2 * ow, h - 2 * ow, Math.max(0, r - ow), o.fill || PAL.cream);
}

// ---------------------------------------------------------------------------
// Pixel icons (12x12). k ink, others from the map.
const ICON_ROWS = {
  Punch: [
    '............',
    '..kkkkkkkk..',
    '.kHHkHHkHHk.',
    '.kHHkHHkHHkk',
    '.kYHkYHkYHkk',
    '.kkkkkkkkkYk',
    'kHHHHHHkHYYk',
    'kHHHHHHkYYYk',
    'kYHHHHHHYYk.',
    '.kYYYYYYYk..',
    '..kkkkkkkk..',
    '............',
  ],
  Kick: [
    '............',
    '...kkkk.....',
    '..kppppk....',
    '..kpWWpk....',
    '..kppppkkk..',
    '..kpWkWkppk.',
    '.kppWkWkpppk',
    'kppppppppppk',
    'kpppppppppQk',
    'kWWWWWWWWWWk',
    '.kkkkkkkkkk.',
    '............',
  ],
  Bottle: [
    '....kkkk....',
    '...kqrrqk...',
    '...kkkkkk...',
    '....kYYk....',
    '...kYYYYk...',
    '..kYYHYYYk..',
    '.kYWHYYYYOk.',
    '.kYWYqqYYOk.',
    '.kYYYqqYYOk.',
    '.kYYYYYYYOk.',
    '.kOYYYYYOOk.',
    '..kkkkkkkk..',
  ],
  Stick: [
    '.........kk.',
    '........kbbk',
    '.......kbBk.',
    '......kbBk..',
    '..kk.kbBk...',
    '..kbkbBk....',
    '...kbBk.....',
    '..kbBk......',
    '.kbBk.......',
    'kbBk........',
    'kBk.........',
    '.k..........',
  ],
  // v2.8: Oil Can, a green oiler can with a spout and an oil-drop label
  'Oil Can': [
    '........kk..',
    '.......kWWk.',
    '......kWWk..',
    '..kkkkkWk...',
    '.kDDDDDDDk..',
    '.kGLGGGGDk..',
    '.kGLkkkGDk..',
    '.kGLkYkGDk..',
    '.kGLkkkGDk..',
    '.kGGGGGGDk..',
    '.kDDDDDDDk..',
    '..kkkkkkk...',
  ],
  Boost: [
    '......kkk...',
    '.....kYYk...',
    '....kYYk....',
    '...kYYk.....',
    '..kYYYkkkk..',
    '.kYYYYYYYk..',
    '.kkkkYYYk...',
    '....kYYk....',
    '...kYYk.....',
    '...kYk......',
    '..kYk.......',
    '..kk........',
  ],
};
const ICON_MAP = {
  k: PAL.ink, H: '#ffdb8d', Y: '#ffb541', O: '#ff7c23', W: '#ffffff', p: PAL.pink, Q: PAL.magenta,
  q: PAL.magenta, r: PAL.pink, b: '#8f4a23', B: '#c97a3a',
};
// Bottle uses oil yellow: remap Y/H for bottle so it reads as oil, not skin.
const BOTTLE_MAP = { ...ICON_MAP, Y: PAL.yellow, H: PAL.paleYellow, O: PAL.orange };
const BOOST_MAP = { ...ICON_MAP, Y: PAL.yellow };
const OIL_MAP = { ...ICON_MAP, G: '#7bea38', L: '#c8ff9a', D: '#3c8f2a', W: '#d9d9d9', Y: '#1a1208' };
const iconCache = new Map();
function icon(name) {
  let c = iconCache.get(name);
  if (c) return c;
  const rows = ICON_ROWS[name];
  if (!rows) return null;
  const map = name === 'Bottle' ? BOTTLE_MAP : name === 'Boost' ? BOOST_MAP : name === 'Oil Can' ? OIL_MAP : ICON_MAP;
  c = newCanvas(12, 12);
  const g = c.getContext('2d');
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = map[row[x]];
      if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); }
    }
  });
  iconCache.set(name, c);
  return c;
}

// Comic burst star behind hit words / GO!, thresholded so it stays crisp.
const burstCache = new Map();
function burst(rx, ry, spikes, fill, seed) {
  const key = `${rx}|${ry}|${spikes}|${fill}|${seed}`;
  let c = burstCache.get(key);
  if (c) return c;
  const w = rx * 2 + 6, h = ry * 2 + 8;
  const shape = newCanvas(w, h);
  const g = shape.getContext('2d', { willReadFrequently: true });
  g.beginPath();
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const k = i % 2 === 0 ? 1 - rnd() * 0.12 : 0.62 + rnd() * 0.1;
    const px = w / 2 + Math.cos(a) * rx * k, py = (h - 2) / 2 + Math.sin(a) * ry * k;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = '#fff';
  g.fill();
  const id = g.getImageData(0, 0, w, h);
  for (let i = 3; i < id.data.length; i += 4) id.data[i] = id.data[i] >= 128 ? 255 : 0;
  g.putImageData(id, 0, 0);
  c = newCanvas(w, h);
  const cg = c.getContext('2d');
  for (let dy = -1; dy <= 3; dy++) for (let dx = -1; dx <= 1; dx++) cg.drawImage(shape, dx, dy);
  const ink = tinted(c, PAL.ink);
  cg.clearRect(0, 0, w, h);
  cg.drawImage(ink, 0, 0);
  cg.drawImage(tinted(shape, fill), 0, 0);
  if (burstCache.size > 80) burstCache.clear();
  burstCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------------------
// Helpers
const ORD = (n) => (n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH');
function fmtTime(s, tenths = true) {
  if (!(s >= 0) || !isFinite(s)) s = 0;
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  const ss = String(Math.floor(sec)).padStart(2, '0');
  return tenths ? `${String(m).padStart(2, '0')}:${ss}.${Math.floor((sec % 1) * 10)}` : `${m}:${ss}`;
}
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 0.3;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

function drawPortraitSafe(ctx, name, x, y, size) {
  if (portraitFn) {
    try { portraitFn(ctx, name, x, y, size); return; } catch (e) { portraitFn = null; console.warn('hud: drawPortrait failed, using fallback', e); }
  }
  // Fallback: coloured disc with initial.
  const col = colorsFor(name);
  rr(ctx, x, y, size, size, Math.min(4, size >> 2), PAL.ink);
  rr(ctx, x + 1, y + 1, size - 2, size - 2, Math.min(3, (size >> 2) - 1), col.main);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + 2, y + 2, size - 5, 1);
  const ch = (name || '?')[0].toUpperCase();
  const sc = size >= 15 ? 2 : 1;
  tiny(ctx, ch, x + Math.floor((size - 3 * sc) / 2), y + Math.floor((size - 5 * sc) / 2), PAL.cream, sc);
}

function keycap(ctx, label, x, y) {
  const w = Math.max(9, tinyW(label) + 6);
  rr(ctx, x, y + 1, w, 10, 2, PAL.ink);
  rr(ctx, x, y, w, 10, 2, PAL.ink);
  rr(ctx, x + 1, y + 1, w - 2, 8, 1, PAL.cream);
  ctx.fillStyle = '#d9d3b0';
  ctx.fillRect(x + 1, y + 8, w - 2, 1);
  tiny(ctx, label, x + Math.round((w - tinyW(label)) / 2), y + 2, PAL.ink);
  return w;
}

// ---------------------------------------------------------------------------
export function createHud(opts = {}) {
  let clock = 0;
  let lastPhase = null;
  let focusId = null;
  let combo = 0;
  let hintStart = 0;
  let goT = -99;
  let finishT = -99, finishPlace = 0;
  let resultsT = -99;
  let flashT = -99;
  let shakeT = -99;
  let placeT = -99, lastPlace = 0;
  let trick = null; // { name, sub, t }
  const popups = [];   // { kind, text, sub, x, y, t, life, color, icon }
  const rowY = new Map();

  function focusRider(race, humanId) {
    const rs = race.riders || [];
    let me = rs.find((r) => r.id === humanId);
    if (!me) me = rs.find((r) => r.human);
    if (!me) me = rs.find((r) => r.place === 1) || rs[0];
    return me || null;
  }

  // v2.8 layout: each kind of message has its own row band and stacks inside it, so nothing
  // is drawn on top of anything else: points 20..50, headline (trick banner / WIPEOUT) 58..84,
  // combat callout (minimap.js) 94..118, small toasts (OUCH, SPEED KICK, pickups) right of centre from 116 down.
  const LANE = { pts: { y0: 24, dy: 13, max: 3 }, toast: { y0: 124, dy: 16, max: 3 } };
  // toasts sit right of centre: the middle is where your rider and the hit words over them are
  const TOAST_X = Math.round(W / 2 + 92);
  const laneOf = (p) => (p.kind === 'pts' ? 'pts' : p.kind === 'word' || p.kind === 'pickup' ? 'toast' : null);
  function add(p) {
    p.lane = laneOf(p);
    if (p.lane) { // drop the oldest of that lane beyond its max
      const same = popups.filter((q) => q.lane === p.lane && clock - q.t < q.life);
      if (same.length >= LANE[p.lane].max) popups.splice(popups.indexOf(same[0]), 1);
    }
    popups.push({ t: clock, ...p }); if (popups.length > 14) popups.shift();
  }

  function onEvent(ev, race) {
    const me = focusId;
    const mine = me == null || ev.id === me;
    switch (ev.type) {
      case 'go': goT = clock; break;
      case 'pts':
        if (!mine || !ev.amount) break;
        {
          const n = popups.filter((p) => p.kind === 'pts' && clock - p.t < 0.15).length;
          add({ kind: 'pts', text: `+${ev.amount} PTS`, sub: ev.text && !trick ? String(ev.text).toUpperCase() : '', x: W / 2, y: 0, life: 1.4 }); void n;
        }
        break;
      case 'trick':
        if (!mine) break;
        combo++;
        trick = { name: String(ev.name || 'TRICK').toUpperCase() + '!', sub: combo > 1 ? `COMBO x${combo}` : '', t: clock, combo };
        break;
      case 'land':
        if (ev.id === me) {
          if (combo > 1 && ev.clean) add({ kind: 'word', text: 'NAILED IT!', x: TOAST_X, y: 0, life: 1.0, color: PAL.lime, size: 12 });
          combo = 0;
        }
        break;
      case 'crash':
        if (ev.id === me) {
          combo = 0; trick = null; shakeT = clock;
          add({ kind: 'big', text: 'WIPEOUT!', x: W / 2, y: 58, life: 1.7, color: PAL.pink, color2: PAL.magenta });
        }
        break;
      case 'hit': {
        // v2.3: ev.id / ev.by = attacker, ev.target = victim. The hit word is drawn in world
        // space by game.js, so the HUD only flashes when the human is the one hit.
        const victimId = ev.target ?? ev.id;
        if (victimId === me && me != null && ev.by !== me) {
          flashT = clock;
          add({ kind: 'word', text: 'OUCH!', x: TOAST_X, y: 0, life: 0.8, color: PAL.pink, size: 12 });
        }
        break;
      }
      case 'pickup':
        if (!mine) break;
        add({ kind: 'pickup', text: `GOT ${String(ev.kind || '').toUpperCase()}`, icon: ev.kind, x: TOAST_X, y: 0, life: 1.4 });
        break;
      case 'trickBoost':
        if (!mine) break;
        add({ kind: 'word', text: 'SPEED KICK!', x: TOAST_X, y: 0, life: 0.8, color: PAL.aqua, size: 12 });
        break;
      case 'finish':
        if (ev.id === me) { finishT = clock; finishPlace = ev.place || 0; }
        break;
      default: break;
    }
  }

  function update(dt, race) {
    if (!race) return;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    clock += dt;
    if (focusId == null) { const h = (race.riders || []).find((r) => r.human); if (h) focusId = h.id; }
    const phase = race.phase;
    if (phase !== lastPhase) {
      if (phase === 'countdown') {
        popups.length = 0; trick = null; combo = 0; hintStart = clock; finishT = -99; resultsT = -99; goT = -99; rowY.clear();
      }
      if (phase === 'racing' && lastPhase === 'countdown') goT = clock;
      if (phase === 'racing' && lastPhase == null) hintStart = clock - (race.time || 0);
      if (phase === 'finished') resultsT = clock;
      lastPhase = phase;
    }
    const evs = race.events || [];
    for (let i = 0; i < evs.length; i++) { const ev = evs[i]; if (ev && ev.type) onEvent(ev, race); }
    for (let i = popups.length - 1; i >= 0; i--) if (clock - popups[i].t > popups[i].life) popups.splice(i, 1);
    if (trick && clock - trick.t > 1.8) trick = null;
    // smooth standings rows
    const rs = race.riders || [];
    const k = Math.min(1, dt * 10);
    for (const r of rs) {
      const target = (clamp(r.place || 1, 1, 8) - 1) * 15;
      const cur = rowY.has(r.id) ? rowY.get(r.id) : target;
      rowY.set(r.id, Math.abs(target - cur) < 0.5 ? target : cur + (target - cur) * k);
    }
  }

  // ------------------------------------------------------------------ draw parts
  function drawStandings(ctx, race, me) {
    const rs = (race.riders || []).slice().sort((a, b) => (a.place || 9) - (b.place || 9));
    if (!rs.length) return;
    const finishZ = opts.finishZ || race.finishZ || (race.track && race.track.finishZ) || 0;
    const rowH = 15, x0 = 3, y0 = 3, w = 110, h = rs.length * rowH + 5;
    panel(ctx, x0, y0, w, h, { r: 4 });
    const leader = rs[0];
    for (const r of rs) {
      const ry = y0 + 3 + Math.round(rowY.has(r.id) ? rowY.get(r.id) : ((r.place || 1) - 1) * rowH);
      const isMe = me && r.id === me.id;
      if (isMe) {
        rr(ctx, x0 + 2, ry - 1, w - 4, rowH, 3, PAL.yellow);
        ctx.fillStyle = PAL.paleYellow; ctx.fillRect(x0 + 4, ry - 1, w - 8, 1);
      }
      // place badge
      const pc = r.place === 1 ? PAL.yellow : PAL.cream;
      rr(ctx, x0 + 4, ry, 11, 13, 2, PAL.ink);
      text(ctx, String(r.place || '-'), x0 + 10, ry + 3, { font: PX, size: 7, fill: pc, outline: null, align: 'center' });
      // portrait
      drawPortraitSafe(ctx, r.name, x0 + 17, ry, 13);
      // name tag pill (fixed width so the gap column lines up)
      const col = colorsFor(r.name);
      const nm = String(r.name || '?').toUpperCase();
      const light = lum(col.main) > 0.55;
      rr(ctx, x0 + 32, ry + 1, 41, 11, 3, PAL.ink);
      rr(ctx, x0 + 33, ry + 2, 39, 9, 2, col.main);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x0 + 35, ry + 2, 35, 1);
      text(ctx, nm, x0 + 52, ry + 3, { font: PX, size: 7, fill: light ? PAL.ink : PAL.cream, outline: null, align: 'center' });
      // gap
      let gap;
      if (r === leader) gap = r.finished ? fmtTime(r.finishTime || 0, true).replace(/^0/, '') : 'LEAD';
      else if (r.finished && leader.finished) gap = '+' + Math.max(0, (r.finishTime || 0) - (leader.finishTime || 0)).toFixed(1) + 's';
      else {
        const lz = leader.finished && finishZ ? finishZ : leader.z;
        gap = '+' + Math.max(0, Math.round((lz || 0) - (r.z || 0))) + 'm';
      }
      text(ctx, gap, x0 + w - 5, ry + 3, { font: PX, size: 7, fill: isMe ? PAL.ink : PAL.purple, outline: null, align: 'right' });
      if (r.crashed > 0) tiny(ctx, 'X', x0 + 28, ry + 8, PAL.pink);
    }
  }

  function drawPosition(ctx, race, me) {
    const place = me.place || 1;
    if (place !== lastPlace) { if (lastPlace) placeT = clock; lastPlace = place; }
    const a = clock - placeT;
    const pop = a < 0.45 ? 1 + 0.35 * Math.exp(-a * 7) * Math.cos(a * 22) : 1;
    const size = Math.round(46 * pop);
    const baseY = H - 52;
    const ch = capH({ font: FONT_DISPLAY, size });
    const y = baseY + (capH({ font: FONT_DISPLAY, size: 46 }) - ch);
    const nw = text(ctx, String(place), 8, y, { font: FONT_DISPLAY, size, fill: PAL.yellow, fill2: PAL.orange, ow: 2, shadow: 2, shadowColor: PAL.magenta });
    text(ctx, ORD(place), 8 + nw + 3, baseY + 1, { font: FONT_DISPLAY, size: 18, fill: PAL.cream, ow: 2, shadow: 1, shadowColor: PAL.magenta });
    const n = (race.riders || []).length || 4;
    text(ctx, '/' + n, 8 + nw + 5, baseY + 20, { font: PX, size: 7, fill: PAL.cream, ow: 1 });
    // points pill
    const pts = `${Math.round(me.points || 0)} PTS`;
    const pw = textW(pts, { font: PX, size: 7, fill: PAL.ink, outline: null });
    rr(ctx, 5, H - 15, pw + 10, 13, 3, PAL.ink);
    rr(ctx, 6, H - 14, pw + 8, 10, 2, PAL.cream);
    text(ctx, pts, 11, H - 12, { font: PX, size: 7, fill: PAL.magenta, outline: null });
  }

  function drawComputer(ctx, race, me, t) {
    const finishZ = opts.finishZ || race.finishZ || (race.track && race.track.finishZ) || 0;
    const dw = 84, dh = 52;
    const dx = W - dw - 4, dy = H - dh - 6;
    // strap behind
    rr(ctx, dx + 10, dy + dh - 2, dw - 20, 6, 1, PAL.ink);
    ctx.fillStyle = '#3a3156'; ctx.fillRect(dx + 11, dy + dh - 1, dw - 22, 4);
    // body
    panel(ctx, dx, dy, dw, dh, { r: 6, fill: PAL.pink, shadow: 2 });
    ctx.fillStyle = '#ff91ba'; ctx.fillRect(dx + 5, dy + 2, dw - 10, 1); ctx.fillRect(dx + 2, dy + 5, 1, dh - 12);
    ctx.fillStyle = PAL.magenta; ctx.fillRect(dx + 5, dy + dh - 3, dw - 10, 1); ctx.fillRect(dx + dw - 3, dy + 5, 1, dh - 12);
    // side buttons
    rr(ctx, dx - 2, dy + 12, 3, 7, 1, PAL.ink); rr(ctx, dx + dw - 1, dy + 12, 3, 7, 1, PAL.ink);
    // LCD
    const sx = dx + 5, sy = dy + 5, sw = dw - 10, sh = 36;
    rr(ctx, sx - 1, sy - 1, sw + 2, sh + 2, 2, PAL.ink);
    ctx.fillStyle = '#b6d98a'; ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = '#9cc273'; ctx.fillRect(sx, sy, sw, 1); ctx.fillRect(sx, sy, 1, sh);
    const ON = '#1d2b18', OFF = '#a5c97c';
    // speed (big 7 seg)
    const mph = Math.max(0, Math.round((me.speed || 0) * MPS_TO_MPH));
    const digits = String(Math.min(999, mph)).padStart(2, ' ');
    const dW = 10, dH = 19, gap = 3;
    let px = sx + sw - 18 - (digits.length * (dW + gap) - gap);
    for (const d of digits) { seg7(ctx, d === ' ' ? -1 : d, px, sy + 3, dW, dH, 2, ON, OFF); px += dW + gap; }
    tiny(ctx, 'MPH', sx + sw - 15, sy + 4, ON);
    // speed tick bar under MPH label
    const frac = clamp((me.speed || 0) / 38, 0, 1);
    for (let i = 0; i < 5; i++) { ctx.fillStyle = frac * 5 > i + 0.2 ? ON : OFF; ctx.fillRect(sx + sw - 15 + i * 3, sy + 20 - i * 2, 2, 2 + i * 2); }
    // speed icon left: little wheel blink
    const spin = Math.floor((t || 0) * (2 + frac * 14)) % 2;
    ctx.fillStyle = ON; ctx.fillRect(sx + 3, sy + 4, 5, 1); ctx.fillRect(sx + 3, sy + 8, 5, 1); ctx.fillRect(sx + 2, sy + 5, 1, 3); ctx.fillRect(sx + 8, sy + 5, 1, 3);
    ctx.fillRect(sx + (spin ? 5 : 4), sy + (spin ? 5 : 6), 1, 2 - spin);
    ctx.fillRect(sx + 4 + spin, sy + 6, spin ? 1 : 2, 1);
    // divider
    ctx.fillStyle = OFF; ctx.fillRect(sx + 2, sy + 24, sw - 4, 1);
    // time and distance
    const tm = race.phase === 'countdown' ? 0 : me.finished ? me.finishTime || race.time : race.time || 0;
    // clock icon
    ctx.fillStyle = ON;
    ctx.fillRect(sx + 3, sy + 27, 3, 1); ctx.fillRect(sx + 3, sy + 31, 3, 1); ctx.fillRect(sx + 2, sy + 28, 1, 3); ctx.fillRect(sx + 6, sy + 28, 1, 3); ctx.fillRect(sx + 4, sy + 28, 1, 2);
    tiny(ctx, fmtTime(tm, true), sx + 9, sy + 27, ON);
    // finish flag + metres to go
    const togo = finishZ ? Math.max(0, Math.round(finishZ - (me.z || 0))) : -1;
    const dstr = togo < 0 ? '----M' : `${togo}M`;
    const dwid = tinyW(dstr);
    tiny(ctx, dstr, sx + sw - 2 - dwid, sy + 27, ON);
    ctx.fillStyle = ON;
    const fx = sx + sw - 2 - dwid - 6;
    ctx.fillRect(fx, sy + 27, 1, 5); ctx.fillRect(fx + 1, sy + 27, 1, 1); ctx.fillRect(fx + 3, sy + 27, 1, 1); ctx.fillRect(fx + 2, sy + 28, 1, 1); ctx.fillRect(fx + 1, sy + 29, 1, 1); ctx.fillRect(fx + 3, sy + 29, 1, 1);
    // brand on bezel
    tiny(ctx, 'OILY-TEK', dx + Math.round((dw - tinyW('OILY-TEK')) / 2), dy + dh - 9, PAL.cream);
    ctx.fillStyle = PAL.yellow; ctx.fillRect(dx + 6, dy + dh - 8, 3, 3); ctx.fillRect(dx + dw - 9, dy + dh - 8, 3, 3);

    // (v2.6: the boost bar is gone; landing a trick gives an instant speed kick instead)

    // held item slot above the device
    const item = me.item;
    const ix = W - 4 - 22, iy2 = dy - 25;
    panel(ctx, ix, iy2, 22, 21, { r: 4, fill: item ? PAL.cream : '#d8d2b4', shadow: 2 });
    if (item && icon(item)) {
      const bob = Math.round(Math.sin((t || 0) * 5) * 0.6);
      ctx.drawImage(icon(item), ix + 5, iy2 + 4 + bob);
      if (me.ammo > 1) { const a = "x" + Math.min(9, me.ammo | 0); rr(ctx, ix + 11, iy2 + 13, 13, 9, 2, PAL.ink); text(ctx, a, ix + 12, iy2 + 14, { font: PX, size: 7, fill: PAL.yellow, outline: null }); }
    } else {
      tiny(ctx, '-', ix + 10, iy2 + 8, '#a8a080');
    }
    if (item) {
      const label = String(item).toUpperCase();
      const lw = text(ctx, label, ix - 4, iy2 + 2, { font: PX, size: 7, fill: PAL.cream, ow: 1, shadow: 1, align: 'right' });
      const key = 'F';
      keycap(ctx, key, ix - 4 - tinyW(key) - 6, iy2 + 13);
      void lw;
    }
  }

  function drawHints(ctx, race) {
    const age = race.phase === 'countdown' ? 0 : (race.time || 0);
    if (race.phase === 'finished' || age > 6.5) return;
    const a = clamp(6.5 - age, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const rows = [
      [['< >', 'STEER'], ['UP', 'PEDAL'], ['DOWN', 'BRAKE']],
      [['SPACE', 'HOP/TRICK'], ['Q E', 'TRICKS'], ['MIX', 'COMBOS']],
      [['F', 'ATTACK'], ['SHIFT', 'TUCK'], ['X', 'LOOK BACK']],
    ];
    const x0 = 62, y0 = H - 46, w = 218, h = 43;
    panel(ctx, x0, y0, w, h, { r: 4, fill: 'rgba(25,21,53,0.82)', outline: PAL.ink, shadow: 0 });
    rows.forEach((row, ri) => {
      const y = y0 + 3 + ri * 13;
      row.forEach(([k, label], ci) => {
        const x = x0 + 5 + ci * 71;
        const kw = keycap(ctx, k, x, y);
        tiny(ctx, label, x + kw + 3, y + 3, (k === 'SPACE' || k === 'F') ? PAL.yellow : PAL.cream);
      });
    });
    ctx.restore();
  }

  function drawPopups(ctx, t) {
    // stack each lane: the newest sits at the lane's start, older ones step away from it
    const slotY = { pts: LANE.pts.y0, toast: LANE.toast.y0 };
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      if (!p.lane || clock - p.t >= p.life) continue;
      p.y += (slotY[p.lane] - p.y) * (p.y === 0 ? 1 : 0.35); // ease into its slot (first frame: snap)
      slotY[p.lane] += p.lane === 'pts' ? (p.sub ? 22 : LANE.pts.dy) : LANE.toast.dy;
    }
    for (const p of popups) {
      const age = clock - p.t;
      const k = age / p.life;
      const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(fade, 0, 1);
      if (p.kind === 'pts') {
        const y = p.y;
        const pop = age < 0.15 ? 1 + (0.15 - age) * 2 : 1;
        text(ctx, p.text, p.x, y, { font: FONT_DISPLAY, size: Math.round(12 * pop), fill: PAL.yellow, fill2: PAL.orange, ow: 1, shadow: 1, shadowColor: PAL.magenta, align: 'center' });
        if (p.sub) text(ctx, p.sub, p.x, y + 12, { font: PX, size: 7, fill: PAL.cream, ow: 1, align: 'center' });
      } else if (p.kind === 'hit') {
        const s = age < 0.12 ? Math.round((1.5 - age * 4) * 8) / 8 : 1;
        const sz = Math.round(18 * s);
        const tw = textW(p.text, { font: FONT_DISPLAY, size: 18, ow: 1 });
        const b = burst(Math.round((tw / 2 + 12) * s), Math.round(17 * s), 11, p.color, (p.seed % 4) + 1);
        ctx.drawImage(b, Math.round(p.x - b.width / 2), Math.round(p.y - b.height / 2));
        text(ctx, p.text, p.x, p.y - Math.round(capH({ font: FONT_DISPLAY, size: sz }) / 2), { font: FONT_DISPLAY, size: sz, fill: p.color === PAL.yellow ? PAL.pink : PAL.cream, ow: 1, shadow: 1, shadowColor: PAL.ink, align: 'center' });
      } else if (p.kind === 'big') {
        const sz = age < 0.25 ? Math.round(20 + (0.25 - age) * 24) : 20;
        const jx = age < 0.5 ? Math.round(Math.sin(age * 70) * 3) : 0;
        text(ctx, p.text, p.x + jx, p.y, { font: FONT_DISPLAY, size: sz, fill: p.color, fill2: p.color2, ow: 2, shadow: 2, align: 'center' });
      } else if (p.kind === 'pickup') {
        const y = Math.round(p.y) - 5;
        const tw = textW(p.text, { font: PX, size: 7, outline: null });
        const ic = icon(p.icon);
        const total = tw + (ic ? 16 : 0) + 10;
        const x0 = Math.round(p.x - total / 2);
        panel(ctx, x0, y, total, 18, { r: 4, fill: PAL.cream, shadow: 2 });
        if (ic) ctx.drawImage(ic, x0 + 4, y + 3);
        text(ctx, p.text, x0 + (ic ? 19 : 5), y + 6, { font: PX, size: 7, fill: PAL.magenta, outline: null });
      } else {
        const y = Math.round(p.y);
        text(ctx, p.text, p.x, y, { font: FONT_DISPLAY, size: p.size || 12, fill: p.color || PAL.cream, ow: 1, shadow: 1, align: 'center' });
      }
      ctx.restore();
    }
    // trick banner
    if (trick) {
      const age = clock - trick.t;
      const fade = age > 1.4 ? 1 - (age - 1.4) / 0.4 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(fade, 0, 1);
      const slide = age < 0.25 ? Math.round((1 - easeOutBack(age / 0.25)) * 120) : 0;
      const sz = 15;
      const tw = textW(trick.name, { font: FONT_DISPLAY, size: sz, ow: 2 });
      const bw = tw + 22, bx = Math.round(W / 2 - bw / 2) + slide, by = 58;
      // ribbon
      rr(ctx, bx - 6, by + 4, 10, 12, 0, PAL.ink); rr(ctx, bx + bw - 4, by + 4, 10, 12, 0, PAL.ink);
      ctx.fillStyle = PAL.magenta; ctx.fillRect(bx - 5, by + 5, 8, 10); ctx.fillRect(bx + bw - 3, by + 5, 8, 10);
      panel(ctx, bx, by, bw, 19, { r: 3, fill: PAL.pink, shadow: 2 });
      ctx.fillStyle = '#ff91ba'; ctx.fillRect(bx + 3, by + 2, bw - 6, 1);
      text(ctx, trick.name, bx + bw / 2, by + 3, { font: FONT_DISPLAY, size: sz, fill: PAL.yellow, fill2: PAL.orange, ow: 1, shadow: 1, align: 'center' });
      if (trick.sub) {
        const cs = trick.combo > 1;
        const sw = textW(trick.sub, { font: PX, size: 7, ow: 1 }) + 10;
        const sx = Math.round(W / 2 - sw / 2) + slide;
        const pulse = cs && age < 0.4 ? Math.round(Math.sin(age * 30)) : 0;
        panel(ctx, sx, by + 18 + pulse, sw, 12, { r: 3, fill: cs ? PAL.yellow : PAL.cream, shadow: 1 });
        text(ctx, trick.sub, W / 2 + slide, by + 21 + pulse, { font: PX, size: 7, fill: PAL.ink, outline: null, align: 'center' });
      }
      ctx.restore();
    }
  }

  function drawCountdown(ctx, race) {
    let label = null, k = 0, fill = PAL.yellow, fill2 = PAL.orange;
    if (race.phase === 'countdown') {
      const cd = Math.max(0, race.countdown || 0);
      const n = Math.ceil(cd);
      if (n <= 0) { label = 'GO!'; k = 0; }
      else { label = String(n); k = n - cd; }
      if (n === 3) { fill = PAL.pink; fill2 = PAL.magenta; }
      else if (n === 2) { fill = PAL.orange; fill2 = PAL.rust; }
    } else if (race.phase === 'racing') {
      const age = goT > -99 ? clock - goT : (race.time || 0);
      if (age < 0.9) { label = 'GO!'; k = age; }
    }
    if (!label) return;
    const isGo = label === 'GO!';
    if (isGo) { fill = PAL.lime; fill2 = PAL.green; }
    const pop = k < 0.12 ? 1.7 - (k / 0.12) * 0.7 : 1 + 0.1 * Math.exp(-(k - 0.12) * 6) * Math.sin((k - 0.12) * 26);
    const size = Math.round((isGo ? 56 : 64) * pop);
    const alpha = isGo && k > 0.6 ? 1 - (k - 0.6) / 0.3 : race.phase === 'countdown' && k > 0.85 ? 1 - (k - 0.85) / 0.15 * 0.6 : 1;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    const cy = 78;
    if (isGo) {
      const b = burst(Math.round(70 * pop), Math.round(34 * pop), 12, PAL.yellow, 7);
      ctx.drawImage(b, Math.round(W / 2 - b.width / 2), Math.round(cy - b.height / 2));
    } else {
      // round badge behind the number
      const r = Math.round(26 * pop);
      const b = burst(r, r, 16, PAL.cream, 3 + label.charCodeAt(0));
      ctx.drawImage(b, Math.round(W / 2 - b.width / 2), Math.round(cy - b.height / 2));
    }
    const ch = capH({ font: FONT_DISPLAY, size });
    text(ctx, label, W / 2, cy - Math.round(ch / 2), { font: FONT_DISPLAY, size, fill, fill2, ow: 2, shadow: 3, align: 'center' });
    ctx.restore();
  }

  function drawFinishBanner(ctx, race) {
    const age = clock - finishT;
    if (finishT < -90 || age > 3.2) return;
    if (race.phase === 'finished' && clock - resultsT > 0.6) return;
    const slide = age < 0.35 ? Math.round((1 - easeOutBack(age / 0.35)) * W) : 0;
    const y = 76;
    ctx.save();
    ctx.globalAlpha = age > 2.8 ? clamp(1 - (age - 2.8) / 0.4, 0, 1) : 1;
    // checkered band
    ctx.fillStyle = PAL.ink; ctx.fillRect(0, y - 4, W, 44);
    for (let x = 0; x < W; x += 4) {
      for (let r = 0; r < 2; r++) {
        ctx.fillStyle = ((x / 4 + r) % 2) ? PAL.cream : PAL.ink;
        ctx.fillRect(x + slide % 8, y - 4 + r * 2, 4, 2); ctx.fillRect(x - slide % 8, y + 36 + r * 2, 4, 2);
      }
    }
    ctx.fillStyle = PAL.purple; ctx.fillRect(0, y + 1, W, 34);
    text(ctx, 'FINISH!', W / 2 + slide, y + 4, { font: FONT_DISPLAY, size: 30, fill: PAL.yellow, fill2: PAL.orange, ow: 2, shadow: 2, shadowColor: PAL.magenta, align: 'center' });
    if (finishPlace) {
      text(ctx, `${finishPlace}${ORD(finishPlace)} PLACE`, W / 2 - slide, y + 25, { font: PX, size: 7, fill: PAL.cream, ow: 1, align: 'center' });
    }
    ctx.restore();
  }

  function drawResults(ctx, race, me, t) {
    let res = null;
    try { res = typeof race.results === 'function' ? race.results() : null; } catch (e) { res = null; }
    if (!res || !res.length) {
      res = (race.riders || []).slice().sort((a, b) => a.place - b.place)
        .map((r) => ({ id: r.id, name: r.name, place: r.place, time: r.finished ? r.finishTime : null, points: r.points }));
    }
    const age = clock - resultsT;
    ctx.save();
    ctx.fillStyle = `rgba(25,21,53,${0.5 * clamp(age / 0.3, 0, 1)})`;
    ctx.fillRect(0, 0, W, H);
    const cw = 240, rowH = 21, ch = 30 + res.length * rowH + 24;
    const cx = Math.round((W - cw) / 2);
    const ty = Math.round((H - ch) / 2) + 4;
    const cy = age < 0.5 ? Math.round(-ch + (ty + ch) * easeOutBack(clamp(age / 0.5, 0, 1))) : ty;
    panel(ctx, cx, cy, cw, ch, { r: 6, ow: 2, shadow: 3 });
    // header tab
    const title = 'RACE RESULTS';
    const tw = textW(title, { font: FONT_DISPLAY, size: 20, ow: 1 });
    const hx = Math.round(W / 2 - (tw + 24) / 2);
    panel(ctx, hx, cy - 9, tw + 24, 24, { r: 4, ow: 2, fill: PAL.pink, shadow: 2 });
    ctx.fillStyle = '#ff91ba'; ctx.fillRect(hx + 4, cy - 6, tw + 16, 1);
    text(ctx, title, W / 2, cy - 4, { font: FONT_DISPLAY, size: 20, fill: PAL.cream, fill2: PAL.paleYellow, ow: 1, shadow: 1, align: 'center' });
    // column labels
    const ly = cy + 20;
    tiny(ctx, 'RIDER', cx + 44, ly, PAL.purple);
    tiny(ctx, 'TIME', cx + 150, ly, PAL.purple);
    tiny(ctx, 'PTS', cx + cw - 10 - tinyW('PTS'), ly, PAL.purple);
    res.forEach((r, i) => {
      const ry = cy + 28 + i * rowH;
      const appear = clamp((age - 0.35 - i * 0.12) / 0.2, 0, 1);
      if (appear <= 0) return;
      ctx.save();
      ctx.globalAlpha = appear;
      const isMe = me && r.id === me.id;
      rr(ctx, cx + 6, ry, cw - 12, rowH - 2, 3, isMe ? PAL.yellow : (i % 2 ? '#f4efcf' : '#fbf6dc'));
      if (isMe) { ctx.fillStyle = PAL.paleYellow; ctx.fillRect(cx + 9, ry, cw - 18, 1); }
      const medal = r.place === 1 ? PAL.yellow : r.place === 2 ? '#cfd6e6' : r.place === 3 ? '#e0904a' : PAL.cream;
      panel(ctx, cx + 9, ry + 2, 22, 15, { r: 3, fill: medal, shadow: 0 });
      const pw = textW(String(r.place), { font: PX, size: 7, outline: null });
      const ow2 = tinyW(ORD(r.place));
      const ox = cx + 20 - Math.round((pw + 1 + ow2) / 2);
      text(ctx, String(r.place), ox, ry + 5, { font: PX, size: 7, fill: PAL.ink, outline: null });
      tiny(ctx, ORD(r.place), ox + pw + 1, ry + 5, PAL.ink);
      drawPortraitSafe(ctx, r.name, cx + 35, ry + 1, 16);
      const col = colorsFor(r.name);
      const nm = String(r.name || '?').toUpperCase();
      text(ctx, nm, cx + 56, ry + 3, { font: PX, size: 14, fill: col.main, ow: 1 });
      if (isMe) {
        const nw = textW(nm, { font: PX, size: 14, ow: 1 });
        rr(ctx, cx + 60 + nw, ry + 5, 17, 9, 2, PAL.ink);
        tiny(ctx, 'YOU', cx + 62 + nw, ry + 7, PAL.yellow);
      }
      const tstr = r.time != null && isFinite(r.time) ? fmtTime(r.time, true) : 'DNF';
      text(ctx, tstr, cx + 150, ry + 5, { font: PX, size: 7, fill: PAL.ink, outline: null });
      text(ctx, String(Math.round(r.points || 0)), cx + cw - 10, ry + 5, { font: PX, size: 7, fill: PAL.magenta, outline: null, align: 'right' });
      ctx.restore();
    });
    // footer hint
    if (age > 0.9 && Math.floor((t || clock) * 2.5) % 3 !== 0) {
      const fy = cy + ch - 18;
      const hw = textW('PRESS', { font: PX, size: 7, outline: null }) + textW('TO CONTINUE', { font: PX, size: 7, outline: null }) + 40;
      let x = Math.round(W / 2 - hw / 2);
      x += text(ctx, 'PRESS', x, fy + 3, { font: PX, size: 7, fill: PAL.purple, outline: null }) + 4;
      x += keycap(ctx, 'ENTER', x, fy + 1) + 4;
      text(ctx, 'TO CONTINUE', x, fy + 3, { font: PX, size: 7, fill: PAL.purple, outline: null });
    }
    ctx.restore();
  }

  function draw(ctx, race, humanId, t) {
    if (!race || !ctx) return;
    if (humanId != null) focusId = humanId;
    const me = focusRider(race, humanId);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const shake = clock - shakeT < 0.4 ? Math.round(Math.sin(clock * 90) * 2 * (1 - (clock - shakeT) / 0.4)) : 0;
    if (shake) ctx.translate(shake, 0);
    try {
      // hit flash
      const fa = clock - flashT;
      if (fa < 0.25) {
        ctx.fillStyle = `rgba(255,64,96,${0.35 * (1 - fa / 0.25)})`;
        ctx.fillRect(0, 0, W, 6); ctx.fillRect(0, H - 6, W, 6); ctx.fillRect(0, 0, 6, H); ctx.fillRect(W - 6, 0, 6, H);
      }
      if (race.phase !== 'finished') {
        drawStandings(ctx, race, me);
        if (me) { drawPosition(ctx, race, me); drawComputer(ctx, race, me, t); }
        drawHints(ctx, race);
        drawPopups(ctx, t);
        drawCountdown(ctx, race);
        drawFinishBanner(ctx, race);
      } else {
        drawFinishBanner(ctx, race);
        drawResults(ctx, race, me, t);
      }
    } finally {
      ctx.restore();
    }
  }

  return { update, draw };
}
