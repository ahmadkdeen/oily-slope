// Course minimap and route callouts for the 384x216 HUD canvas.
// Shows the main line, every branch coloured by kind, ramps, and riders as dots.
import { W, PAL } from '../js/palette.js';

const KIND_COL = { shortcut: PAL.pink, trick: PAL.yellow, alt: PAL.aqua };
const KIND_LABEL = { shortcut: 'SHORTCUT!', trick: 'JUMP LINE!', alt: 'ALT LINE' };
const BOX = { x: W - 64, y: 3, w: 61, h: 104 };

export function createMinimap(world, colorsFor = () => ({ main: '#ffffff' })) {
  const polys = world.mapPolylines ? world.mapPolylines() : fallbackPolys(world);
  // Start at the top, finish at the bottom: screen y = -z, screen x = -x keeps handedness.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const all = [polys.main, ...polys.branches.map((b) => b.pts)];
  for (const pts of all) for (const [x, z] of pts) {
    const sx = -x, sy = -z;
    if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
  }
  const pad = 5;
  const scale = Math.min((BOX.w - pad * 2) / (maxX - minX || 1), (BOX.h - pad * 2) / (maxY - minY || 1));
  const ox = BOX.x + (BOX.w - (maxX - minX) * scale) / 2, oy = BOX.y + (BOX.h - (maxY - minY) * scale) / 2;
  const proj = (x, z) => [ox + (-x - minX) * scale, oy + (-z - minY) * scale];

  // Pre-render the static map once.
  const base = document.createElement('canvas');
  base.width = W; base.height = BOX.y + BOX.h + 2;
  {
    const c = base.getContext('2d');
    c.fillStyle = PAL.ink; roundRect(c, BOX.x - 1, BOX.y - 1, BOX.w + 2, BOX.h + 2, 5); c.fill();
    c.fillStyle = 'rgba(32,32,84,0.82)'; roundRect(c, BOX.x + 1, BOX.y + 1, BOX.w - 2, BOX.h - 2, 4); c.fill();
    const line = (pts, col, w) => {
      c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round';
      c.beginPath();
      pts.forEach(([x, z], i) => { const [px, py] = proj(x, z); i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke();
    };
    line(polys.main, PAL.ink, 4);
    for (const b of polys.branches) line(b.pts, PAL.ink, 3.5);
    for (const b of polys.branches) line(b.pts, KIND_COL[b.kind] || PAL.lime, 1.6);
    line(polys.main, PAL.cream, 2);
    for (const j of world.jumps || []) {
      const [px, py] = proj(j.x, j.z);
      c.fillStyle = PAL.orange; c.fillRect(Math.round(px) - 1, Math.round(py) - 1, 2, 2);
    }
    const [fx, fy] = proj(...polys.main[polys.main.length - 1]);
    c.fillStyle = PAL.cream; c.fillRect(Math.round(fx) - 3, Math.round(fy) - 1, 6, 3);
    c.fillStyle = PAL.ink; c.fillRect(Math.round(fx) - 3, Math.round(fy) - 1, 2, 1); c.fillRect(Math.round(fx) + 1, Math.round(fy) - 1, 2, 1);
    c.fillRect(Math.round(fx) - 1, Math.round(fy), 2, 1);
  }

  // Map position computed directly (no array allocation).
  function dot(ctx, r, me, t) {
    const px = ox + (-r.pos.x - minX) * scale, py = oy + (-r.pos.z - minY) * scale;
    const s = me ? 4 : 3;
    const x0 = Math.round(px - s / 2), y0 = Math.round(py - s / 2);
    ctx.fillStyle = PAL.ink; ctx.fillRect(x0 - 1, y0 - 1, s + 2, s + 2);
    ctx.fillStyle = me && Math.floor(t * 4) % 2 ? PAL.cream : colorsFor(r.name).main;
    ctx.fillRect(x0, y0, s, s);
  }

  const branchById = new Map((world.branches || []).map((b) => [b.id, b]));
  let callout = null; // { text, name, col, t0, tip }
  // v2.8: what each weapon does, shown under the upgrade / downgrade callout
  const TIP = {
    'Shove': 'F PUSHES A RIDER BESIDE YOU', 'Punch': 'F PUNCHES A RIDER BESIDE YOU', 'Kick': 'F KICKS: CAN KNOCK RIDERS DOWN',
    'Stick': 'F SWINGS: EVERY HIT WIPES THEM OUT', 'Bottle': 'F THROWS AT A RIDER AHEAD: A HIT WIPES THEM OUT',
    'Oil Can': 'F THROWS: HIT = WIPEOUT, MISS = OIL SLICK ON THE TRACK',
  };
  const tipOf = (item) => TIP[item] || '';
  let clock = 0;

  return {
    update(dt, race, humanId) {
      clock += dt;
      const trickEv = (race.events || []).find((e) => e.type === 'trickReward' && e.id === humanId);
      for (const e of race.events || []) {
        if (e === trickEv) {
          callout = { text: `NEW TRICK: ${String(e.trick).toUpperCase()}`, name: `COMBAT UPGRADE  LV ${e.level}  ${String(e.item).toUpperCase()}`, col: PAL.lime, t0: clock, tip: tipOf(e.item) };
        } else if (trickEv && e.type === 'pickup') {
          // the trick reward callout already covers this upgrade
        } else if (e.id === humanId && e.type === 'pickup' && e.upgrade && e.item) {
          callout = { text: 'COMBAT UPGRADE', name: `LV ${e.level}  ${String(e.item).toUpperCase()}`, col: PAL.lime, t0: clock, tip: tipOf(e.item) };
        } else if (e.id === humanId && e.type === 'downgrade') {
          callout = { text: 'COMBAT DOWNGRADE', name: `LV ${e.level}  ${String(e.item || 'SHOVE').toUpperCase()}`, col: PAL.orange, t0: clock, tip: tipOf(e.item || 'Shove') };
        } else if (e.type === 'route' && e.id === humanId && e.branch != null) {
          const b = branchById.get(e.branch) || {};
          const kind = e.kind || b.kind;
          callout = { text: KIND_LABEL[kind] || 'NEW LINE', name: String(e.name || b.name || '').toUpperCase(), col: KIND_COL[kind] || PAL.lime, t0: clock };
        }
      }
    },
    draw(ctx, race, humanId, t) {
      ctx.drawImage(base, 0, 0);
      // Riders: others first, then the human on top (blinking so it is easy to find).
      // No sorted copy and no temporary [x, y] arrays per redraw.
      const rs = race.riders;
      let human = null;
      for (let i = 0; i < rs.length; i++) {
        if (rs[i].id === humanId) { human = rs[i]; continue; }
        dot(ctx, rs[i], false, t);
      }
      if (human) dot(ctx, human, true, t);
      if (callout) {
        const a = clock - callout.t0;
        const life = callout.tip ? 3.4 : 2.4;
        if (a > life) { callout = null; return; }
        const pop = a < 0.3 ? 0.6 + a / 0.75 : 1;
        const alpha = a > life - 0.5 ? 1 - (a - (life - 0.5)) / 0.5 : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(W / 2, 98); // v2.8: below the trick banner / WIPEOUT row, never on it
        ctx.scale(pop, pop);
        ctx.textAlign = 'center';
        ctx.font = '14px "Lilita One", sans-serif';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3; ctx.strokeStyle = PAL.ink; ctx.strokeText(callout.text, 0, 0);
        ctx.fillStyle = callout.col; ctx.fillText(callout.text, 0, 0);
        if (callout.name) {
          ctx.font = '9px "Lilita One", sans-serif';
          ctx.lineWidth = 3; ctx.strokeText(callout.name, 0, 10);
          ctx.fillStyle = PAL.cream; ctx.fillText(callout.name, 0, 10);
        }
        if (callout.tip) {
          ctx.font = '9px "Lilita One", sans-serif';
          ctx.lineWidth = 3; ctx.strokeText(callout.tip, 0, 20);
          ctx.fillStyle = PAL.yellow; ctx.fillText(callout.tip, 0, 20);
        }
        ctx.restore();
      }
    },
  };
}

// Before world.mapPolylines exists: sample the main line with frameAt.
function fallbackPolys(world) {
  const main = [], f = {};
  for (let s = 0; s <= world.finishS; s += 10) { world.frameAt(s, f); main.push([f.x, f.z]); }
  const branches = (world.branches || []).map((b) => ({ id: b.id, kind: b.kind,
    pts: (b.points || []).filter((_, i) => i % 5 === 0).map((p) => [p.x, p.z]) }));
  return { main, branches };
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
