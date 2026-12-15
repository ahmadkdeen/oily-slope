// riders.js: the Oily Party cast on downhill bikes, seen from the chase camera.
// Owner: cast agent. Contract: CONTRACT.md (riders.js section).
//
// Art approach (same as the live game): palette-letter pixel maps plus procedural
// shapes (box / oval / line / part / shine) painted into ImageData, with a dark ink
// outline on every shape and oily white shine. Every distinct pose is rendered once
// into an offscreen canvas per character and cached; drawRider() just blits it with
// nearest-neighbour scaling (plus a pre-filtered mip for very small scales).
//
// Head, face, hair, shirt and shoe palettes are taken from the live Oily Party bundle
// (ref/main.js: the Vc/Nf crew palettes, the back-of-head sprites, F5 portrait bust,
// Boozer's muscle back and briefs) so the riders are on-model with the board game.

import { CAST, CAST_PAL } from './palette.js';

export const RIDER_H = 56;

// Frame canvas: wide enough for kicks / tail whips, origin = ground contact point.
const FW = 112, FH = 72, OX = 56, OY = 66;
const TAU = Math.PI * 2;
const { round, floor, max, min, abs, sin, cos, sqrt } = Math;

// ---------------------------------------------------------------- palettes
const J0 = CAST_PAL;
const VC = {
  ...J0, a: '89343c', b: 'c25736', c: 'ed7844', d: 'ffab63', e: 'ffd09a', f: 'ffe9c3',
  i: '372039', j: '572838', k: '87392d', l: 'cb7136', A: '172659', B: '2742a4', C: '2376e7',
  D: '52c6fa', E: 'a4eeff', R: '84213c', T: 'd31e2f', U: 'ff3a31', Z: 'ff9673', g: '9a4427',
  G: 'f19719', y: 'ffc426', Y: 'fff069', H: 'fff6c7', I: '6b3741', K: 'bb723c', P: 'e5a45a', L: 'ffdc96',
};
// bike parts: 1-3 frame (per rider), 4-5 tyre, 6-7 metal, 8 saddle, 9/0 wooden stick
const BIKE = { 4: '2a2433', 5: '544c66', 6: '8b8ca6', 7: 'd8dcea', 8: '1c1828', 9: '6e3a1c', 0: 'c07a3a' };
const RAWPAL = {
  Boozer: { ...J0, m: '390d55', M: '6f169d', u: 'a93add', t: 'f4b9ff', ...BIKE, 1: '9f4a14', 2: 'ffb000', 3: 'fff069',
    Y: 'fff069', G: 'f19719', y: 'ffc426' },
  Mack: { ...VC, I: '3e2f3a', K: '7d6650', P: 'b09a74', L: 'd8c49a', a: '682d28', b: '93422a', c: 'bb6029', d: 'df8638', e: 'ffb763', f: 'ffdb95', i: '100f1a', j: '1c1927', k: '353040', l: '5e5866',
    ...BIKE, 1: '84213c', 2: 'd31e2f', 3: 'ff7a6a' },
  Rio: { ...VC, a: '712133', b: 'a03732', c: 'd56937', d: 'ee8a49', e: 'ffb66c', f: 'ffdd98', i: '24192b', j: '35233f', k: '533250', l: '926060',
    A: '074146', B: '017451', C: '04b765', D: '48ea74', E: 'b1f892', R: '6e241a', T: 'd83122', U: 'fe5c25', Z: 'ff9654',
    I: '18224b', K: '2a4181', P: '4661b4', L: '6a9ee5', ...BIKE, 1: '8f301a', 2: 'fe7a25', 3: 'ffc46a' },
  Hank: { ...VC, i: '973d20', j: 'ce6020', k: 'ffa425', l: 'ffe767', A: '9f4a14', B: 'e58810', C: 'ffca0e', D: 'fff366', E: 'ffffb7',
    R: '193560', T: '255699', U: '379ce2', Z: 'acebfe', I: '202858', K: '304d90', P: '4284cd', L: '73cbf7',
    ...BIKE, 1: '193560', 2: '2f6fd0', 3: '73cbf7' },
  Duke: { ...VC, a: '47142d', b: '672635', c: '8d4031', d: 'b25e39', e: 'dd804b', f: 'ffbb75', i: '181527', j: '231c31', k: '43304a', l: '684866',
    A: '871e31', B: 'dc371d', C: 'ff7412', D: 'ffb434', E: 'ffec7c', R: '172772', T: '1359d6', U: '328efc', Z: '88faff',
    I: '15224d', K: '273a72', P: '38579b', L: '5e95c9', ...BIKE, 1: '0a6260', 2: '16a162', 3: '7bea38' },
  Lou: { ...VC, I: '3e2f3a', K: '7d6650', P: 'b09a74', L: 'd8c49a', i: '504862', j: '938ea7', k: 'cbd2dd', l: 'ffffff', A: '501573', B: '7b2bbc', C: 'ab4df2', D: 'd78cff', E: 'ffe9ff',
    R: '28304b', T: '573047', U: '863a41', Z: 'd97146', ...BIKE, 1: '0a6260', 2: '07add3', 3: '54ffef' },
};

function packPal(o) {
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    const n = parseInt(v, 16);
    r[k] = new Uint32Array(new Uint8Array([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]).buffer)[0];
  }
  r['.'] = 0;
  return r;
}

export const CAST_COLORS = {
  Boozer: { main: '#ff3289', accent: '#ffb000' },
  Mack: { main: '#d31e2f', accent: '#2376e7' },
  Rio: { main: '#04b765', accent: '#fe7a25' },
  Hank: { main: '#ffca0e', accent: '#379ce2' },
  Duke: { main: '#ff7412', accent: '#328efc' },
  Lou: { main: '#ab4df2', accent: '#e6ecf5' },
};

