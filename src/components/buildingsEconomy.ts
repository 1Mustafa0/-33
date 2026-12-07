import {
  type Ctx,
  barrel,
  box,
  chimney,
  crate,
  darken,
  doorOn,
  facePt,
  fence,
  flag,
  gableRoof,
  gp,
  groundPatch,
  hash,
  hayBale,
  hipRoof,
  lighten,
  logPile,
  plankStack,
  poly,
  sack,
  smoke,
  windowOn,
} from './buildingKit';
import { awning, boulder, cone, cylinder, dome, stall } from './buildingProps';

export interface TierCtx {
  level: number;
  now: number;
  workers: number;
  hpRatio: number;
  outline: string;
  plinth: (top: string, left: string, right: string, heightPx: number) => void;
  damage: (gx: number, gy: number, elev: number) => void;
  parkedOxCart?: (gx: number, gy: number) => void;
  camel?: (gx: number, gy: number) => void;
  workshop?: { craftedTools: number; forgedWeapons: number; ironStock: number; cartActive: boolean };
  handCart?: (gx: number, gy: number, cargo: 'tools' | 'iron_tools') => void;
}

const clampLevel = (l: number) => Math.max(1, Math.min(4, Math.round(l || 1)));

// ======================================================================= QUARRY
function timberCrane(ctx: Ctx, gx: number, gy: number, now: number, active: boolean, scale = 1, wheel = false) {
  const b = gp(gx, gy);
  const hoist = active ? Math.sin(now * 0.0032) * 5 : 0;
  const sway = active ? Math.cos(now * 0.002) * 2 : 0;
  const H = 40 * scale;
  ctx.lineCap = 'round';
  // A-frame legs
  ctx.strokeStyle = '#5b3d20';
  ctx.lineWidth = 2.8 * scale;
  ctx.beginPath();
  ctx.moveTo(b.x - 9 * scale, b.y + 3);
  ctx.lineTo(b.x, b.y - H);
  ctx.moveTo(b.x + 9 * scale, b.y + 3);
  ctx.lineTo(b.x, b.y - H);
  ctx.moveTo(b.x, b.y + 5);
  ctx.lineTo(b.x, b.y - H);
  ctx.stroke();
  // cross brace
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#7b5430';
  ctx.beginPath();
  ctx.moveTo(b.x - 5 * scale, b.y - H * 0.38);
  ctx.lineTo(b.x + 5 * scale, b.y - H * 0.38);
  ctx.stroke();
  // jib
  ctx.strokeStyle = '#6b4a28';
  ctx.lineWidth = 2.4 * scale;
  ctx.beginPath();
  ctx.moveTo(b.x - 6 * scale, b.y - H + 3);
  ctx.lineTo(b.x + 21 * scale + sway, b.y - H + 6);
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(b.x + 2, b.y - H + 2);
  ctx.lineTo(b.x + 15 * scale + sway, b.y - H + 5.5);
  ctx.stroke();
  // pulley + rope + hanging block
  const px = b.x + 20 * scale + sway;
  const py = b.y - H + 7;
  ctx.fillStyle = '#2d2a26';
  ctx.beginPath();
  ctx.arc(px, py, 2, 0, Math.PI * 2);
  ctx.fill();
  const ly = py + 14 * scale + hoist;
  ctx.strokeStyle = '#d6c3a0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, ly);
  ctx.stroke();
  ctx.strokeStyle = '#c9b78f';
  ctx.beginPath();
  ctx.moveTo(px, ly);
  ctx.lineTo(px - 5, ly + 4);
  ctx.moveTo(px, ly);
  ctx.lineTo(px + 5, ly + 4);
  ctx.stroke();
  ctx.fillStyle = '#cfc7b4';
  ctx.fillRect(px - 5.5, ly + 3.5, 11, 7.5);
  ctx.fillStyle = '#a79f8b';
  ctx.fillRect(px - 5.5, ly + 8, 11, 3);
  ctx.strokeStyle = 'rgba(40,30,20,0.5)';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(px - 5.5, ly + 3.5, 11, 7.5);
  if (wheel) {
    // big treadwheel
    const wx = b.x - 2;
    const wy = b.y - H * 0.55;
    const ang = active ? now * 0.0022 : 0.3;
    ctx.fillStyle = 'rgba(40,24,10,0.12)';
    ctx.beginPath();
    ctx.arc(wx, wy, 11 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, 11 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = ang + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + Math.cos(a) * 11 * scale, wy + Math.sin(a) * 11 * scale);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
}

function blockStack(ctx: Ctx, gx: number, gy: number, cols: number, rows: number, color: string, seed: number) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - r; c++) {
      const h = hash(seed, r, c);
      box(ctx, gx + (c + r * 0.5) * 0.3, gy, 0.28, 0.2, 5.4 + r * 5.4, lighten(color, (h - 0.5) * 0.12), {
        elev: r * 5.4,
        tex: 'ashlar',
        course: 5,
        block: 0.3,
        noShadow: r > 0,
      });
    }
  }
}

