import {
  type Ctx,
  barrel,
  box,
  chimney,
  darken,
  doorOn,
  facePt,
  fence,
  flag,
  gableRoof,
  gp,
  groundPatch,
  hash,
  lighten,
  poly,
  smoke,
  windowOn,
} from './buildingKit';
import { cone, cylinder } from './buildingProps';
import type { TierCtx } from './buildingsEconomy';

const clampLevel = (l: number) => Math.max(1, Math.min(4, Math.round(l || 1)));
const BLUE = '#2a5da8';

function trainingDummy(ctx: Ctx, gx: number, gy: number, now: number, active: boolean) {
  const p = gp(gx, gy);
  const hit = active ? Math.sin(now * 0.01) * 1.2 : 0;
  ctx.strokeStyle = '#6b4a28';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + hit * 0.3, p.y - 17);
  ctx.moveTo(p.x - 6, p.y - 12);
  ctx.lineTo(p.x + 6 + hit, p.y - 12);
  ctx.stroke();
  ctx.fillStyle = '#c9b27a';
  ctx.beginPath();
  ctx.ellipse(p.x + hit * 0.3, p.y - 10, 4, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d8c394';
  ctx.beginPath();
  ctx.arc(p.x + hit * 0.3, p.y - 19, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a1f1f';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(p.x - 3, p.y - 10);
  ctx.lineTo(p.x + 3, p.y - 10);
  ctx.stroke();
}

function weaponRack(ctx: Ctx, gx: number, gy: number, n = 4) {
  const p = gp(gx, gy);
  ctx.strokeStyle = '#5a3d22';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(p.x - 9, p.y);
  ctx.lineTo(p.x - 9, p.y - 14);
  ctx.moveTo(p.x + 9, p.y);
  ctx.lineTo(p.x + 9, p.y - 14);
  ctx.moveTo(p.x - 10, p.y - 11);
  ctx.lineTo(p.x + 10, p.y - 11);
  ctx.moveTo(p.x - 10, p.y - 5);
  ctx.lineTo(p.x + 10, p.y - 5);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const x = p.x - 7 + (14 * i) / (n - 1);
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, p.y - 3);
    ctx.lineTo(x + 0.5, p.y - 22);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(x - 1, p.y - 22);
    ctx.lineTo(x + 1.6, p.y - 22);
    ctx.lineTo(x + 0.5, p.y - 26);
    ctx.closePath();
    ctx.fill();
  }
}

function archeryTarget(ctx: Ctx, gx: number, gy: number) {
  const p = gp(gx, gy);
  ctx.strokeStyle = '#6b4a28';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(p.x - 4, p.y);
  ctx.lineTo(p.x, p.y - 12);
  ctx.lineTo(p.x + 4, p.y);
  ctx.stroke();
  const rings = ['#f2e7cf', '#b3262f', '#f2e7cf', '#b3262f', '#e0a526'];
  rings.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 14, 6.5 - i * 1.3, 7.2 - i * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.strokeStyle = '#e8dcc0';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(p.x + 1, p.y - 14);
  ctx.lineTo(p.x + 9, p.y - 22);
  ctx.stroke();
}