// ---------------------------------------------------------------- sprites (palette rows)
// Back-of-head sprites from the live game (crew), plus a new one for Boozer.
const HEAD = {
  Mack: ['...######..', '..#UUUZZU#.', '.#TUUUUUTT#', '#TTUUUWUUT#', '#RTTUWWUTR#', '#RRTTTTTRR#', '.#########.', '.#ijjjjjib#', '.#biiiijib#', '..#iiiii##.', '...#bcbc#..'],
  Rio: ['..##...##...', '.#jk###kj##.', '#jjlkkjjjkk#', '.#kkjjjkjj#.', '#ijjjijjiji#', '.#ijjjijji#.', '#ciijiiiijc#', '.#ijiiiiii#.', '..#iiiii##..', '...#bccb#...'],
  Hank: ['...#######..', '.##kllkkll#.', '#klkkkkkkkk#', '#kkkkkjkkkj#', '#kkjjjjjkjj#', '#jjjjijjjji#', '#djijjjiiid#', '.#cijiiiic#.', '..#ibbccbi#.', '...#bcccc#..', '....#####...'],
  Duke: ['...###.###..', '..#jkk#kkj#.', '.#jjkjjjjjj#', '.#iiijjiii#.', '.#UUZZUUUTT#', '.#TTTTTTRRR#', '.#ijiiijii#.', '.#ciiiiiic#.', '..#biiiib#..', '...#bccb#...', '....####....'],
  Lou: ['...#######..', '.##kkllklk#.', '#jklkkkkklk#', '#kkkjjkkjkk#', '#kjjkkkkjjk#', '#jkjjjjjjkj#', '#cjjijjjjjc#', '.#jijjjjij#.', '..#ijjjji#..', '...#bccb#...', '....####....'],
  Boozer: [
    '....#######....',
    '..##NNnNNnN##..',
    '.#NnNNNNNnNNN#.',
    '#NNNnNNnNNNnNN#',
    '#NnNNNNNNNNNnN#',
    '#dNNNnNNNnNNNd#',
    '#ed#NNNNNNN#de#',
    '#cd#bNnNnNb#dc#',
    '.##bcbjjjbcb##.',
    '..#cddcccddc#..',
    '..#bcdccccdcb#.',
    '...#cdeeeedc#..',
    '....########...',
  ],
};
// Boozer's oiled muscle back and pink briefs, straight from the live game.
const BOOZER_BACK = ['..........#############..........', '.......###bcddcccabcddb###.......', '....###cdeeedccccabcdeeeed###....', '..##eeeddddcbbbbbabbbccddeeee##..', '.#ffeedccddeeddcbabcdddeedddeef#.', '#oedcccddeffeedcbabddeeefeddcdde#', '#fcbddefffeddcccaaccccdeffeddcde#', '#dcdeeeedddcccbbXbbcccddefeedccd#', '#cbdeeddccbbbadbXbdabbbccddeedbc#', '.#bcddccbabcdedaXadecdabccddccb#.', '.#bbcccbabcdedcbXbcdedcbabcccba#.', '..#bbcbabcdddcbbXbbccddcbabcbb#..', '..#abaabcdddccbaXabcccddcbaaba#..', '...#abacddcccbbaXabbcccddcaba#...', '....#abcddcccbbaXabbcccddcba#....', '.....#abccccbaaacaaabccccba#.....', '.....#abbccccabcccabccccbba#.....', '......#abcccbacccccabcccba#......', '......#aabcbaaccdccaabcbaa#......', '.......#abcbabccdccbabcba#.......', '.......#abbabcccacccbabba#.......', '........#abbbccbabccbbba#........', '........#aabcccaaacccbaa#........', '.........#abbccaaaccbba#.........', '..........#############..........'];
const BOOZER_BRIEFS = ['..#################..', '.#rrrssrrqqqrrssrrr#.', '#qrsssrqqpppqrsssrqq#', '#qrrrqqqqpqprrrrrrqq#', '.#qqqqqqqpqpqqqqqqp#.', '..##qqqqqpppqqqqp##..', '....###ppppppp###....', '.......#######.......'];

const SHOE_HEEL = ['.###.', '#TUT#', '#RTR#', '#WWW#', '.###.'];
const SHOE_SOLE = ['.###.', '#UUT#', '#WwW#', '#wWw#', '#WwW#', '.###.'];
const FLIP_HEEL = ['.###.', '#ded#', '#qrq#', '#ppp#', '.###.'];
const FLIP_SOLE = ['.###.', '#rsr#', '#qrq#', '#qWq#', '#ppq#', '.###.'];
const BOTTLE = ['..#..', '.#q#.', '#WsV#', '#WYv#', '#YHv#', '#WYv#', '.###.'];

// Portrait parts (live game F5 bust).
const US = {
  face: ['....##########..', '..##ijjjjkkjii#.', '.#ijkkkjiijjii#.', '.#iijjiccccdcb#.', '#ijjicdeedeeed#.', '#ijiicddeefeed#.', '#ddi##abcddc###.', '#bciab###dd##d#.', '.#cbceWW#de#We#.', '..#bcddwwceeede#', '..#bcccdeeddee#.', '...#bcdd###bc#..', '...#bcdeeeeeec#.', '....#bccddddd#..', '.....########...'],
  cap: ['.......#######.....', '.....##UZZUUUU##...', '....#UUUUUUTTTTU#..', '...#UUUUTT#####TU#.', '...#TUUUT#jkkjj#T#.', '...#TTTT#WWwwwwww#.', '..#RRTTT##########.', '.#UTRRT#jklkkjiii#.', '#RRR###jjjiijh##...', '.###..#ij#..##.....'],
  wave: ['.....###....###.....', '....#ikj####klk##...', '...##ijkjlkkklkkk##.', '#####ilkljjkkljjjj#.', '.#ijjlkkkjjjjjjijii#', '..#jkkjjiijjiijiii#.', '.#ijjijiiijii#ji##..', '..#iiiijii##..ii#...', '.#ijiiiii#....#i#...', '..##iiij#......#....', '....####............'],
  blond: ['.....####..####...', '...##klll##kkkl##.', '..#klklkkkkkllllk#', '.#klkkkklkkkkkkkj#', '.#kkkjkkkjkkjkjji#', '#jkkjjjjjjjiijii#.', '#kjjjiiiccbccb#i#.', '#kji#.........#j#.', '.#ji#..........#..', '..##..............'],
  boxed: ['i...........', 'ij.........i', '#jjcdijjjiji', '#jkjjiWWWij#', '.#jjkjedjjj#', '.#iijjjjji#.', '..########..'],
  whiskers: ['....ikkkjkki.', '.ikkllllkkkj#', '#jkkiiWWWii#.', '.#icdeeeeec#.', '..#bccddcc#..', '...#######...'],
  fade: ['.....###..####...', '...##jj###kkki##.', '..#ijkjkijjkkjjj#', '.#ijllkjkjkijjki#', '.#ikjiiijkliijji#', '.#jiiiiiijiiihij#', '.#UZZUUUUUUTTUUT#', '.#TTUUUTTTTTTTTT#', '.#RRRTTTTTRRRRRR#', '..#iii##########.', '...#ii#..........'],
  silver: ['.....#########....', '...##jklkkllll##..', '..#jkklllkllkkjk#.', '.#jkkllkkkllkkjjj#', '.#jklkkkjjjjjkjij#', '#jkkjjiiijiiiijij#', '#jkjjii#......#ij#', '.#jjii#.......#ij#', '.#ijii#........##.', '..#ij#............'],
};
const BOOZER_FACE = ['........#########........', '......##NnNnNNNNN##......', '....##jNhnNnNNnNnNN##....', '...#NnhNjnNNjNnNNnNNN#...', '...#nNnNNNNNNNNNNNNnN#...', '..#NNNN#bbbbbbbb##NNNN#..', '..#Nn#cdeefeddccbbd#nN#..', '..#njbdeofedcccdeedbjN#..', '..#n#deedccdbabccdddbn#..', '..#bNNNNbcedcbddcNNNNb#..', '..#NNhhNNNdbcbNNNhhNNN#..', '.##dmmWw#NNbaNN#wWmmcd##.', '#dcbdWW#WW#ba#WW#WWdcbbd#', '#dabcbw#WbdefedbW#wbdbad#', '#cb#decdbbeofedbcbded#bc#', '.#a#cddbbaXbdbXabdddc#a#.', '..##dbacdecccccedcabd##..', '...#cbcddeedddeeddcbd#...', '...#bcbcccddddddccbbc#...', '...#acbccddddddccddca#...', '...#bdccbccccccbcddca#...', '....#cdeccbbbbbcddcb#....', '....#bcddecccccedccb#....', '.....#bcccddeeedcca#.....', '......#acddefeddcb#......', '.......#abccccbba#.......', '........#########........'];
const BOOZER_SMILE = ['#....##.##....#', 'm##mMuuMuuMm##m', '#MuMMMMMMMMMuM#', '.#mwWWWWWWWwm#.', '.#MWWWWWWWWWM#.', '..#mwwwwwwwm#..', '..#MuutWuuMM#..', '...#mMMMMMm#...', '....#######....'];