export function drawQuarry(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  groundPatch(ctx, gx, gy, 3.1, 3.1, '#9d957f', 11);
  groundPatch(ctx, gx + 0.15, gy + 0.3, 2.0, 1.9, '#867e69', 12, 0.55);

  // ---- the rock face being cut. Level = how many terraces have been carved out of it.
  const rough = '#857d6b';
  const cut = '#aaa18c';
  box(ctx, gx - 0.8, gy - 0.95, 1.7, 1.15, 40, rough, { tex: 'rubble', seed: 3 });
  box(ctx, gx + 0.3, gy - 1.0, 1.1, 0.9, 30, rough, { tex: 'rubble', seed: 8 });
  if (L === 1) {
    box(ctx, gx - 0.15, gy - 0.5, 1.5, 0.9, 16, rough, { tex: 'rubble', seed: 5 });
  } else {
    box(ctx, gx - 0.2, gy - 0.5, 1.6, 0.95, 22, cut, { tex: 'ashlar', seed: 4 });
    box(ctx, gx + 0.05, gy - 0.12, 1.2, 0.5, L >= 3 ? 12 : 9, lighten(cut, 0.08), { tex: 'ashlar', seed: 6 });
    if (L >= 3) box(ctx, gx + 0.25, gy + 0.2, 0.9, 0.3, 4.5, lighten(cut, 0.12), { tex: 'ashlar' });
  }
  // drill / wedge marks on the freshly cut upper edge
  ctx.strokeStyle = 'rgba(30,22,14,0.6)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 5 + L; i++) {
    const p = gp(gx - 1.55 + i * 0.28, gy - 0.4, 40);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.4, p.y + 2.6);
    ctx.stroke();
  }

  // ---- boulders / spoil
  const bl = (dx: number, dy: number, r: number, s: number) => {
    const p = gp(gx + dx, gy + dy);
    boulder(ctx, p.x, p.y, r, '#948c78', s);
  };
  bl(-1.2, 0.2, 5.2, 1);
  bl(-1.0, 0.55, 3.6, 2);
  bl(1.15, 0.85, 4.2, 3);

  // ---- tool / foreman buildings by level
  if (L === 1) {
    const hut = box(ctx, gx + 1.0, gy - 0.35, 0.85, 0.75, 12, '#a1763f', { tex: 'plank', seed: 2 });
    doorOn(ctx, hut, 'L', 0.5, 0.3, 9, { color: '#3d2713', frame: '#6d4b27' });
    gableRoof(ctx, gx + 1.0, gy - 0.35, 0.85, 0.75, 12, 8, { kind: 'thatch', color: '#c9a557' }, { axis: 'x', overhang: 0.1, gableColor: '#a1763f', gableTex: 'plank' });
    timberCrane(ctx, gx - 0.15, gy + 0.25, t.now, active, 0.9);
    blockStack(ctx, gx + 0.35, gy + 0.78, 2, 1, '#bdb4a0', 1);
  } else if (L === 2) {
    const hut = box(ctx, gx + 1.0, gy - 0.4, 0.95, 0.85, 14, '#a67c44', { tex: 'plank', seed: 5 });
    doorOn(ctx, hut, 'L', 0.35, 0.28, 10, { color: '#3d2713', frame: '#6d4b27' });
    windowOn(ctx, hut, 'R', 0.5, 6, 0.22, 5, { shutter: '#5a3d22' });
    gableRoof(ctx, gx + 1.0, gy - 0.4, 0.95, 0.85, 14, 9, { kind: 'shingle', color: '#8a5a33' }, { axis: 'x', overhang: 0.09, gableColor: '#a67c44', gableTex: 'plank' });
    timberCrane(ctx, gx - 0.1, gy + 0.3, t.now, active, 1, true);
    blockStack(ctx, gx + 0.2, gy + 0.85, 3, 2, '#c4bba7', 2);
  } else if (L === 3) {
    const house = box(ctx, gx + 0.95, gy - 0.4, 1.05, 0.92, 20, '#b3aa95', { tex: 'ashlar', seed: 7 });
    doorOn(ctx, house, 'L', 0.32, 0.26, 12, { arch: true, color: '#3a2715' });
    windowOn(ctx, house, 'L', 0.72, 10, 0.18, 7, { lit: true, shutter: '#4f6f8f' });
    windowOn(ctx, house, 'R', 0.5, 10, 0.2, 7, { lit: true, shutter: '#4f6f8f' });
    gableRoof(ctx, gx + 0.95, gy - 0.4, 1.05, 0.92, 20, 11, { kind: 'slate', color: '#59606b' }, { axis: 'x', overhang: 0.08, gableColor: '#b3aa95' });
    chimney(ctx, gx + 0.62, gy - 0.5, 0.18, 24, 36);
    smoke(ctx, gp(gx + 0.62, gy - 0.5, 38).x, gp(gx + 0.62, gy - 0.5, 38).y, t.now, 0.5);
    timberCrane(ctx, gx - 0.05, gy + 0.3, t.now, active, 1.15, true);
    // rails + cart
    for (const off of [0.58, 0.72]) {
      const a = gp(gx - 0.6, gy + off + 0.4);
      const c = gp(gx + 1.3, gy + off + 0.4);
      ctx.strokeStyle = '#3b3f46';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const p = gp(gx - 0.55 + i * 0.25, gy + 1.0);
      ctx.strokeStyle = '#6b4a28';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x - 2, p.y + 1.5);
      ctx.lineTo(p.x + 3, p.y - 1.5);
      ctx.stroke();
    }
    box(ctx, gx + 0.6, gy + 1.05, 0.5, 0.36, 7, '#5f4a30', { tex: 'plank' });
    blockStack(ctx, gx + 0.5, gy + 1.05, 1, 1, '#c8bfab', 3);
    blockStack(ctx, gx - 0.9, gy + 0.78, 3, 3, '#c9c0ac', 4);
  } else {
    // Level 4: masonry works hall with arched door, stone gantry and paved yard.
    groundPatch(ctx, gx + 0.15, gy + 0.55, 2.4, 1.4, '#b9b09b', 14, 0.9);
    const hall = box(ctx, gx + 0.85, gy - 0.4, 1.3, 1.0, 24, '#c3baa5', { tex: 'ashlar', seed: 9, block: 0.42 });
    box(ctx, gx + 0.85, gy - 0.4, 1.38, 1.08, 25.5, '#d8cfba', { elev: 22.5, noShadow: true });
    doorOn(ctx, hall, 'L', 0.3, 0.2, 15, { arch: true, color: '#3a2715', double: true, step: true });
    windowOn(ctx, hall, 'L', 0.72, 11, 0.15, 9, { lit: true, arch: true });
    windowOn(ctx, hall, 'R', 0.3, 11, 0.14, 9, { lit: true });
    windowOn(ctx, hall, 'R', 0.7, 11, 0.14, 9, { lit: true });
    gableRoof(ctx, gx + 0.85, gy - 0.4, 1.3, 1.0, 25.5, 13, { kind: 'slate', color: '#4c5666' }, { axis: 'x', overhang: 0.09, gableColor: '#c3baa5' });
    chimney(ctx, gx + 0.45, gy - 0.55, 0.2, 30, 44, '#a99f8b');
    smoke(ctx, gp(gx + 0.45, gy - 0.55, 46).x, gp(gx + 0.45, gy - 0.55, 46).y, t.now, 0.5);
    flag(ctx, gp(gx + 1.2, gy - 0.65, 38).x, gp(gx + 1.2, gy - 0.65, 38).y, 14, '#1f5aa6', t.now);
    // stone gantry (two piers + lintel) over the loading yard with a hanging block
    const pL = box(ctx, gx - 0.65, gy + 0.55, 0.28, 0.28, 34, '#b7ae99', { tex: 'ashlar', course: 5, block: 0.2 });
    const pR = box(ctx, gx + 0.55, gy + 0.55, 0.28, 0.28, 34, '#b7ae99', { tex: 'ashlar', course: 5, block: 0.2 });
    void pL;
    void pR;
    box(ctx, gx - 0.05, gy + 0.55, 1.5, 0.3, 40, '#c4bba7', { elev: 34, tex: 'ashlar', noShadow: true, course: 3, block: 0.3 });
    const h = active ? Math.sin(t.now * 0.003) * 4 : 0;
    const top = gp(gx - 0.05, gy + 0.55, 34);
    ctx.strokeStyle = '#d6c3a0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x, top.y + 16 + h);
    ctx.stroke();
    ctx.fillStyle = '#d2cab6';
    ctx.fillRect(top.x - 6, top.y + 15 + h, 12, 8);
    ctx.fillStyle = '#a79f8b';
    ctx.fillRect(top.x - 6, top.y + 20 + h, 12, 3);
    blockStack(ctx, gx - 1.0, gy + 0.95, 3, 3, '#d2cab6', 5);
    blockStack(ctx, gx + 0.35, gy + 1.15, 3, 2, '#d2cab6', 6);
    // lamp posts
    for (const dx of [-0.2, 1.2]) {
      const p = gp(gx + dx, gy + 1.25);
      ctx.strokeStyle = '#2b2b2b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - 18);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 19.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (!active && t.parkedOxCart && L < 4) t.parkedOxCart(gx + 1.2, gy + 1.15);
  t.damage(gx, gy - 0.4, 44);
}

// ======================================================================= LUMBER CAMP
export function drawLumber(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  groundPatch(ctx, gx, gy, 3.1, 3.1, '#7d6a45', 21);
  groundPatch(ctx, gx - 0.1, gy + 0.2, 2.2, 2.0, '#9b8559', 22, 0.6); // sawdust

  const stump = (dx: number, dy: number, r = 3.4) => {
    const p = gp(gx + dx, gy + dy);
    ctx.fillStyle = 'rgba(15,10,5,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 1, p.y, r + 1, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a4724';
    ctx.fillRect(p.x - r, p.y - 5, r * 2, 5);
    ctx.fillStyle = '#d9b27a';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 5, r, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(100,60,20,0.6)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 5, r * 0.55, r * 0.28, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  const axeBlock = (dx: number, dy: number) => {
    stump(dx, dy, 4);
    const p = gp(gx + dx, gy + dy, 5);
    ctx.strokeStyle = '#7a5530';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p.x + 1, p.y - 1);
    ctx.lineTo(p.x + 6, p.y - 12);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(p.x + 5, p.y - 12);
    ctx.lineTo(p.x + 10, p.y - 11);
    ctx.lineTo(p.x + 7.5, p.y - 8);
    ctx.closePath();
    ctx.fill();
  };

  stump(-1.25, 0.9);
  stump(1.15, 1.1, 3);

  if (L === 1) {
    const cab = box(ctx, gx - 0.35, gy - 0.4, 1.0, 0.85, 13, '#8b5c32', { tex: 'log', seed: 3 });
    doorOn(ctx, cab, 'L', 0.5, 0.32, 10, { color: '#34210f', frame: '#5a3d22' });
    gableRoof(ctx, gx - 0.35, gy - 0.4, 1.0, 0.85, 13, 9, { kind: 'thatch', color: '#b99a52' }, { axis: 'y', overhang: 0.12, gableColor: '#8b5c32', gableTex: 'plank' });
    logPile(ctx, gx + 0.95, gy - 0.35, 0.9, 3, 'x');
    axeBlock(0.5, 0.65);
    logPile(ctx, gx - 0.5, gy + 0.95, 0.8, 2, 'x');
  } else if (L === 2) {
    const cab = box(ctx, gx - 0.45, gy - 0.45, 1.35, 1.0, 15, '#8b5c32', { tex: 'log', seed: 4 });
    doorOn(ctx, cab, 'L', 0.28, 0.2, 11, { color: '#34210f', frame: '#5a3d22', step: true });
    windowOn(ctx, cab, 'L', 0.68, 7, 0.17, 6, { lit: true, shutter: '#4c6b3a' });
    windowOn(ctx, cab, 'R', 0.5, 7, 0.22, 6, { lit: true, shutter: '#4c6b3a' });
    gableRoof(ctx, gx - 0.45, gy - 0.45, 1.35, 1.0, 15, 11, { kind: 'plank', color: '#7a5231' }, { axis: 'x', overhang: 0.1, gableColor: '#8b5c32', gableTex: 'plank', vent: true });
    chimney(ctx, gx - 0.9, gy - 0.55, 0.2, 18, 33);
    smoke(ctx, gp(gx - 0.9, gy - 0.55, 35).x, gp(gx - 0.9, gy - 0.55, 35).y, t.now, 0.4);
    logPile(ctx, gx + 0.95, gy - 0.45, 1.0, 4, 'x');
    axeBlock(0.35, 0.7);
    // sawhorse with a log on it
    const sh = gp(gx - 0.5, gy + 0.9);
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (const dx of [-9, 9]) {
      ctx.moveTo(sh.x + dx - 3, sh.y);
      ctx.lineTo(sh.x + dx, sh.y - 7);
      ctx.moveTo(sh.x + dx + 3, sh.y);
      ctx.lineTo(sh.x + dx, sh.y - 7);
    }
    ctx.stroke();
    ctx.strokeStyle = '#8a5a2e';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sh.x - 13, sh.y - 9);
    ctx.lineTo(sh.x + 13, sh.y - 9);
    ctx.stroke();
    ctx.lineCap = 'butt';
    plankStack(ctx, gx + 1.15, gy + 0.35, 0.55, 0.3, 2);
  } else if (L === 3) {
    // foreman cabin + open pit-saw shed
    const cab = box(ctx, gx - 0.95, gy - 0.65, 0.95, 0.85, 17, '#8f6236', { tex: 'log', seed: 6 });
    doorOn(ctx, cab, 'L', 0.35, 0.22, 11, { color: '#34210f', frame: '#5a3d22' });
    windowOn(ctx, cab, 'R', 0.5, 8, 0.2, 6, { lit: true, shutter: '#4c6b3a' });
    gableRoof(ctx, gx - 0.95, gy - 0.65, 0.95, 0.85, 17, 10, { kind: 'shingle', color: '#6e4a2a' }, { axis: 'y', overhang: 0.1, gableColor: '#8f6236' });
    chimney(ctx, gx - 1.2, gy - 0.8, 0.18, 20, 32);
    smoke(ctx, gp(gx - 1.2, gy - 0.8, 34).x, gp(gx - 1.2, gy - 0.8, 34).y, t.now, 0.4);
    // sawmill shed on posts
    const sx = gx + 0.4;
    const sy = gy - 0.05;
    box(ctx, sx, sy, 1.55, 1.15, 3, '#9a7a4a', { tex: 'plank', noShadow: false });
    // saw frame + log on carriage (visible beneath the roof)
    const c = gp(sx, sy, 3);
    ctx.fillStyle = '#7a4f28';
    ctx.strokeStyle = '#3d2713';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.roundRect(c.x - 16, c.y - 9, 30, 6, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e1bd84';
    ctx.beginPath();
    ctx.ellipse(c.x + 14, c.y - 6, 1.8, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    const sawY = active ? Math.sin(t.now * 0.012) * 3 : 0;
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c.x - 2, c.y - 24);
    ctx.lineTo(c.x - 2, c.y - 4);
    ctx.moveTo(c.x + 5, c.y - 24);
    ctx.lineTo(c.x + 5, c.y - 4);
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(c.x + 1.5, c.y - 22 + sawY);
    ctx.lineTo(c.x + 1.5, c.y - 8 + sawY);
    ctx.stroke();
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const p0 = gp(sx + dx * 0.72, sy + dy * 0.52, 3);
      ctx.strokeStyle = '#5a3d22';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p0.x, p0.y - 26);
      ctx.stroke();
    }
    gableRoof(ctx, sx, sy, 1.55, 1.15, 29, 11, { kind: 'plank', color: '#7a5231' }, { axis: 'x', overhang: 0.1, gableColor: '#8b5c32' });
    plankStack(ctx, gx - 0.45, gy + 0.95, 0.9, 0.38, 3);
    plankStack(ctx, gx + 0.6, gy + 1.05, 0.7, 0.34, 2);
    logPile(ctx, gx + 1.25, gy - 0.9, 0.8, 3, 'y');
    axeBlock(-0.3, 0.55);
  } else {
    // Level 4: timber-frame sawmill with tile roof, log ramp, hoist, many plank racks
    const mill = box(ctx, gx - 0.15, gy - 0.5, 1.7, 1.15, 28, '#d8c9a8', { tex: 'timber', frame: '#4a3220', seed: 9 });
    box(ctx, gx - 0.15, gy - 0.5, 1.78, 1.23, 4, '#8a8473', { tex: 'rubble', noShadow: true, noTop: true });
    doorOn(ctx, mill, 'L', 0.3, 0.3, 17, { color: '#3d2713', frame: '#5a3d22', double: true, step: true });
    windowOn(ctx, mill, 'L', 0.7, 14, 0.16, 9, { lit: true, shutter: '#2d4f7a' });
    windowOn(ctx, mill, 'R', 0.28, 14, 0.14, 9, { lit: true, shutter: '#2d4f7a' });
    windowOn(ctx, mill, 'R', 0.68, 14, 0.14, 9, { lit: true, shutter: '#2d4f7a' });
    gableRoof(ctx, gx - 0.15, gy - 0.5, 1.7, 1.15, 28, 14, { kind: 'tile', color: '#9c4a2c' }, { axis: 'x', overhang: 0.1, gableColor: '#d8c9a8', gableTex: 'timber', vent: true });
    chimney(ctx, gx - 0.75, gy - 0.65, 0.2, 30, 46);
    smoke(ctx, gp(gx - 0.75, gy - 0.65, 48).x, gp(gx - 0.75, gy - 0.65, 48).y, t.now, 0.6);
    flag(ctx, gp(gx + 0.55, gy - 0.5, 38).x, gp(gx + 0.55, gy - 0.5, 38).y, 12, '#1f5aa6', t.now);
    // inclined log ramp + hoist beam
    const r0 = gp(gx + 1.0, gy + 0.55, 0);
    const r1 = gp(gx + 0.55, gy + 0.2, 10);
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(r0.x, r0.y);
    ctx.lineTo(r1.x, r1.y);
    ctx.stroke();
    ctx.strokeStyle = '#a07242';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(r0.x, r0.y - 1);
    ctx.lineTo(r1.x, r1.y - 1);
    ctx.stroke();
    const along = active ? (t.now * 0.0004) % 1 : 0.4;
    const lp = { x: r0.x + (r1.x - r0.x) * along, y: r0.y + (r1.y - r0.y) * along - 4 };
    ctx.strokeStyle = '#8a5a2e';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lp.x - 8, lp.y - 3);
    ctx.lineTo(lp.x + 8, lp.y + 3);
    ctx.stroke();
    ctx.lineCap = 'butt';
    plankStack(ctx, gx - 0.95, gy + 0.8, 0.95, 0.4, 4);
    plankStack(ctx, gx + 0.05, gy + 1.0, 0.95, 0.4, 3);
    plankStack(ctx, gx - 1.2, gy + 0.15, 0.4, 0.8, 3);
    logPile(ctx, gx + 1.25, gy - 0.9, 0.8, 4, 'y');
    axeBlock(-0.2, 0.52);
  }
  t.damage(gx - 0.2, gy - 0.4, 46);
}

