// Shared constants for Downhill Dynasty (Oily Party minigame).
// Owned by the integrator. Modules import from here; do not edit without coordinating.

// Internal render resolution. The canvas is drawn at this size and scaled up
// with nearest-neighbour filtering, like the rest of Oily Party.
export const W = 384;
export const H = 216;

// Oily Party UI palette, lifted from the live game (minigame tiles, banners).
export const PAL = {
  ink: '#191535',      // outlines, darkest
  cream: '#fffdeb',
  paleYellow: '#fffb9d',
  yellow: '#ffdc24',   // oil / gold
  orange: '#fe9621',
  rust: '#b04a23',
  plum: '#632b40',
  lime: '#7bea38',
  green: '#16a162',
  teal: '#0a6260',
  aqua: '#54ffef',
  sea: '#07add3',
  blue: '#3452b7',
  pink: '#ff4060',
  magenta: '#c61d60',
  violet: '#9064de',
  purple: '#4b357c',
  night: '#202054',
  sky: '#b5d4ee',
};

// Skin / muscle shading ramp used by the cast sprites in the live game (hex without #).
export const CAST_PAL = {
  '#': '130c20', X: '2a1128', x: '34132f', a: '29182c', b: '371b2b', c: '3c1e2b', d: '502738',
  e: '69394b', f: '935872', o: 'e4bfd6', w: 'caeafc', W: 'ffffff', v: '6fbee9', V: '93fff6',
  n: '252035', N: '100e19', j: '352c42', J: 'bc88e5', h: '58496d', L: 'aaa0c6', p: '94124f',
  q: 'e90064', r: 'ff3289', s: 'ff91ba', S: 'ffd4df', g: '8f301a', G: 'd64c17', y: 'ff7c23',
  Y: 'ffb541', H: 'ffdb8d',
};

// The Oily Party cast, in the order the live game lists them.
export const CAST = ['Boozer', 'Mack', 'Rio', 'Hank', 'Duke', 'Lou'];

// Fonts shipped in ./art (loaded by index.html via @font-face).
export const FONT_PIXEL = 'Jersey';      // jersey.woff2: HUD numbers, banners
export const FONT_DISPLAY = 'Lilita One'; // lilita-one.woff2: titles
export const FONT_BODY = 'Nunito';        // nunito.woff2: small UI text

// Units: track distances are metres, speeds m/s. HUD shows mph like the reference.
export const MPS_TO_MPH = 2.23694;