// ---------------------------------------------------------------- characters
// sw/ww: shoulder / waist half width. shY/hipY: shoulder line and hip (saddle) height.
const CHAR_DEFS = {
  Boozer: { sw: 16, ww: 10, shY: -47, hipY: -27, armR: 5, foreR: 4, legR: 5, footX: 8, gripX: 18, neck: 4, big: true },
  Mack: { sw: 9, ww: 7, shY: -43, hipY: -28, armR: 3, foreR: 2, legR: 3, footX: 7, gripX: 14, neck: 2, shirt: 'hawaii', petal: 'W', sleeve: true },
  Rio: { sw: 8, ww: 6, shY: -43, hipY: -28, armR: 2, foreR: 2, legR: 2, footX: 7, gripX: 14, neck: 2, shirt: 'tee', sleeve: true },
  Hank: { sw: 9, ww: 8, belly: 2, shY: -42, hipY: -28, armR: 3, foreR: 2, legR: 3, footX: 7, gripX: 14, neck: 2, shirt: 'stripe', sleeve: true, hairy: true },
  Duke: { sw: 10, ww: 7, shY: -43, hipY: -28, armR: 3, foreR: 3, legR: 3, footX: 7, gripX: 15, neck: 2, shirt: 'vest', bicep: true },
  Lou: { sw: 7, ww: 6, shY: -41, hipY: -28, armR: 2, foreR: 1, legR: 2, footX: 7, gripX: 14, neck: 3, shirt: 'hawaii', petal: 'E', sleeve: true, socks: true, hunch: 1 },
};
const CHARS = {};
for (const name of CAST) {
  const d = CHAR_DEFS[name];
  CHARS[name] = { name, ...d, pal: packPal(RAWPAL[name]), head: HEAD[name], idx: CAST.indexOf(name), cache: new Map() };
}

// ---------------------------------------------------------------- canvas helpers
function makeCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

// Pixel painter (same primitives as the live game's sprite painter).
class Px {
  constructor(pal, w = FW, h = FH, ox = OX, oy = OY) {
    this.pal = pal; this.w = w; this.h = h; this.ox = ox; this.oy = oy;
    this.img = new ImageData(w, h);
    this.px = new Uint32Array(this.img.data.buffer);
  }
  box(x, y, w, h, c) {
    const v = this.pal[c];
    if (v === undefined) return;
    let x0 = round(x) + this.ox, y0 = round(y) + this.oy;
    let x1 = x0 + w, y1 = y0 + h;
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0;
    if (x1 > this.w) x1 = this.w; if (y1 > this.h) y1 = this.h;
    if (x1 <= x0) return;
    for (let yy = y0; yy < y1; yy++) this.px.fill(v, yy * this.w + x0, yy * this.w + x1);
  }
  dot(x, y, c) { this.box(x, y, 1, 1, c); }
  oval(x, y, rx, ry, c) {
    ry = round(ry);
    if (rx < 0 || ry < 0) return;
    for (let i = -ry; i <= ry; i++) {
      const r = floor(sqrt(max(0, 1 - (i / (ry + 0.4)) ** 2)) * (rx + 0.4));
      this.box(x - r, y + i, r * 2 + 1, 1, c);
    }
  }
  line(x0, y0, x1, y1, r, c) {
    const n = max(1, round(max(abs(x1 - x0), abs(y1 - y0))));
    for (let i = 0; i <= n; i++) {
      const a = i / n;
      this.oval(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, r, r, c);
    }
  }
  part(rows, x, y, flip = false, skew = 0) {
    x = round(x); y = round(y);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const sx = x + round(skew * i / (rows.length - 1 || 1));
      for (let a = 0, l; a < row.length; a = l) {
        const ch = row[a];
        for (l = a + 1; l < row.length && row[l] === ch; l++);
        if (ch !== '.') this.box(sx + (flip ? row.length - l : a), y + i, l - a, 1, ch);
      }
    }
  }
  // draw rows resampled to height h (nearest), keeps first/last rows (outlines)
  partFit(rows, x, y, h, skew = 0) {
    h = max(3, round(h));
    const out = [];
    for (let r = 0; r < h; r++) out.push(rows[min(rows.length - 1, round(r * (rows.length - 1) / (h - 1)))]);
    this.part(out, x, y, false, skew);
  }
  shine(x, y, n = 1, c = 'W') { this.box(x - n, y, n * 2 + 1, 1, c); this.box(x, y - n, 1, n * 2 + 1, c); }
  // shaded round limb with ink outline, lit from the upper left (like the live game's kn())
  limb(a, b, r, ramp) {
    const [x0, y0] = a, [x1, y1] = b;
    this.line(x0, y0, x1, y1, r, '#');
    if (r >= 1) this.line(x0, y0, x1, y1, r - 1, ramp[0]);
    if (r >= 2) this.line(x0, y0 - 1, x1, y1 - 1, r - 2, ramp[1]);
    else if (r === 1) { this.line(x0, y0, x1, y1, 0, ramp[1]); }
    if (r >= 3) this.line(x0 - 1, y0 - 1 - (r > 3 ? 1 : 0), x1 - 1, y1 - 1 - (r > 3 ? 1 : 0), r - 3, ramp[2]);
  }
}

const SKIN = ['b', 'd', 'e'];
const SHIRT = ['B', 'C', 'D'];
const SHORTS = ['I', 'K', 'P'];
const lerp = (a, b, t) => a + (b - a) * t;
const lerp2 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const smooth = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// 0 -> 1 -> hold -> 0 envelope for actions and tricks
const env = (t, a = 0.3, b = 0.7) => (t < a ? smooth(t / a) : t < b ? 1 : smooth(max(0, (1 - t) / (1 - b))));