function tent(ctx: Ctx, gx: number, gy: number, color: string) {
  const p = gp(gx, gy);
  ctx.fillStyle = 'rgba(15,10,5,0.24)';
  ctx.beginPath();
  ctx.ellipse(p.x + 4, p.y, 14, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  poly(ctx, [{ x: p.x - 13, y: p.y }, { x: p.x, y: p.y - 17 }, { x: p.x, y: p.y + 1 }], lighten(color, 0.1), 'rgba(0,0,0,0.3)', 0.6);
  poly(ctx, [{ x: p.x + 13, y: p.y }, { x: p.x, y: p.y - 17 }, { x: p.x, y: p.y + 1 }], darken(color, 0.25), 'rgba(0,0,0,0.3)', 0.6);
  poly(ctx, [{ x: p.x - 3, y: p.y + 0.5 }, { x: p.x, y: p.y - 8 }, { x: p.x + 3, y: p.y + 0.5 }], '#241a10');
}

function crenellate(ctx: Ctx, gx: number, gy: number, sx: number, sy: number, baseH: number, color: string) {
  const nx = Math.max(2, Math.round(sx / 0.34));
  const ny = Math.max(2, Math.round(sy / 0.34));
  for (let i = 0; i < nx; i++) {
    if (i % 2) continue;
    box(ctx, gx - sx / 2 + 0.1 + (i * (sx - 0.2)) / (nx - 1), gy + sy / 2 - 0.1, 0.17, 0.17, baseH + 5, color, { elev: baseH, noShadow: true });
  }
  for (let j = 0; j < ny - 1; j++) {
    if (j % 2 === 0) continue;
    box(ctx, gx + sx / 2 - 0.1, gy + sy / 2 - 0.1 - (j * (sy - 0.2)) / (ny - 1), 0.17, 0.17, baseH + 5, color, { elev: baseH, noShadow: true });
  }
}

// ======================================================================= BARRACKS
export function drawBarracks(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  t.plinth('#8d8472', '#6f675a', '#544d43', 3);
  groundPatch(ctx, gx, gy + 0.2, 2.8, 2.5, '#a99a78', 41, 0.9); // trampled drill yard

  if (L === 1) {
    // timber-and-plaster longhouse
    const b = box(ctx, gx - 0.15, gy - 0.55, 1.9, 1.05, 18, '#e0d4b6', { elev: 3, tex: 'timber', frame: '#4a3220', seed: 2 });
    doorOn(ctx, b, 'L', 0.5, 0.14, 12, { color: '#3d2713', frame: '#5a3d22', step: true });
    windowOn(ctx, b, 'L', 0.2, 10, 0.1, 6, { shutter: '#5a3d22' });
    windowOn(ctx, b, 'L', 0.8, 10, 0.1, 6, { shutter: '#5a3d22' });
    windowOn(ctx, b, 'R', 0.5, 10, 0.18, 6, { lit: true, shutter: '#5a3d22' });
    gableRoof(ctx, gx - 0.15, gy - 0.55, 1.9, 1.05, 21, 12, { kind: 'tile', color: '#6b7380' }, { axis: 'x', overhang: 0.1, gableColor: '#e0d4b6', gableTex: 'timber', vent: true });
    chimney(ctx, gx - 0.8, gy - 0.65, 0.18, 24, 38);
    smoke(ctx, gp(gx - 0.8, gy - 0.65, 40).x, gp(gx - 0.8, gy - 0.65, 40).y, t.now, 0.4);
    flag(ctx, gp(gx + 0.7, gy - 0.55, 33).x, gp(gx + 0.7, gy - 0.55, 33).y, 12, BLUE, t.now);
    trainingDummy(ctx, gx + 0.7, gy + 0.75, t.now, active);
    weaponRack(ctx, gx - 0.6, gy + 0.85);
  } else if (L === 2) {
    // stone ground floor, plastered upper storey
    const b = box(ctx, gx - 0.2, gy - 0.55, 2.0, 1.1, 22, '#a9a08a', { elev: 3, tex: 'ashlar', seed: 3 });
    box(ctx, gx - 0.2, gy - 0.55, 2.06, 1.16, 36, '#e0d4b6', { elev: 22, tex: 'timber', frame: '#4a3220', seed: 4 });
    doorOn(ctx, b, 'L', 0.5, 0.14, 14, { arch: true, color: '#3d2713', frame: '#d8cfba', step: true });
    windowOn(ctx, b, 'L', 0.2, 10, 0.1, 7, { barred: true, lit: true });
    windowOn(ctx, b, 'L', 0.8, 10, 0.1, 7, { barred: true, lit: true });
    const up = { gx: gx - 0.2, gy: gy - 0.55, sx: 2.06, sy: 1.16, elev: 22, top: 36 };
    for (const u of [0.18, 0.5, 0.82]) windowOn(ctx, up, 'L', u, 26, 0.09, 6, { lit: true, shutter: '#2a5da8' });
    windowOn(ctx, up, 'R', 0.5, 26, 0.16, 6, { lit: true, shutter: '#2a5da8' });
    gableRoof(ctx, gx - 0.2, gy - 0.55, 2.06, 1.16, 36, 13, { kind: 'slate', color: '#4c5f86' }, { axis: 'x', overhang: 0.1, gableColor: '#e0d4b6', gableTex: 'timber', vent: true });
    chimney(ctx, gx - 0.9, gy - 0.7, 0.2, 40, 54);
    smoke(ctx, gp(gx - 0.9, gy - 0.7, 56).x, gp(gx - 0.9, gy - 0.7, 56).y, t.now, 0.5);
    flag(ctx, gp(gx + 0.85, gy - 0.55, 46).x, gp(gx + 0.85, gy - 0.55, 46).y, 14, BLUE, t.now);
    trainingDummy(ctx, gx + 0.95, gy + 0.8, t.now, active);
    archeryTarget(ctx, gx - 1.05, gy + 0.85);
    weaponRack(ctx, gx - 0.2, gy + 0.95);
  } else if (L === 3) {
    // all-stone hall with a projecting gatehouse porch and a side wing
    const hall = box(ctx, gx - 0.3, gy - 0.65, 2.1, 1.0, 26, '#b0a791', { elev: 3, tex: 'ashlar', seed: 5 });
    windowOn(ctx, hall, 'L', 0.18, 14, 0.09, 8, { arch: true, lit: true, barred: true });
    windowOn(ctx, hall, 'L', 0.82, 14, 0.09, 8, { arch: true, lit: true, barred: true });
    windowOn(ctx, hall, 'R', 0.5, 14, 0.16, 8, { arch: true, lit: true });
    gableRoof(ctx, gx - 0.3, gy - 0.65, 2.1, 1.0, 29, 12, { kind: 'slate', color: '#3f5a8c' }, { axis: 'x', overhang: 0.1, gableColor: '#b0a791' });
    // wing
    const wing = box(ctx, gx + 0.95, gy + 0.05, 0.9, 1.1, 22, '#b0a791', { elev: 3, tex: 'ashlar', seed: 8 });
    windowOn(ctx, wing, 'L', 0.5, 12, 0.18, 8, { arch: true, lit: true });
    windowOn(ctx, wing, 'R', 0.5, 12, 0.16, 8, { barred: true });
    gableRoof(ctx, gx + 0.95, gy + 0.05, 0.9, 1.1, 25, 11, { kind: 'slate', color: '#3f5a8c' }, { axis: 'y', overhang: 0.09, gableColor: '#b0a791' });
    // gate porch
    const porch = box(ctx, gx - 0.3, gy + 0.05, 0.7, 0.45, 20, '#bdb49e', { elev: 3, tex: 'ashlar', seed: 6 });
    doorOn(ctx, porch, 'L', 0.5, 0.4, 14, { arch: true, color: '#3d2713', double: true, frame: '#e2dac6', step: true });
    crenellate(ctx, gx - 0.3, gy + 0.05, 0.7, 0.45, 20, '#cfc6b0');
    chimney(ctx, gx - 1.1, gy - 0.8, 0.22, 30, 48, '#a09783');
    smoke(ctx, gp(gx - 1.1, gy - 0.8, 50).x, gp(gx - 1.1, gy - 0.8, 50).y, t.now, 0.5);
    flag(ctx, gp(gx + 0.55, gy - 0.65, 41).x, gp(gx + 0.55, gy - 0.65, 41).y, 16, BLUE, t.now, 14);
    fence(ctx, gx - 1.35, gy + 1.25, gx + 0.4, gy + 1.25, 6, 6, '#6b4a28');
    trainingDummy(ctx, gx - 0.95, gy + 0.85, t.now, active);
    trainingDummy(ctx, gx - 0.45, gy + 1.0, t.now + 400, active);
    archeryTarget(ctx, gx + 0.3, gy + 1.0);
    weaponRack(ctx, gx + 1.05, gy + 1.05);
  } else {
    // fortified barracks keep: stone hall, corner turrets with conical roofs, banners
    const hall = box(ctx, gx - 0.2, gy - 0.5, 2.2, 1.2, 32, '#bcb39d', { elev: 3, tex: 'ashlar', seed: 7, block: 0.42 });
    box(ctx, gx - 0.2, gy - 0.5, 2.28, 1.28, 35, '#d2c9b3', { elev: 32, noShadow: true, tex: 'ashlar', course: 3, block: 0.3 });
    doorOn(ctx, hall, 'L', 0.5, 0.16, 17, { arch: true, color: '#3a2715', double: true, frame: '#ece4d0', step: true });
    for (const u of [0.18, 0.82]) windowOn(ctx, hall, 'L', u, 18, 0.08, 9, { arch: true, lit: true });
    windowOn(ctx, hall, 'R', 0.3, 18, 0.1, 9, { arch: true, lit: true });
    windowOn(ctx, hall, 'R', 0.7, 18, 0.1, 9, { arch: true, lit: true });
    crenellate(ctx, gx - 0.2, gy - 0.5, 2.28, 1.28, 35, '#d2c9b3');
    // roof set back inside the parapet
    gableRoof(ctx, gx - 0.2, gy - 0.5, 1.7, 0.7, 35, 10, { kind: 'slate', color: '#34508a' }, { axis: 'x', overhang: 0.05, gableColor: '#bcb39d' });
    // two round turrets
    for (const [tx, ty, h] of [
      [-1.2, 0.05, 54],
      [0.85, 0.15, 48],
    ] as Array<[number, number, number]>) {
      const p = gp(gx + tx, gy + ty, 3);
      cylinder(ctx, p.x, p.y, 9, h - 3, '#c4bba5', '#8d8570');
      cone(ctx, p.x, p.y - (h - 3), 11, 17, '#2a5da8');
      ctx.fillStyle = '#241a10';
      ctx.beginPath();
      ctx.roundRect(p.x - 1.6, p.y - 28, 3.2, 7, 1.6);
      ctx.fill();
      ctx.fillStyle = '#f6c453';
      ctx.fillRect(p.x - 1, p.y - 27, 2, 4);
    }
    const flagP = gp(gx - 1.2, gy + 0.05, 3 + 54 + 17);
    flag(ctx, flagP.x, flagP.y, 12, BLUE, t.now, 15);
    const f2 = gp(gx + 0.85, gy + 0.15, 3 + 48 + 17);
    flag(ctx, f2.x, f2.y, 10, '#e0a526', t.now, 12);
    chimney(ctx, gx + 0.3, gy - 0.8, 0.22, 36, 52, '#a09783');
    smoke(ctx, gp(gx + 0.3, gy - 0.8, 54).x, gp(gx + 0.3, gy - 0.8, 54).y, t.now, 0.5);
    // drill yard with tents, dummies, rack
    tent(ctx, gx - 1.1, gy + 1.0, '#d9cdb0');
    tent(ctx, gx - 0.4, gy + 1.15, '#c4b48f');
    trainingDummy(ctx, gx + 0.3, gy + 0.95, t.now, active);
    trainingDummy(ctx, gx + 0.7, gy + 1.05, t.now + 300, active);
    weaponRack(ctx, gx + 1.15, gy + 1.0, 5);
    archeryTarget(ctx, gx + 1.2, gy + 0.5);
  }
  t.damage(gx - 0.2, gy - 0.5, 56);
}

// ======================================================================= FORGE
export function drawForge(ctx: Ctx, gx: number, gy: number, t: TierCtx) {
  const L = clampLevel(t.level);
  const active = t.workers > 0;
  const w = t.workshop ?? { craftedTools: 14, forgedWeapons: 10, ironStock: 40, cartActive: false };
  t.plinth('#80766b', '#5f564d', '#463f37', 3);
  // soot-stained working floor
  groundPatch(ctx, gx, gy + 0.1, 1.8, 1.7, '#3e3731', 51, 0.5);

  const glow = active ? 0.85 + Math.sin(t.now * 0.012) * 0.15 : 0.5 + Math.sin(t.now * 0.006) * 0.1;

  // ---- open tool/armoury shed to the west (drawn first, it is behind the smithy)
  const shx = gx - 0.55;
  const shy = gy - 0.5;
  box(ctx, shx, shy - 0.12, 0.8, 0.3, 3 + 17, '#8c663f', { elev: 3, tex: 'plank', seed: 8 });
  const deck = box(ctx, shx, shy + 0.05, 0.85, 0.7, 5, '#a67f54', { elev: 3, tex: 'plank', noShadow: true });
  void deck;
  const tools = Math.min(5, Math.max(2, Math.floor(w.craftedTools / 5)));
  const rail0 = gp(shx - 0.3, shy - 0.1, 17);
  const rail1 = gp(shx + 0.3, shy - 0.1, 17);
  ctx.strokeStyle = '#c79b63';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(rail0.x, rail0.y);
  ctx.lineTo(rail1.x, rail1.y);
  ctx.stroke();
  for (let i = 0; i < tools; i++) {
    const f = (i + 0.5) / tools;
    const x = rail0.x + (rail1.x - rail0.x) * f;
    const y = rail0.y + (rail1.y - rail0.y) * f;
    ctx.strokeStyle = '#9c7349';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 8);
    ctx.stroke();
    ctx.fillStyle = i % 2 ? '#cbd5e1' : '#e2e8f0';
    ctx.fillRect(x - 1.8, y - 0.5, 3.6, 2);
  }
  for (const [dx, dy] of [
    [-1, 1],
    [1, 1],
  ]) {
    const p = gp(shx + dx * 0.4, shy + 0.35 * dy, 3);
    ctx.strokeStyle = '#5c3d22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - 17);
    ctx.stroke();
  }
  gableRoof(ctx, shx, shy + 0.05, 0.95, 0.85, 20, 7 + (L >= 3 ? 1 : 0), { kind: L >= 4 ? 'slate' : L >= 2 ? 'shingle' : 'plank', color: L >= 4 ? '#4d5563' : '#7a4f2a' }, { axis: 'x', overhang: 0.07, gableColor: '#8c663f' });

  // ---- main smithy (grows and changes with level)
  const sx = L === 1 ? 1.1 : L === 2 ? 1.2 : 1.35;
  const sy = L === 1 ? 0.85 : 0.95;
  const wallH = L === 1 ? 16 : L === 2 ? 20 : L === 3 ? 24 : 28;
  const wallC = L === 1 ? '#8a7f70' : L === 2 ? '#8f8577' : L === 3 ? '#7b7468' : '#6c6862';
  const mx = gx + 0.3;
  const my = gy - 0.45;
  const main = box(ctx, mx, my, sx, sy, 3 + wallH, wallC, { elev: 3, tex: L >= 3 ? 'ashlar' : 'rubble', seed: 3 });
  // glowing hearth opening in the front face
  const hearth = main;
  const hc = facePt(main, 'L', 0.3, 3);
  ctx.fillStyle = `rgba(251,146,60,${0.22 * glow})`;
  ctx.beginPath();
  ctx.arc(hc.x, hc.y + 4, active ? 22 : 14, 0, Math.PI * 2);
  ctx.fill();
  doorOn(ctx, hearth, 'L', 0.3, 0.3, 13, { arch: true, color: '#1a0f08', frame: '#6a1f12' });
  ctx.fillStyle = `rgba(251,120,30,${glow})`;
  ctx.beginPath();
  ctx.roundRect(hc.x - 5, hc.y - 9, 10, 8, [4.5, 4.5, 0, 0]);
  ctx.fill();
  ctx.fillStyle = active ? '#fef08a' : '#fdba74';
  ctx.fillRect(hc.x - 2.4, hc.y - 6, 4.8, 3.6);
  if (L >= 2) windowOn(ctx, main, 'R', 0.5, 3 + wallH * 0.45, 0.2, 6, { lit: true, barred: true, frame: '#2a2420' });
  const roofColor = L === 1 ? '#6a4a2c' : L === 2 ? '#9a4a2c' : '#4d5563';
  gableRoof(ctx, mx, my, sx, sy, 3 + wallH, 10 + L, { kind: L === 1 ? 'plank' : L === 2 ? 'tile' : 'slate', color: roofColor }, { axis: 'x', overhang: 0.09, gableColor: wallC });
  // iron straps on the furnace body (levels 3+)
  if (L >= 3) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    for (const bh of [9, 17]) {
      const a = gp(mx - sx / 2, my + sy / 2, 3 + bh);
      const b = gp(mx + sx / 2, my + sy / 2, 3 + bh);
      const c = gp(mx + sx / 2, my - sy / 2, 3 + bh);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  }

  // ---- chimney(s)
  const chH = 3 + wallH + 14 + L * 4;
  chimney(ctx, mx - 0.4, my - 0.15, 0.34, 3 + wallH * 0.6, chH, L >= 3 ? '#8a5446' : '#8a7d6a');
  const cp = gp(mx - 0.4, my - 0.15, chH + 3);
  smoke(ctx, cp.x, cp.y, t.now, active ? 1.1 : 0.35, '120,114,108');
  if (active) {
    for (let i = 0; i < 3; i++) {
      const c = (t.now * 0.001 + i * 0.33) % 1;
      ctx.fillStyle = `rgba(251,146,60,${(1 - c) * 0.9})`;
      ctx.fillRect(cp.x + Math.cos(c * 9 + i) * 4, cp.y - 2 - c * 14, 1.5, 1.5);
    }
  }
  if (L >= 4) {
    chimney(ctx, mx + 0.3, my - 0.2, 0.26, 3 + wallH * 0.6, chH - 8, '#8a5446');
    const c2 = gp(mx + 0.3, my - 0.2, chH - 5);
    smoke(ctx, c2.x, c2.y, t.now + 500, active ? 0.9 : 0.3, '120,114,108');
  }

  // ---- foreground: anvil, quench barrel, grindstone, ingots, weapons, cart
  const anvil = gp(gx + 0.15, gy + 0.62, 3);
  ctx.fillStyle = '#5c3d22';
  ctx.fillRect(anvil.x - 3.6, anvil.y - 7, 7.2, 7);
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(anvil.x - 5, anvil.y - 7);
  ctx.lineTo(anvil.x + 4, anvil.y - 7);
  ctx.lineTo(anvil.x + 3, anvil.y - 10);
  ctx.lineTo(anvil.x + 7, anvil.y - 10.8);
  ctx.lineTo(anvil.x + 3, anvil.y - 12);
  ctx.lineTo(anvil.x - 5, anvil.y - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#64748b';
  ctx.fillRect(anvil.x - 5, anvil.y - 12.6, 8, 1.4);
  if (active) {
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(anvil.x - 3, anvil.y - 13.6, 6, 1.4);
    if (Math.sin(t.now * 0.018) > 0.5) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(anvil.x + 3, anvil.y - 15, 1.5, 0, Math.PI * 2);
      ctx.arc(anvil.x - 3, anvil.y - 16, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const bp = gp(gx - 0.45, gy + 0.62, 3);
  barrel(ctx, bp.x, bp.y, 0.9, '#6b4226');
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y - 8.6, 3, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (active) {
    const s = (t.now * 0.0012) % 1;
    ctx.fillStyle = `rgba(226,232,240,${(1 - s) * 0.45})`;
    ctx.beginPath();
    ctx.arc(bp.x + Math.sin(s * 4) * 1.5, bp.y - 12 - s * 8, 2 + s * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // ingot stack
  const ing = gp(gx + 0.62, gy + 0.12, 3);
  const rows = Math.min(3, Math.max(1, Math.floor(w.ironStock / 25) + 1));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < rows - r; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#94a3b8' : '#cbd5e1';
      ctx.fillRect(ing.x - 6 + c * 8 + r * 4, ing.y - 3 - r * 3, 7.4, 2.8);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(ing.x - 6 + c * 8 + r * 4, ing.y - 3 - r * 3, 7.4, 2.8);
    }
  }
  // grindstone
  const gs = gp(gx - 0.85, gy + 0.3, 3);
  ctx.strokeStyle = '#6b4626';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(gs.x - 4, gs.y);
  ctx.lineTo(gs.x - 1, gs.y - 6);
  ctx.lineTo(gs.x + 3, gs.y);
  ctx.stroke();
  ctx.fillStyle = '#a8a29e';
  ctx.strokeStyle = '#57534e';
  ctx.beginPath();
  ctx.arc(gs.x, gs.y - 7, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const ang = active ? t.now * 0.015 : 0.4;
  ctx.beginPath();
  for (const k of [0, Math.PI / 2]) {
    ctx.moveTo(gs.x - Math.cos(ang + k) * 2.6, gs.y - 7 - Math.sin(ang + k) * 2.6);
    ctx.lineTo(gs.x + Math.cos(ang + k) * 2.6, gs.y - 7 + Math.sin(ang + k) * 2.6);
  }
  ctx.stroke();
  // weapons rack (count follows stock)
  const nW = Math.min(4, Math.max(2, Math.floor(w.forgedWeapons / 4)));
  const wr = gp(gx + 0.85, gy + 0.55, 3);
  ctx.strokeStyle = '#5c3d22';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(wr.x - 7, wr.y);
  ctx.lineTo(wr.x - 7, wr.y - 11);
  ctx.moveTo(wr.x + 7, wr.y);
  ctx.lineTo(wr.x + 7, wr.y - 11);
  ctx.moveTo(wr.x - 8, wr.y - 9);
  ctx.lineTo(wr.x + 8, wr.y - 9);
  ctx.stroke();
  for (let i = 0; i < nW; i++) {
    const x = wr.x - 5 + (10 * i) / Math.max(1, nW - 1);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x, wr.y - 3);
    ctx.lineTo(x + 0.5, wr.y - 16);
    ctx.stroke();
    ctx.fillStyle = '#e0a526';
    ctx.fillRect(x - 1.3, wr.y - 6, 2.8, 1);
  }
  if (L >= 2) {
    // stacked tool chests
    const chests = Math.min(3, Math.max(1, Math.floor(w.craftedTools / 10)));
    for (let i = 0; i < chests; i++) {
      box(ctx, gx + 0.35 + i * 0.26, gy - 0.05, 0.22, 0.2, 3 + 5, i % 2 ? '#734720' : '#8b5a2b', { elev: 3, tex: 'plank', noShadow: true });
    }
  }
  if (L >= 4) {
    const fp = gp(mx + 0.3, my - 0.2, chH + 3);
    flag(ctx, fp.x, fp.y, 8, '#b3262f', t.now, 10);
  }
  if (t.handCart) t.handCart(gx + 0.85, gy + 0.9, w.cartActive ? 'tools' : 'iron_tools');
  void hash;
  t.damage(gx - 0.2, gy - 0.3, chH + 4);
}