// ======================================================================= FARM
function cropRows(ctx: Ctx, gx: number, gy: number, x0: number, x1: number, rows: number[], now: number, ripeness: number, seed: number) {
  for (const ry of rows) {
    // furrow strip
    const a = gp(gx + x0, gy + ry - 0.11);
    const b = gp(gx + x1, gy + ry - 0.11);
    const c = gp(gx + x1, gy + ry + 0.11);
    const d = gp(gx + x0, gy + ry + 0.11);
    poly(ctx, [a, b, c, d], '#5b3f24');
    ctx.strokeStyle = 'rgba(30,18,6,0.4)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const n = Math.max(4, Math.round((x1 - x0) / 0.095));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const p = gp(gx + x0 + (x1 - x0) * u, gy + ry);
      const sway = Math.sin(now * 0.003 + i * 0.7 + ry * 3 + seed) * 1.1 * ripeness;
      const h = (3 + ripeness * 7) * (0.85 + hash(seed, i, ry * 10) * 0.3);
      if (ripeness < 0.35) {
        ctx.strokeStyle = '#6fa44a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p.x - 1, p.y);
        ctx.lineTo(p.x - 1.8, p.y - h);
        ctx.moveTo(p.x + 1, p.y);
        ctx.lineTo(p.x + 1.6, p.y - h * 0.9);
        ctx.stroke();
      } else {
        ctx.strokeStyle = ripeness > 0.7 ? '#cfa43a' : '#9fb544';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.quadraticCurveTo(p.x + sway * 0.5, p.y - h * 0.6, p.x + sway, p.y - h);
        ctx.stroke();
        ctx.fillStyle = ripeness > 0.7 ? '#e6bf4e' : '#b9c75a';
        ctx.beginPath();
        ctx.ellipse(p.x + sway, p.y - h - 1.2, 1.2, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function scarecrow(ctx: Ctx, gx: number, gy: number, now: number) {
  const p = gp(gx, gy);
  ctx.strokeStyle = '#6b4a28';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - 16);
  ctx.moveTo(p.x - 7, p.y - 12);
  ctx.lineTo(p.x + 7, p.y - 12 + Math.sin(now * 0.004) * 0.6);
  ctx.stroke();
  ctx.fillStyle = '#b23a3a';
  ctx.beginPath();
  ctx.moveTo(p.x - 3.5, p.y - 12);
  ctx.lineTo(p.x + 3.5, p.y - 12);
  ctx.lineTo(p.x + 2.5, p.y - 5);
  ctx.lineTo(p.x - 2.5, p.y - 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e8d5a8';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 17.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a5231';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 19.5, 4.4, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(p.x - 2.1, p.y - 23, 4.2, 3.8);
}

function windmill(ctx: Ctx, gx: number, gy: number, now: number, active: boolean) {
  const p = gp(gx, gy);
  // tapered tower
  const g = ctx.createLinearGradient(p.x - 9, 0, p.x + 9, 0);
  g.addColorStop(0, '#e6dcc4');
  g.addColorStop(0.55, '#cfc3a6');
  g.addColorStop(1, '#8f846c');
  ctx.fillStyle = 'rgba(15,10,5,0.22)';
  ctx.beginPath();
  ctx.ellipse(p.x + 8, p.y + 1, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  poly(ctx, [
    { x: p.x - 9, y: p.y },
    { x: p.x + 9, y: p.y },
    { x: p.x + 5, y: p.y - 34 },
    { x: p.x - 5, y: p.y - 34 },
  ], g);
  ctx.strokeStyle = 'rgba(60,45,28,0.35)';
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(p.x - 9 + i * 0.7, p.y - i * 5.6);
    ctx.lineTo(p.x + 9 - i * 0.7, p.y - i * 5.6);
    ctx.stroke();
  }
  // door + window
  ctx.fillStyle = '#4a2f19';
  ctx.beginPath();
  ctx.roundRect(p.x - 2.6, p.y - 9, 5.2, 9, [2.6, 2.6, 0, 0]);
  ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(p.x - 1.4, p.y - 22, 2.8, 4);
  // cap
  cone(ctx, p.x, p.y - 33, 6.8, 9, '#8a5a33');
  // sails
  const hub = { x: p.x + 1, y: p.y - 30 };
  const ang = active ? now * 0.0016 : 0.5;
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * Math.PI) / 2;
    const ex = hub.x + Math.cos(a) * 19;
    const ey = hub.y + Math.sin(a) * 19;
    ctx.strokeStyle = '#6b4a28';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hub.x, hub.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // cloth panel
    const nx = -Math.sin(a) * 4.4;
    const ny = Math.cos(a) * 4.4;
    poly(ctx, [
      { x: hub.x + Math.cos(a) * 5 + nx * 0.2, y: hub.y + Math.sin(a) * 5 + ny * 0.2 },
      { x: ex + nx * 0.2, y: ey + ny * 0.2 },
      { x: ex + nx, y: ey + ny },
      { x: hub.x + Math.cos(a) * 5 + nx, y: hub.y + Math.sin(a) * 5 + ny },
    ], 'rgba(238,230,208,0.92)', 'rgba(90,70,40,0.6)', 0.5);
  }
  ctx.fillStyle = '#3a2715';
  ctx.beginPath();
  ctx.arc(hub.x, hub.y, 2, 0, Math.PI * 2);
  ctx.fill();
}

export function drawFarm(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  groundPatch(ctx, gx, gy, 2.4, 3.4, '#7b6a3c', 31, 0.9);

  const rows = L === 1 ? [0.2, 0.62, 1.04] : L === 2 ? [0.0, 0.38, 0.76, 1.14] : [-0.1, 0.25, 0.6, 0.95, 1.3];
  const ripe = L === 1 ? 0.15 : L === 2 ? 0.55 : L === 3 ? 0.8 : 0.9;
  const x0 = L === 4 ? -0.95 : -0.85;
  const x1 = L === 4 ? 0.35 : 0.85;
  cropRows(ctx, gx, gy, x0, x1, rows, t.now, ripe, 3);

  if (L === 1) {
    // Wattle-and-daub hut with a thatched roof
    const hut = box(ctx, gx - 0.15, gy - 1.0, 0.95, 0.8, 12, '#cdb68c', { tex: 'plaster', seed: 2 });
    doorOn(ctx, hut, 'L', 0.5, 0.3, 9, { color: '#3d2713', frame: '#8f7449' });
    windowOn(ctx, hut, 'R', 0.5, 6, 0.22, 4, { shutter: '#6b4a28' });
    gableRoof(ctx, gx - 0.15, gy - 1.0, 0.95, 0.8, 12, 10, { kind: 'thatch', color: '#c9a95c' }, { axis: 'x', overhang: 0.12, gableColor: '#cdb68c' });
    fence(ctx, gx - 0.95, gy + 1.4, gx + 0.95, gy + 1.4, 6, 5);
    scarecrow(ctx, gx + 0.15, gy + 0.4, t.now);
  } else if (L === 2) {
    const house = box(ctx, gx - 0.25, gy - 1.0, 1.15, 0.9, 16, '#e6dcc2', { tex: 'timber', frame: '#5a3d22', seed: 3 });
    doorOn(ctx, house, 'L', 0.3, 0.2, 11, { color: '#3d2713', frame: '#5a3d22', step: true });
    windowOn(ctx, house, 'L', 0.7, 8, 0.17, 6, { lit: true, shutter: '#4c7a3a' });
    windowOn(ctx, house, 'R', 0.5, 8, 0.2, 6, { lit: true, shutter: '#4c7a3a' });
    gableRoof(ctx, gx - 0.25, gy - 1.0, 1.15, 0.9, 16, 12, { kind: 'tile', color: '#c1622f' }, { axis: 'x', overhang: 0.09, gableColor: '#e6dcc2', gableTex: 'timber', vent: true });
    chimney(ctx, gx - 0.65, gy - 1.1, 0.18, 20, 34);
    smoke(ctx, gp(gx - 0.65, gy - 1.1, 36).x, gp(gx - 0.65, gy - 1.1, 36).y, t.now, 0.4);
    fence(ctx, gx - 0.95, gy + 1.5, gx + 0.95, gy + 1.5, 6, 5);
    fence(ctx, gx + 0.95, gy + 1.5, gx + 0.95, gy - 0.1, 5, 5);
    hayBale(ctx, gx + 0.65, gy - 0.55);
    scarecrow(ctx, gx - 0.4, gy + 0.55, t.now);
  } else if (L === 3) {
    const house = box(ctx, gx - 0.5, gy - 1.05, 1.1, 0.85, 17, '#e6dcc2', { tex: 'timber', frame: '#5a3d22', seed: 4 });
    box(ctx, gx - 0.5, gy - 1.05, 1.17, 0.92, 4, '#8f8672', { tex: 'rubble', noShadow: true, noTop: true });
    doorOn(ctx, house, 'L', 0.3, 0.2, 11, { color: '#3d2713', frame: '#5a3d22', step: true });
    windowOn(ctx, house, 'L', 0.7, 9, 0.16, 6, { lit: true, shutter: '#4c7a3a' });
    windowOn(ctx, house, 'R', 0.5, 9, 0.2, 6, { lit: true, shutter: '#4c7a3a' });
    gableRoof(ctx, gx - 0.5, gy - 1.05, 1.1, 0.85, 17, 12, { kind: 'tile', color: '#c1622f' }, { axis: 'x', overhang: 0.09, gableColor: '#e6dcc2', gableTex: 'timber' });
    chimney(ctx, gx - 0.9, gy - 1.15, 0.18, 21, 35);
    smoke(ctx, gp(gx - 0.9, gy - 1.15, 37).x, gp(gx - 0.9, gy - 1.15, 37).y, t.now, 0.4);
    // big plank barn
    const barn = box(ctx, gx + 0.62, gy - 0.95, 0.82, 1.05, 18, '#a0452f', { tex: 'plank', seed: 6 });
    doorOn(ctx, barn, 'L', 0.5, 0.5, 14, { color: '#6b2f1f', frame: '#e8dcc0', double: true });
    gableRoof(ctx, gx + 0.62, gy - 0.95, 0.82, 1.05, 18, 12, { kind: 'plank', color: '#5a4636' }, { axis: 'y', overhang: 0.09, gableColor: '#a0452f', gableTex: 'plank', vent: true });
    fence(ctx, gx - 0.95, gy + 1.5, gx + 0.95, gy + 1.5, 6, 5);
    hayBale(ctx, gx + 0.35, gy + 0.05);
    hayBale(ctx, gx + 0.7, gy + 0.18);
    scarecrow(ctx, gx - 0.45, gy + 0.62, t.now);
  } else {
    // manor farm: stone-based farmhouse, barn, granary silo, windmill and orchard
    const house = box(ctx, gx - 0.45, gy - 1.05, 1.2, 0.9, 19, '#e8dfc6', { tex: 'timber', frame: '#4a3220', seed: 5 });
    box(ctx, gx - 0.45, gy - 1.05, 1.28, 0.98, 6, '#9a9079', { tex: 'ashlar', noShadow: true, noTop: true });
    doorOn(ctx, house, 'L', 0.3, 0.2, 12, { arch: true, color: '#3d2713', frame: '#d8cfba', step: true });
    windowOn(ctx, house, 'L', 0.7, 10, 0.16, 7, { lit: true, shutter: '#2d4f7a' });
    windowOn(ctx, house, 'R', 0.3, 10, 0.17, 7, { lit: true, shutter: '#2d4f7a' });
    windowOn(ctx, house, 'R', 0.7, 10, 0.17, 7, { lit: true, shutter: '#2d4f7a' });
    gableRoof(ctx, gx - 0.45, gy - 1.05, 1.2, 0.9, 19, 14, { kind: 'tile', color: '#b5502c' }, { axis: 'x', overhang: 0.1, gableColor: '#e8dfc6', gableTex: 'timber', vent: true });
    chimney(ctx, gx - 0.9, gy - 1.18, 0.2, 23, 40);
    smoke(ctx, gp(gx - 0.9, gy - 1.18, 42).x, gp(gx - 0.9, gy - 1.18, 42).y, t.now, 0.5);
    const barn = box(ctx, gx + 0.58, gy - 0.95, 0.9, 1.1, 20, '#a0452f', { tex: 'plank', seed: 7 });
    doorOn(ctx, barn, 'L', 0.5, 0.5, 15, { color: '#6b2f1f', frame: '#e8dcc0', double: true });
    gableRoof(ctx, gx + 0.58, gy - 0.95, 0.9, 1.1, 20, 13, { kind: 'slate', color: '#4c5666' }, { axis: 'y', overhang: 0.09, gableColor: '#a0452f', gableTex: 'plank', vent: true });
    // granary silo
    const sp = gp(gx + 0.85, gy + 0.05);
    cylinder(ctx, sp.x, sp.y, 7.5, 34, '#d8cdb0', '#8a7a58');
    cone(ctx, sp.x, sp.y - 34, 7.5, 12, '#a0452f');
    windmill(ctx, gx + 0.75, gy + 1.15, t.now, active);
    // orchard trees
    for (const [tx, ty] of [
      [-0.95, 1.3],
      [-0.55, 1.45],
    ]) {
      const tp = gp(gx + tx, gy + ty);
      ctx.fillStyle = 'rgba(15,10,5,0.22)';
      ctx.beginPath();
      ctx.ellipse(tp.x + 3, tp.y, 7, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5b3d20';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tp.x, tp.y);
      ctx.lineTo(tp.x, tp.y - 9);
      ctx.stroke();
      for (const [dx, dy, r, c] of [
        [0, -15, 8, '#4a8a3a'],
        [-4.5, -12, 5.5, '#5a9a44'],
        [4.5, -12, 5.5, '#3f7a31'],
      ] as Array<[number, number, number, string]>) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(tp.x + dx, tp.y + dy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#d9442b';
      for (const [dx, dy] of [
        [-2, -15],
        [3, -12],
        [-5, -11],
      ]) {
        ctx.beginPath();
        ctx.arc(tp.x + dx, tp.y + dy, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    hayBale(ctx, gx + 0.25, gy - 0.25);
  }
  t.damage(gx - 0.3, gy - 1.0, 40);
}

// ======================================================================= MARKET
const DECK = 3.5;
const AWN_A = ['#b3262f', '#f2e7cf'];
const AWN_B = ['#1f5aa6', '#f2e7cf'];
const AWN_C = ['#d19a1e', '#7a2d34'];
const AWN_D = ['#2f7a4f', '#f2e7cf'];

function fountain(ctx: Ctx, gx: number, gy: number, now: number, big = false) {
  const p = gp(gx, gy, DECK);
  const r = big ? 14 : 10;
  ctx.fillStyle = '#b8ae98';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8f8672';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 3, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3b94b5';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 3, r - 2.2, (r - 2.2) * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9c0ac';
  ctx.fillRect(p.x - 2, p.y - 14, 4, 11);
  const ph = (now * 0.0015) % 1;
  ctx.strokeStyle = 'rgba(190,230,245,0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 14);
  ctx.quadraticCurveTo(p.x + 6, p.y - 20 + ph * 2, p.x + 8, p.y - 5);
  ctx.moveTo(p.x, p.y - 14);
  ctx.quadraticCurveTo(p.x - 6, p.y - 20 + ph * 2, p.x - 8, p.y - 5);
  ctx.stroke();
}

function rug(ctx: Ctx, gx: number, gy: number, sx: number, sy: number, c1: string, c2: string) {
  const a = gp(gx - sx / 2, gy - sy / 2, DECK + 0.3);
  const b = gp(gx + sx / 2, gy - sy / 2, DECK + 0.3);
  const c = gp(gx + sx / 2, gy + sy / 2, DECK + 0.3);
  const d = gp(gx - sx / 2, gy + sy / 2, DECK + 0.3);
  poly(ctx, [a, b, c, d], c1, '#e0a526', 0.9);
  const i0 = gp(gx - sx * 0.36, gy - sy * 0.34, DECK + 0.3);
  const i1 = gp(gx + sx * 0.36, gy - sy * 0.34, DECK + 0.3);
  const i2 = gp(gx + sx * 0.36, gy + sy * 0.34, DECK + 0.3);
  const i3 = gp(gx - sx * 0.36, gy + sy * 0.34, DECK + 0.3);
  poly(ctx, [i0, i1, i2, i3], c2);
  const m = gp(gx, gy, DECK + 0.3);
  ctx.fillStyle = '#e0a526';
  ctx.beginPath();
  ctx.moveTo(m.x, m.y - 4);
  ctx.lineTo(m.x + 8, m.y);
  ctx.lineTo(m.x, m.y + 4);
  ctx.lineTo(m.x - 8, m.y);
  ctx.closePath();
  ctx.fill();
}

export function drawMarket(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  t.plinth(L >= 3 ? '#d9cdb0' : '#d6bf92', L >= 3 ? '#b5a88a' : '#b39a6c', L >= 3 ? '#8d8167' : '#8c7448', DECK);
  // paving seams
  ctx.strokeStyle = 'rgba(100,80,45,0.3)';
  ctx.lineWidth = 0.7;
  for (const px of [-1.0, -0.5, 0, 0.5, 1.0]) {
    const a = gp(gx + px, gy - 0.9, DECK);
    const b = gp(gx + px, gy + 0.9, DECK);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (const py of [-0.4, 0.1, 0.55]) {
    const a = gp(gx - 1.4, gy + py, DECK);
    const b = gp(gx + 1.4, gy + py, DECK);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  if (L === 1) {
    rug(ctx, gx + 0.05, gy + 0.2, 1.3, 0.7, '#8e2b3a', '#1f4f8f');
    stall(ctx, gx - 0.8, gy - 0.55, DECK, AWN_A, 'fruit', 0.8, 0.5);
    stall(ctx, gx + 0.8, gy - 0.5, DECK, AWN_B, 'cloth', 0.8, 0.5);
    crate(ctx, gx - 1.0, gy + 0.45, 0.3, 7);
    crate(ctx, gx - 0.7, gy + 0.6, 0.26, 5.5, '#8c6137');
    const p = gp(gx + 1.1, gy + 0.6, DECK);
    barrel(ctx, p.x, p.y, 0.9);
    const q = gp(gx + 0.8, gy + 0.78, DECK);
    sack(ctx, q.x, q.y, '#d8c9a2', 0.9);
  } else if (L === 2) {
    rug(ctx, gx, gy + 0.2, 1.5, 0.8, '#8e2b3a', '#1f4f8f');
    stall(ctx, gx - 1.0, gy - 0.5, DECK, AWN_A, 'fruit', 0.8, 0.5);
    stall(ctx, gx, gy - 0.6, DECK, AWN_C, 'pots', 0.8, 0.5);
    stall(ctx, gx + 1.0, gy - 0.5, DECK, AWN_B, 'cloth', 0.8, 0.5);
    fountain(ctx, gx + 0.2, gy + 0.55, t.now);
    for (const [dx, dy, c] of [
      [-1.15, 0.5, '#b55a30'],
      [-0.9, 0.7, '#8f4224'],
    ] as Array<[number, number, string]>) {
      const p = gp(gx + dx, gy + dy, DECK);
      barrel(ctx, p.x, p.y, 0.9, c);
    }
    const q = gp(gx + 1.15, gy + 0.65, DECK);
    sack(ctx, q.x, q.y, '#d8c9a2', 0.95);
    sack(ctx, q.x + 6, q.y + 2, '#c9b98e', 0.85);
  } else if (L === 3) {
    // stone arcade along the back wall + 3 stalls + fountain
    const wall = box(ctx, gx, gy - 0.78, 2.9, 0.42, DECK + 22, '#d9cdb0', { elev: DECK, tex: 'plaster', seed: 4 });
    for (const u of [0.12, 0.31, 0.5, 0.69, 0.88]) {
      doorOn(ctx, wall, 'L', u, 0.12, 14, { arch: true, color: '#241a10', frame: '#f0e8d4' });
    }
    box(ctx, gx, gy - 0.78, 3.0, 0.5, DECK + 25, '#eadfc4', { elev: DECK + 22, tex: 'ashlar', noShadow: true, course: 3, block: 0.26 });
    // crenellations
    for (let i = 0; i < 7; i++) {
      box(ctx, gx - 1.3 + i * 0.43, gy - 0.58, 0.2, 0.2, DECK + 29, '#eadfc4', { elev: DECK + 25, noShadow: true });
    }
    rug(ctx, gx, gy + 0.1, 1.5, 0.7, '#8e2b3a', '#1f4f8f');
    stall(ctx, gx - 1.0, gy + 0.25, DECK, AWN_A, 'fruit', 0.8, 0.5);
    stall(ctx, gx + 1.0, gy + 0.25, DECK, AWN_D, 'grain', 0.8, 0.5);
    fountain(ctx, gx, gy - 0.1, t.now, true);
    for (const [dx, dy, c] of [
      [-1.3, -0.2, '#b55a30'],
      [1.3, -0.15, '#8f4224'],
    ] as Array<[number, number, string]>) {
      const p = gp(gx + dx, gy + dy, DECK);
      barrel(ctx, p.x, p.y, 0.95, c);
    }
    const q = gp(gx - 0.4, gy + 0.78, DECK);
    sack(ctx, q.x, q.y, '#d8c9a2', 1);
    if (t.camel) t.camel(gx + 0.45, gy + 0.82);
  } else {
    // Grand bazaar: arcaded hall, domed pavilion, minaret, fountain, banners
    const wall = box(ctx, gx - 0.15, gy - 0.78, 2.5, 0.44, DECK + 24, '#e2d6b8', { elev: DECK, tex: 'plaster', seed: 5 });
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      doorOn(ctx, wall, 'L', u, 0.12, 15, { arch: true, color: '#241a10', frame: '#f6efdb' });
    }
    box(ctx, gx - 0.15, gy - 0.78, 2.58, 0.52, DECK + 27, '#f0e6cc', { elev: DECK + 24, noShadow: true, tex: 'ashlar', course: 3, block: 0.3 });
    // central domed pavilion
    const pav = box(ctx, gx - 0.15, gy - 0.78, 0.9, 0.56, DECK + 38, '#e8dcc0', { elev: DECK + 24, tex: 'plaster', seed: 7 });
    windowOn(ctx, pav, 'L', 0.5, DECK + 29, 0.22, 7, { arch: true, lit: true, frame: '#8a6a2a' });
    const dp = gp(gx - 0.15, gy - 0.78, DECK + 38);
    dome(ctx, dp.x, dp.y, 13, 15, '#2f7ea6');
    // minaret tower at the right end
    const mp = gp(gx + 1.2, gy - 0.78, DECK);
    box(ctx, gx + 1.2, gy - 0.78, 0.4, 0.4, DECK + 52, '#eadfc4', { elev: DECK, tex: 'ashlar', course: 4, block: 0.2 });
    box(ctx, gx + 1.2, gy - 0.78, 0.52, 0.52, DECK + 54, '#d3c5a2', { elev: DECK + 48, noShadow: true });
    cone(ctx, mp.x, mp.y - DECK - 54, 5.6, 14, '#2f7ea6');
    flag(ctx, mp.x, mp.y - DECK - 66, 12, '#b3262f', t.now);
    rug(ctx, gx, gy + 0.1, 1.7, 0.75, '#8e2b3a', '#1f4f8f');
    stall(ctx, gx - 1.05, gy + 0.3, DECK, AWN_A, 'fruit', 0.8, 0.5);
    stall(ctx, gx + 1.05, gy + 0.3, DECK, AWN_C, 'pots', 0.8, 0.5);
    stall(ctx, gx - 0.4, gy + 0.78, DECK, AWN_B, 'cloth', 0.7, 0.4);
    fountain(ctx, gx + 0.1, gy - 0.05, t.now, true);
    // hanging bunting
    const b0 = gp(gx - 1.3, gy + 0.05, DECK + 22);
    const b1 = gp(gx + 1.3, gy + 0.05, DECK + 22);
    ctx.strokeStyle = 'rgba(60,40,20,0.7)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(b0.x, b0.y);
    ctx.quadraticCurveTo((b0.x + b1.x) / 2, (b0.y + b1.y) / 2 + 8, b1.x, b1.y);
    ctx.stroke();
    for (let i = 1; i < 9; i++) {
      const s = i / 9;
      const x = b0.x + (b1.x - b0.x) * s;
      const y = b0.y + (b1.y - b0.y) * s + Math.sin(s * Math.PI) * 8;
      ctx.fillStyle = ['#b3262f', '#d19a1e', '#1f5aa6', '#2f7a4f'][i % 4];
      ctx.beginPath();
      ctx.moveTo(x - 2.2, y);
      ctx.lineTo(x + 2.2, y);
      ctx.lineTo(x, y + 5);
      ctx.closePath();
      ctx.fill();
    }
    for (const [dx, dy, c] of [
      [-1.35, 0.7, '#b55a30'],
      [1.3, 0.78, '#8f4224'],
    ] as Array<[number, number, string]>) {
      const p = gp(gx + dx, gy + dy, DECK);
      barrel(ctx, p.x, p.y, 1, c);
    }
    if (t.camel) t.camel(gx + 0.5, gy + 0.85);
  }
  void active;
  void facePt;
  void hipRoof;
  void darken;
  void awning;
  t.damage(gx, gy - 0.3, 40);
}