// ---------------------------------------------------------------- bike
// Bike-local space: x lateral, y up, z forward (away from camera). Rear axle at z=0.
// Yaw rotates about the stem (z=25). Depth lifts things up the screen a little
// (the chase camera looks slightly down the hill).
const DEPTH_K = 0.22;
function bikeProj(yaw, dx, dy) {
  const cy = cos(yaw), sn = sin(yaw);
  return (x, y, z) => {
    const dz = z - 25;
    const X = x * cy - dz * sn;
    const Z = x * sn + dz * cy + 25;
    return [dx + X, dy - y - Z * DEPTH_K, Z];
  };
}
function gripPos(C, dx = 0, dy = 0) {
  const P = bikeProj(0, dx, dy);
  return [P(-C.gripX, 25, 24), P(C.gripX, 25, 24)];
}
function pedalPos(C, ph, dx = 0, dy = 0) {
  const P = bikeProj(0, dx, dy);
  const a = ph * TAU;
  return [-1, 1].map((s, i) => {
    const b = a + i * Math.PI;
    return P(s * C.footX, 7 - 4.5 * cos(b), 11 + 4.5 * sin(b));
  });
}
function drawWheel(p, cx, cy, ax, ay) {
  if (ax < 3.2) {
    ax = max(2, round(ax));
    p.oval(cx, cy, ax, ay, '#');
    p.oval(cx, cy, ax - 1, ay - 1, '4');
    p.box(cx - ax + 1, cy - ay + 2, 1, 2 * ay - 4, '5');
    for (let k = -ay + 3; k < ay - 2; k += 3) p.dot(cx + ax - 1, cy + k, '5');
    return;
  }
  ax = round(ax);
  p.oval(cx, cy, ax, ay, '#');
  p.oval(cx, cy, ax - 1, ay - 1, '4');
  p.oval(cx - 1, cy - 1, ax - 2, ay - 2, '5');
  p.oval(cx, cy, ax - 2, ay - 2, '#');
  p.oval(cx, cy, ax - 3, ay - 3, '6');
  if (ax - 4 >= 1) {
    p.oval(cx, cy, ax - 4, ay - 4, '.');
    for (let k = 0; k < 6; k++) {
      const a = k * TAU / 6 + 0.3;
      p.line(cx, cy, cx + (ax - 4) * cos(a), cy + (ay - 4) * sin(a), 0, '6');
    }
  }
  p.oval(cx, cy, 1, 1, '#');
  p.dot(cx, cy, '7');
}
function drawBike(p, C, b) {
  const yaw = b.yaw || 0, dx = b.dx || 0, dy = b.dy || 0;
  const P = bikeProj(yaw, dx, dy);
  const sn = abs(sin(yaw));
  const tube = (a, c, col = '2') => { p.line(a[0], a[1], c[0], c[1], 1, '#'); p.line(a[0], a[1], c[0], c[1], 0, col); };
  const RA = P(0, 9, 0), FA = P(0, 9, 30);
  const BB = P(0, 7, 11), S = P(0, 22, 6), HB = P(0, 19, 27), HT = P(0, 25, 25);
  const front = () => {
    drawWheel(p, FA[0], FA[1], 9 * sn, 9);
    for (const s of [-2, 2]) tube(P(s, 9, 30), P(s * 0.6, 19, 27), '6');
    tube(HB, HT, '2');
  };
  const bars = () => {
    if (b.noBars) return;
    const G = b.barsYaw ? [P(-C.gripX, 25, 24), P(C.gripX, 25, 24)] : gripPos(C, dx, dy);
    const st = P(0, 26.5, 24.5);
    p.line(G[0][0], G[0][1], G[1][0], G[1][1], 1, '#');
    p.line(G[0][0], G[0][1], G[1][0], G[1][1], 0, '6');
    p.box(st[0] - 1, st[1] - 1, 3, 3, '#'); p.dot(st[0], st[1], '7');
    for (const g of G) { p.oval(g[0], g[1], 1.5, 1, '#'); p.dot(g[0], g[1], 'n'); }
  };
  const mid = () => {
    tube(BB, HB); tube(P(0, 20, 7), HT); tube(BB, S);
  };
  const rear = () => {
    drawWheel(p, RA[0], RA[1], 9 * sn, 9);
    for (const s of [-1, 1]) {
      tube(P(3 * s, 9, 0), P(s, 7, 11), '1');
      tube(P(3 * s, 9, 0), P(s, 21, 6), '2');
    }
    const cs = P(4.5, 9, 0);
    p.box(cs[0] - 1, cs[1] - 2, 3, 4, '#'); p.box(cs[0], cs[1] - 1, 1, 2, '7');
    const der = P(5, 5, 1);
    p.box(der[0] - 1, der[1] - 1, 3, 3, '#'); p.dot(der[0], der[1], '6');
    const sd = P(0, 23.5, 5);
    p.oval(sd[0], sd[1], 3, 1, '#'); p.box(sd[0] - 2, sd[1], 5, 1, '8'); p.dot(sd[0] - 1, sd[1] - 1, '5');
  };
  const cranks = () => {
    if (b.phase === undefined) return;
    const ped = pedalPos(C, b.phase, dx, dy);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const hub = P(s * 3, 7, 11), q = ped[i];
      p.line(hub[0], hub[1], q[0], q[1], 0, 'n');
      p.box(q[0] - 2, q[1] - 1, 5, 2, '#'); p.box(q[0] - 1, q[1], 3, 1, '6');
    }
  };
  if (RA[2] <= FA[2]) { front(); bars(); mid(); rear(); cranks(); }
  else { rear(); cranks(); mid(); front(); bars(); }
}

// ---------------------------------------------------------------- rider body
function drawTorso(p, C, sh, hip) {
  if (C.big) {
    const h = hip[1] - sh[1] + 3;
    p.partFit(BOOZER_BACK, round(sh[0]) - 16, round(sh[1]) - 1, h, round(hip[0] - sh[0]));
    return;
  }
  const top = round(sh[1]), bot = round(hip[1]) + 1;
  const n = max(2, bot - top);
  const rows = [];
  for (let r = 0; r <= n; r++) {
    const f = r / n;
    const cx = round(sh[0] + (hip[0] - sh[0]) * f);
    let hw = C.sw + (C.ww - C.sw) * f + (C.belly ? sin(f * Math.PI * 0.9) * C.belly : 0);
    if (r === 0) hw -= 3; else if (r === 1) hw -= 1;
    rows.push([cx, round(hw)]);
  }
  rows.forEach(([cx, hw], r) => p.box(cx - hw - 1, top + r, hw * 2 + 3, 1, '#'));
  p.box(rows[0][0] - rows[0][1] + 1, top - 1, rows[0][1] * 2 - 1, 1, '#');
  p.box(rows[n][0] - rows[n][1], top + n + 1, rows[n][1] * 2 + 1, 1, '#');
  const vest = C.shirt === 'vest';
  rows.forEach(([cx, hw], r) => {
    for (let x = -hw; x <= hw; x++) {
      const u = x / hw;
      let c = 'C';
      if (r === n) c = 'A';
      else if (r < 2) c = u < 0.2 ? 'E' : 'D';
      else if (u < -0.6) c = 'D';
      else if (u > 0.58) c = 'B';
      else if (r < 4 && u < 0.1) c = 'D';
      if (vest && r < 4 && abs(u) > 0.62) c = r < 2 ? 'e' : 'd'; // bare shoulders under the vest
      p.dot(cx + x, top + r, c);
    }
  });
  const at = (u, f) => { const r = clamp(round(f * n), 0, n); return [rows[r][0] + round(u * rows[r][1]), top + r]; };
  // shoulder-blade crease
  const c0 = at(0.35, 0.3), c1 = at(0.45, 0.55);
  p.line(c0[0], c0[1], c1[0], c1[1], 0, 'B');
  if (C.shirt === 'hawaii') {
    for (const [u, f] of [[-0.55, 0.28], [0.32, 0.18], [0.02, 0.55], [-0.4, 0.82], [0.55, 0.7]]) {
      const [x, y] = at(u, f);
      p.shine(x, y, 1, C.petal); p.dot(x, y, 'y');
    }
    const [lx, ly] = at(-0.15, 0.3); p.dot(lx, ly, 'A');
    const [mx, my] = at(0.3, 0.9); p.dot(mx, my, 'A');
  } else if (C.shirt === 'stripe') {
    const r = round(n * 0.32);
    for (const [rr, col] of [[r, 'U'], [r + 1, 'R']]) {
      const [cx, hw] = rows[rr];
      p.box(cx - hw, top + rr, hw * 2 + 1, 1, col);
    }
    const [sx, sy] = at(-0.5, 0.12); p.dot(sx, sy, 'W');
  } else if (C.shirt === 'vest') {
    for (const f of [0.38, 0.74]) {
      const r = round(n * f);
      const [cx, hw] = rows[r];
      p.box(cx - hw, top + r, hw * 2 + 1, 2, 'N');
      p.box(cx - hw, top + r, hw * 2 + 1, 1, 'n');
      p.box(cx - 1, top + r, 3, 2, 'h'); p.dot(cx, top + r, 'L');
    }
    // reflective tape patch
    const [rx, ry] = at(-0.5, 0.56); p.box(rx - 1, ry, 3, 1, 'E');
  } else if (C.shirt === 'tee') {
    const d0 = at(-0.3, 0.6), d1 = at(-0.1, 0.85);
    p.line(d0[0], d0[1], d1[0], d1[1], 0, 'B');
    const [sx, sy] = at(-0.55, 0.15); p.dot(sx, sy, 'E');
  }
}

function drawHead(p, C, sh, hd) {
  const rows = C.head;
  const w = rows[0].length, h = rows.length;
  const x = round(sh[0] + hd[0] - w / 2 + (C.big ? 0 : 0.5));
  const y = round(sh[1] + C.neck + hd[1]) - h + 1;
  p.part(rows, x, y);
}

function drawArm(p, C, a) {
  const { s, e, h } = a;
  const r = C.armR, fr = C.foreR;
  p.limb(e, h, fr, SKIN);
  p.limb(s, e, r, SKIN);
  if (C.bicep || C.big) {
    const m = lerp2(s, e, 0.45);
    p.oval(m[0], m[1], r + 1, r, '#');
    p.oval(m[0], m[1], r, r - 1, 'd');
    p.oval(m[0] - 1, m[1] - 1, r - 1, r - 2, 'e');
    p.dot(m[0] - 1, m[1] - 2, 'W');
  }
  if (C.sleeve) {
    const m = lerp2(s, e, 0.4);
    p.limb(s, m, r + 1, SHIRT);
    if (C.shirt === 'hawaii') { p.dot(m[0], m[1] - 1, C.petal); }
    if (C.shirt === 'stripe') p.line(m[0] - r, m[1], m[0] + r, m[1], 0, 'U');
  }
  // oily shine on the forearm
  p.dot(lerp(e[0], h[0], 0.4) - 1, lerp(e[1], h[1], 0.4) - fr, 'W');
  const fistR = a.big ? 3 : C.big ? 3 : 2;
  p.oval(h[0], h[1], fistR, fistR, '#');
  p.oval(h[0], h[1], fistR - 1, fistR - 1, 'd');
  p.dot(h[0] + 1, h[1] + 1, 'c'); p.dot(h[0], h[1] + 1, 'c');
  p.dot(h[0] - 1, h[1] - 1, 'f');
  if (a.big) { p.dot(h[0] - 1, h[1] - 2, 'W'); p.line(h[0] - 1, h[1] + 1, h[0] + 1, h[1] + 1, 0, 'b'); }
}

function legHip(C, sk, side) { return [sk.hip[0] + side * (C.ww - 3), sk.hip[1] + 1]; }

function drawLeg(p, C, l, side, sk) {
  const hp = legHip(C, sk, side);
  const { k, f } = l;
  const r = C.legR;
  const cr = C.big ? 3 : max(1, r - 1);
  const foot = [f[0], f[1] - 3];
  // calf (skin), then thigh: baggy shorts down to the knee for the crew, bare for Boozer
  p.limb(k, foot, cr, SKIN);
  if (C.socks) { const s = lerp2(k, foot, 0.6); p.limb(s, foot, cr, ['w', 'W', 'W']); }
  if (C.hairy) { const m = lerp2(k, foot, 0.45); p.dot(m[0] + 1, m[1], 'c'); p.dot(m[0] - 1, m[1] + 2, 'c'); }
  const mc = lerp2(k, foot, 0.25); p.dot(mc[0] - 1, mc[1], C.big ? 'o' : 'f');
  if (C.big) {
    p.limb(hp, k, r, SKIN);
    const m = lerp2(hp, k, 0.45);
    p.dot(m[0] - 2, m[1] - 1, 'o'); p.dot(m[0] - 2, m[1] - 2, 'W');
  } else {
    const kk = lerp2(hp, k, l.short ?? 1);
    p.limb(hp, kk, r + 1, SHORTS);
    p.dot(kk[0] + (side > 0 ? 1 : -1) * r, kk[1] + 1, 'I');
  }
  const shoe = C.big ? (l.sole ? FLIP_SOLE : FLIP_HEEL) : (l.sole ? SHOE_SOLE : SHOE_HEEL);
  p.part(shoe, round(f[0]) - 2, round(f[1]) - shoe.length + 1 + (l.sole ? 1 : 0));
}

function drawShorts(p, C, hip) {
  if (C.big) {
    p.part(BOOZER_BRIEFS, round(hip[0]) - 10, round(hip[1]) - 3);
    return;
  }
  const w = C.ww + 2;
  p.oval(hip[0], hip[1], w, 4, '#');
  p.oval(hip[0], hip[1], w - 1, 3, 'K');
  p.oval(hip[0] - 2, hip[1] - 1, w - 4, 1, 'P');
  p.box(hip[0], hip[1] - 1, 1, 4, 'I');
  p.box(hip[0] + w - 2, hip[1] - 1, 1, 3, 'I');
}

function drawProp(p, C, q) {
  if (q.type === 'bottle') {
    p.part(BOTTLE, round(q.x) - 2, round(q.y) - 6);
  } else if (q.type === 'stick') {
    p.line(q.x0, q.y0, q.x1, q.y1, 1, '#');
    p.line(q.x0, q.y0, q.x1, q.y1, 0, '9');
    const m = lerp2([q.x0, q.y0], [q.x1, q.y1], 0.55);
    p.line(m[0], m[1] - 1, q.x1, q.y1 - 1, 0, '0');
    const k = lerp2([q.x0, q.y0], [q.x1, q.y1], 0.7);
    p.oval(k[0], k[1], 1, 1, '#'); p.dot(k[0], k[1], '9');
  } else if (q.type === 'whoosh') {
    const d = q.d;
    for (const [oy, l0, l1] of [[-5, 1, 7], [-3, 4, 11], [4, 2, 8]]) {
      p.line(q.x - d * l0, q.y + oy, q.x - d * l1, q.y + oy, 0, oy === -3 ? 'W' : 'w');
    }
  } else if (q.type === 'star') {
    p.shine(q.x, q.y, 2, '#');
    p.shine(q.x, q.y, 1, 'Y');
    p.dot(q.x, q.y, 'W');
  } else if (q.type === 'drop') {
    p.box(q.x, q.y, 1, 2, 'V'); p.dot(q.x, q.y + 2, 'w');
  }
}

function paintRider(C, sk) {
  const p = new Px(C.pal);
  if (sk.bike) drawBike(p, C, sk.bike);
  sk.arms.forEach((a) => { if (!a.front) drawArm(p, C, a); });
  sk.legs.forEach((l, i) => { if (!l.front) drawLeg(p, C, l, i ? 1 : -1, sk); });
  drawShorts(p, C, sk.hip);
  drawTorso(p, C, sk.sh, sk.hip);
  drawHead(p, C, sk.sh, sk.hd);
  sk.legs.forEach((l, i) => { if (l.front) drawLeg(p, C, l, i ? 1 : -1, sk); });
  sk.arms.forEach((a) => { if (a.front && !a.over) drawArm(p, C, a); });
  (sk.props || []).forEach((q) => { if (!q.over) drawProp(p, C, q); });
  sk.arms.forEach((a) => { if (a.front && a.over) drawArm(p, C, a); });
  (sk.props || []).forEach((q) => { if (q.over) drawProp(p, C, q); });
  return p;
}

// ---------------------------------------------------------------- skeletons
function armTo(C, sk, side, h, bend = 2, drop = 1) {
  const s = [sk.sh[0] + side * (C.sw - (C.big ? 3 : 2)), sk.sh[1] + (C.big ? 5 : 3)];
  const e = [(s[0] + h[0]) / 2 + side * bend, (s[1] + h[1]) / 2 + drop];
  return { s, e, h };
}
function legTo(C, sk, side, f, out = 0) {
  const hp = legHip(C, sk, side);
  const dy = f[1] - hp[1];
  // attack position: knees bent and out; the higher the foot, the further out the knee
  const k = [hp[0] + side * (2 + max(0, 21 - dy) * 0.35 + out + (C.big ? 1 : 0)), hp[1] + max(4, dy * 0.52)];
  return { k, f };
}

function baseSkel(C, ph, opt = {}) {
  const sw = opt.sway ?? sin(ph * TAU) * 0.7;
  const sk = {
    bike: { yaw: opt.yaw || 0, dx: 0, dy: opt.bikeDy || 0, phase: ph },
    hip: [0, C.hipY + (opt.hipDy || 0)],
    sh: [sw, C.shY + (opt.shDy || 0) + (C.hunch || 0)],
    hd: [0, (C.hunch || 0) + (opt.hdDy || 0)],
    arms: [], legs: [], props: [],
  };
  const G = gripPos(C, 0, sk.bike.dy);
  const ped = pedalPos(C, ph, 0, sk.bike.dy);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    sk.arms[i] = armTo(C, sk, side, G[i], opt.bend ?? 3, opt.drop ?? 0);
    const f = opt.feetOff ? [ped[i][0] + side * opt.feetOff[0], ped[i][1] + opt.feetOff[1]] : ped[i];
    sk.legs[i] = legTo(C, sk, side, f, opt.kneeOut || 0);
  }
  return sk;
}

function airSkel(C, tucked = false) {
  return baseSkel(C, 0.25, { hipDy: -3, shDy: -1, feetOff: tucked ? [2, -5] : [2, -2], kneeOut: 2, bend: 3, sway: 0, bikeDy: 1 });
}

function actionSkel(C, d, lean) {
  const { type, dir } = d.action;
  const t = d.t;
  const side = dir < 0 ? -1 : 1, i = side < 0 ? 0 : 1;
  const sk = baseSkel(C, 0.25, { sway: 0, hipDy: d.tuck ? -3 : 0, shDy: d.tuck ? 7 : 0, bend: d.tuck ? 5 : 2 });
  const G = gripPos(C);
  if (type === 'kick') {
    const e = env(t, 0.3, 0.65);
    const hp = legHip(C, sk, side);
    const kT = [side * (C.ww + (C.big ? 9 : 6)), hp[1] - 4];
    const fT = [side * (C.ww + (C.big ? 24 : 19)), hp[1] - 2];
    const l = sk.legs[i];
    l.k = lerp2(l.k, kT, e);
    l.f = lerp2(l.f, fT, e);
    l.front = true; l.sole = e > 0.4; l.short = 0.85;
    sk.sh[0] -= side * 2 * e; sk.hip[0] -= side * e;
    if (e > 0.85) sk.props.push({ type: 'whoosh', x: l.f[0] - side * 2, y: l.f[1] - 3, d: side });
  } else if (type === 'punch') {
    const wind = t < 0.2 ? smooth(t / 0.2) : 0;
    const e = env(t, 0.38, 0.62);
    const a = sk.arms[i];
    const hT = [side * (C.sw + (C.big ? 20 : 16)), sk.sh[1] + 1];
    const eT = [side * (C.sw + (C.big ? 9 : 7)), sk.sh[1] + 1];
    const hW = [side * (C.sw - 1), sk.sh[1] + 6];
    a.h = lerp2(lerp2(G[i], hW, wind), hT, e);
    a.e = lerp2(a.e, eT, e);
    a.front = e > 0.25; a.big = e > 0.6;
    sk.sh[0] += side * 1.5 * e;
    if (e > 0.85) sk.props.push({ type: 'whoosh', x: a.h[0] - side * 3, y: a.h[1], d: side });
  } else if (type === 'throw') {
    const a = sk.arms[i];
    const top = max(C.shY - 7, -48);
    const up = [side * (C.sw - 4), top], fwd = [side * 2, top - 2];
    const eUp = [side * (C.sw + 3), C.shY - 2];
    if (t < 0.4) {
      const b = smooth(t / 0.4);
      a.h = lerp2(G[i], up, b); a.e = lerp2(a.e, eUp, b);
    } else if (t < 0.6) {
      const b = smooth((t - 0.4) / 0.2);
      a.h = lerp2(up, fwd, b); a.e = lerp2(eUp, [side * (C.sw - 1), C.shY - 4], b);
    } else {
      const b = smooth((t - 0.6) / 0.4);
      a.h = lerp2(fwd, G[i], b); a.e = lerp2([side * (C.sw - 1), C.shY - 4], a.e, b);
    }
    a.front = t > 0.12 && t < 0.92; a.over = true;
    if (t < 0.52) sk.props.push({ type: 'bottle', x: a.h[0], y: a.h[1] - 2, over: false });
    sk.sh[0] -= side * (t < 0.4 ? t / 0.4 : max(0, 1 - (t - 0.4) / 0.4));
  } else if (type === 'stick') {
    const a = sk.arms[i];
    const L = C.big ? 17 : 15;
    const raiseH = [side * (C.sw + 1), C.shY - 4], swingH = [side * (C.sw + 11), C.shY + 2];
    const rest = side > 0 ? 1.15 : Math.PI - 1.15; // pointing down-out
    const upA = side > 0 ? -1.75 : -Math.PI + 1.75; // up and slightly back over the head
    const outA = side > 0 ? 0.05 : Math.PI - 0.05;
    let ang;
    if (t < 0.35) { const b = smooth(t / 0.35); a.h = lerp2(G[i], raiseH, b); ang = lerp(rest, upA, b); }
    else if (t < 0.6) { const b = smooth((t - 0.35) / 0.25); a.h = lerp2(raiseH, swingH, b); ang = lerp(upA, outA, b); }
    else { const b = smooth((t - 0.6) / 0.4); a.h = lerp2(swingH, G[i], b); ang = lerp(outA, rest, b); }
    a.e = [lerp(sk.sh[0] + side * C.sw, a.h[0], 0.5) + side * 2, lerp(sk.sh[1] + 3, a.h[1], 0.5) + 2];
    a.front = true; a.over = true;
    let x1 = a.h[0] + cos(ang) * L, y1 = a.h[1] + sin(ang) * L;
    if (y1 < -54) { const k = (a.h[1] + 54) / (a.h[1] - y1); x1 = a.h[0] + (x1 - a.h[0]) * k; y1 = -54; }
    sk.props.push({ type: 'stick', x0: a.h[0] - cos(ang) * 2, y0: a.h[1] - sin(ang) * 2, x1, y1, over: false });
    if (t > 0.45 && t < 0.62) sk.props.push({ type: 'whoosh', x: x1, y: y1 + 3, d: side, over: true });
    sk.sh[0] += side * 1.5 * env(t, 0.35, 0.6);
  } else if (type === 'hit') {
    // dir = the direction the blow pushes this rider
    const e = t < 0.15 ? smooth(t / 0.15) : smooth(max(0, 1 - (t - 0.15) / 0.85));
    sk.sh[0] += side * 4 * e; sk.sh[1] += 2 * e;
    sk.hd = [side * 1.5 * e, sk.hd[1] + 1.5 * e];
    sk.hip[0] += side * e;
    for (let j = 0; j < 2; j++) {
      const s2 = j ? 1 : -1;
      const a = sk.arms[j];
      const hT = [s2 * (C.sw + 7) + side * 3, max(C.shY - 7, -50)];
      const n = armTo(C, sk, s2, lerp2(G[j], hT, e), 2 + 2 * e, 1 - 3 * e);
      a.s = n.s; a.e = n.e; a.h = n.h; a.front = e > 0.5;
      const l = sk.legs[j];
      l.f = [l.f[0] + s2 * 3 * e, l.f[1] - 3 * e];
      l.k = [l.k[0] + s2 * 2 * e, l.k[1] - 2 * e];
    }
    if (e > 0.3) {
      sk.props.push({ type: 'star', x: -side * (C.sw + 4), y: max(C.shY - 6, -51), over: true });
      sk.props.push({ type: 'star', x: -side * (C.sw - 1), y: max(C.shY - 10, -52) + (t > 0.4 ? 2 : 0), over: true });
      sk.props.push({ type: 'drop', x: side * (C.sw - 1), y: C.shY - 10, over: true });
    }
  }
  void lean;
  return sk;
}

function trickSkel(C, d) {
  const t = d.t;
  const name = d.trick;
  let sk;
  if (name === 'No-Hander') {
    sk = airSkel(C);
    const e = env(t, 0.3, 0.72);
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, a = sk.arms[j];
      a.h = lerp2(a.h, [s * (C.sw + 12), max(C.shY - 9, -51)], e);
      a.e = lerp2(a.e, [s * (C.sw + 6), C.shY - 1], e);
      a.front = e > 0.4;
    }
    sk.sh[1] -= e;
  } else if (name === 'Can-Can') {
    sk = airSkel(C);
    const e = env(t, 0.3, 0.7);
    const l = sk.legs[0];
    l.k = lerp2(l.k, [3, C.hipY - 4], e);
    l.f = lerp2(l.f, [C.ww + (C.big ? 22 : 17), C.hipY - 8], e);
    l.front = e > 0.25; l.sole = e > 0.5; l.short = 0.85;
    sk.sh[0] -= 2.5 * e; sk.hip[0] -= e;
  } else if (name === 'Superman') {
    // only the lead-in / landing frames come here; the stretched-out middle is
    // composited in supermanFrame()
    sk = airSkel(C);
    const e = env(t, 0.3, 0.7);
    sk.hip[1] -= 2 * e;
  } else if (name === 'Tail Whip') {
    sk = airSkel(C, true);
    const yaw = smooth(clamp(t * 1.1 - 0.05, 0, 1)) * TAU;
    sk.bike.yaw = yaw;
    sk.bike.phase = undefined;
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, l = sk.legs[j];
      l.f = [s * (C.footX + 3), -15]; l.k = [s * (C.ww + 3), C.hipY + 5];
    }
  } else { // Backflip (rotation applied after painting)
    sk = airSkel(C, true);
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1, l = sk.legs[j];
      l.f = [s * (C.footX + 1), -12]; l.k = [s * (C.ww + 3), C.hipY + 4];
    }
    sk.sh[1] += 3; sk.bike.phase = 0.25;
  }
  return sk;
}

// ---------------------------------------------------------------- frames
function describe(pose) {
  pose = pose || {};
  const a = pose.action, tr = pose.trick;
  const lq = clamp(round((pose.lean || 0) * 2), -2, 2);
  const q = (t, n) => clamp(floor((t || 0) * n), 0, n - 1);
  if (a && a.type === 'crash') {
    const n = 12, k = q(a.t, n);
    return { key: 'C' + k + (a.dir < 0 ? 'L' : 'R'), kind: 'crash', t: (k + 0.5) / n, dir: a.dir < 0 ? -1 : 1 };
  }
  if (tr && tr.name) {
    const n = tr.name === 'Backflip' ? 16 : 12, k = q(tr.t, n);
    return { key: 'T' + tr.name + k + '|' + lq, kind: 'trick', trick: tr.name, t: (k + 0.5) / n, lq };
  }
  if (a && a.type) {
    const n = 10, k = q(a.t, n);
    return { key: 'A' + a.type + (a.dir < 0 ? 'L' : 'R') + k + '|' + lq + (pose.tuck ? 't' : ''), kind: 'action', action: a, t: (k + 0.5) / n, lq, tuck: !!pose.tuck };
  }
  if (pose.air) return { key: 'R|' + lq, kind: 'air', lq };
  if (pose.tuck) return { key: 'K|' + lq, kind: 'tuck', lq };
  const pf = floor((((pose.pedal || 0) % 1) + 1) % 1 * 6) % 6;
  return { key: 'P' + pf + '|' + lq, kind: 'ride', ph: pf / 6, lq };
}

function skeletonFor(C, d) {
  const yaw = -(d.lq || 0) * 0.05;
  switch (d.kind) {
    case 'ride': return baseSkel(C, d.ph, { yaw });
    case 'tuck': { const sk = baseSkel(C, 0.25, { hipDy: -3, shDy: 7, hdDy: 1, bend: 5, sway: 0, kneeOut: 2, yaw }); return sk; }
    case 'air': { const sk = airSkel(C); sk.bike.yaw = yaw; return sk; }
    case 'action': return actionSkel(C, d, d.lq);
    case 'trick': return trickSkel(C, d);
  }
  return baseSkel(C, 0);
}

// shear rows sideways for leaning (pivot at ground contact)
function shearImage(p, k) {
  if (!k) return p.img;
  const out = new ImageData(p.w, p.h);
  const o32 = new Uint32Array(out.data.buffer);
  for (let y = 0; y < p.h; y++) {
    const s = round(k * (p.oy - y));
    const row = y * p.w;
    for (let x = 0; x < p.w; x++) {
      const sx = x - s;
      if (sx >= 0 && sx < p.w) o32[row + x] = p.px[row + sx];
    }
  }
  return out;
}

function imgToCanvas(img) {
  const c = makeCanvas(img.width, img.height);
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

// draw canvas `src` (origin OX,OY) rotated by ang around local point (px,py), then moved by (tx,ty)
function blitRot(ctx, src, ang, px, py, tx, ty, sy = 1) {
  ctx.save();
  ctx.translate(OX + px + tx, OY + py + ty);
  ctx.rotate(ang);
  ctx.scale(1, sy);
  ctx.drawImage(src, -OX - px, -OY - py);
  ctx.restore();
}

function crashFrame(C, d) {
  const t = d.t, dir = d.dir;
  const s = smooth(min(1, t / 0.78));
  // bike: swings side-on and topples over
  const bp = new Px(C.pal);
  drawBike(bp, C, { yaw: dir * 1.1, dx: 0, dy: 0, barsYaw: true });
  // rider: star-shaped tumble pose, no bike
  const sk = baseSkel(C, 0.25, { sway: 0 });
  sk.bike = null;
  for (let j = 0; j < 2; j++) {
    const sd = j ? 1 : -1;
    const a = sk.arms[j];
    const n = armTo(C, sk, sd, [sd * (C.sw + 9), C.shY - 1], 3, -2);
    a.s = n.s; a.e = n.e; a.h = n.h; a.front = true;
    const l = sk.legs[j];
    l.f = [sd * (C.ww + 7), -6]; l.k = [sd * (C.ww + 4), -14]; l.sole = true;
  }
  const rp = paintRider(C, sk);
  const c = makeCanvas(FW, FH);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const bc = imgToCanvas(bp.img), rc = imgToCanvas(rp.img);
  const fall = smooth(min(1, t * 2.2));
  blitRot(ctx, bc, dir * fall * 1.45, dir * 6, -1, -dir * 11 * s, 0, 1 - 0.25 * fall);
  const ang = dir * s * (TAU + Math.PI / 2);
  const cx = dir * (6 + 17 * s), cy = (C.big ? 7 : 4) + 7 * s - sin(Math.PI * s) * 5;
  blitRot(ctx, rc, ang, 0, -28, cx, cy);
  if (t > 0.8) {
    const sp = new Px(C.pal);
    const ph = (t - 0.8) * 30;
    for (let k = 0; k < 3; k++) {
      const a = ph + k * TAU / 3;
      drawProp(sp, C, { type: 'star', x: cx + dir * 14 + cos(a) * 7, y: -38 + sin(a) * 2 });
    }
    ctx.drawImage(imgToCanvas(sp.img), 0, 0);
  }
  return { c, anchor: null };
}

// Superman: the bike swings three-quarter side-on and the rider's whole body is
// stretched out flat from the handlebars, legs flying back (arcade readability over
// strict chase-cam geometry; the trick reads instantly as the classic silhouette).
function supermanFrame(C, d) {
  const e = env(d.t, 0.3, 0.7);
  const yaw = -0.85 * e;
  const bp = new Px(C.pal);
  drawBike(bp, C, { yaw, dx: 0, dy: 0, phase: 0.25, barsYaw: true });
  // stretched rider, no bike: arms straight up to the bars, legs straight down together
  const sk = {
    bike: null, hip: [0, C.hipY + 1], sh: [0, C.shY + 2], hd: [0, 0], props: [],
    arms: [], legs: [],
  };
  const handY = C.shY - (C.big ? 8 : 9);
  for (let j = 0; j < 2; j++) {
    const s = j ? 1 : -1;
    sk.arms[j] = armTo(C, sk, s, [s * 4, handY], -1, -3);
    sk.legs[j] = { k: [s * (C.ww - 1), -14], f: [s * (C.big ? 5 : 3), -1], sole: true, short: 0.9 };
  }
  const rp = paintRider(C, sk);
  const c = makeCanvas(FW, FH);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(imgToCanvas(bp.img), 0, 0);
  const G = gripPos(C);
  const barY = round((G[0][1] + G[1][1]) / 2);
  const ang = (Math.PI / 2) * 0.82 * e;
  blitRot(ctx, imgToCanvas(rp.img), ang, 0, handY, 0, barY - handY - 2);
  return { c, anchor: null };
}

function buildFrame(C, d) {
  if (d.kind === 'crash') return crashFrame(C, d);
  if (d.kind === 'trick' && d.trick === 'Superman' && env(d.t, 0.3, 0.7) > 0.15) return supermanFrame(C, d);
  const sk = skeletonFor(C, d);
  const p = paintRider(C, sk);
  const k = (d.lq || 0) * 0.075;
  const img = shearImage(p, k);
  let c = imgToCanvas(img);
  if (d.kind === 'trick' && d.trick === 'Backflip') {
    const r = makeCanvas(FW, FH);
    const ctx = r.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const ang = -smooth(clamp(d.t * 1.12 - 0.06, 0, 1)) * TAU;
    blitRot(ctx, c, ang, 0, -27, 0, 0);
    c = r;
    return { c, anchor: null };
  }
  if (d.kind === 'action' && d.action.type === 'hit' && d.t < 0.2) {
    const ctx = c.getContext('2d');
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(0, 0, FW, FH);
    ctx.globalCompositeOperation = 'source-over';
  }
  // shoulder anchor for the animated oil sparkle
  const ax = sk.sh[0] - C.sw + (C.big ? 6 : 3), ay = sk.sh[1] + (C.big ? 5 : 3);
  return { c, anchor: [ax + round(k * -ay), ay] };
}

function getFrame(C, d) {
  let f = C.cache.get(d.key);
  if (!f) {
    f = buildFrame(C, d);
    if (C.cache.size > 600) C.cache.delete(C.cache.keys().next().value);
    C.cache.set(d.key, f);
  }
  return f;
}

function mip(f, level) {
  f.mips = f.mips || [];
  if (!f.mips[level]) {
    const prev = level === 1 ? f.c : mip(f, level - 1);
    const w = max(1, prev.width >> 1), h = max(1, prev.height >> 1);
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(prev, 0, 0, w, h);
    f.mips[level] = c;
  }
  return f.mips[level];
}

// ---------------------------------------------------------------- public API
export function drawRider(ctx, name, sx, sy, scale, pose, t = 0, clipY) {
  if (!(scale > 0.01)) return;
  const C = CHARS[name] || CHARS.Mack;
  const d = describe(pose);
  const f = getFrame(C, d);
  if (clipY === undefined && pose && pose.clipY !== undefined) clipY = pose.clipY;
  const dw = max(1, round(FW * scale)), dh = max(1, round(FH * scale));
  const dx = round(sx - OX * scale), dy = round(sy - OY * scale);
  let src = f.c;
  if (scale < 0.3) src = mip(f, 2);
  else if (scale < 0.55) src = mip(f, 1);
  const clip = clipY !== undefined && clipY < dy + dh;
  if (clip) {
    if (clipY <= dy) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(dx - 1, dy - 1, dw + 2, clipY - dy + 1);
    ctx.clip();
  }
  const sm = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, dx, dy, dw, dh);
  // animated oily sparkle on the shoulder
  if (f.anchor && scale >= 0.35) {
    const ph = (t * 0.9 + C.idx * 0.37) % 1.7;
    if (ph < 0.3) {
      const u = max(1, round(scale));
      const r = (ph < 0.1 || ph > 0.2 ? 1 : 2) * u;
      const x = round(sx + f.anchor[0] * scale), y = round(sy + f.anchor[1] * scale);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - r, y, r * 2 + u, u);
      ctx.fillRect(x, y - r, u, r * 2 + u);
    }
  }
  ctx.imageSmoothingEnabled = sm;
  if (clip) ctx.restore();
}

const portraitCache = new Map();
function portraitBust(name) {
  let c = portraitCache.get(name);
  if (c) return c;
  const C = CHARS[name] || CHARS.Mack;
  if (C.big) {
    const p = new Px(C.pal, 40, 40, 20, 0);
    p.oval(0, 35, 18, 9, '#'); p.oval(0, 35, 17, 8, 'c'); p.oval(-2, 34, 14, 6, 'd'); p.oval(-5, 31, 5, 2, 'e'); p.dot(-7, 30, 'o');
    p.part(BOOZER_FACE, -12, 2);
    p.part(BOOZER_SMILE, -7, 18);
    c = imgToCanvas(p.img);
  } else {
    // replica of the live game's F5 crew bust (32x44, origin row 20)
    const id = CAST.indexOf(name);
    const p = new Px(C.pal, 32, 44, 16, 20);
    p.oval(0, 10, 12, 10, '#'); p.oval(0, 10, 11, 9, 'C'); p.oval(0, 9, 10, 7, 'D'); p.oval(0, 2, 4, 3, 'B'); p.box(-2, 1, 5, 3, 'c');
    if (id === 1 || id === 4) p.box(-2, 4, 5, 2, 'W');
    if (id === 5) p.shine(-7, 4, 1, 'W');
    const n = (s, cx = 0, cy = 0) => p.part(s, -8 + cx, -14 + cy);
    n(US.face);
    if (id === 1) { n(US.cap, -3, -3); n(US.boxed, 3, 9); }
    if (id === 2) n(US.wave, -2, -3);
    if (id === 3) { n(US.blond, -1, -2); n(['############', '#vNnhN#vNnN#', '.#NNN#d#NN#b'], 4, 7); n(US.whiskers, 3, 10); }
    if (id === 4) { n(US.fade, -1, -3); n(['acb##bbba', 'abcddccb#', '.aabbba#.'], 4, 12); }
    if (id === 5) { n(US.silver, -1, -2); n(['..#####....', '.#llkkll##.', '#jkkjjjkki#', 'ijj#bbc#ji#'], 5, 10); n(['kjjii...iij'], 4, 6); }
    c = imgToCanvas(p.img);
  }
  portraitCache.set(name, c);
  return c;
}

export function drawPortrait(ctx, name, x, y, size = 16) {
  const C = CHARS[name] || CHARS.Mack;
  const c = portraitBust(name);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x + size / 2, y);
  if (C.big) {
    ctx.scale(size / 27, size / 27);
    ctx.drawImage(c, -20, -2);
  } else {
    ctx.scale(size / 21, size / 21);
    ctx.drawImage(c, -16, -2);
  }
  ctx.restore();
}
