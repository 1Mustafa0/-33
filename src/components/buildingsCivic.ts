import {
  type Ctx,
  barrel,
  box,
  chimney,
  crate,
  doorOn,
  flag,
  gableRoof,
  gp,
  groundPatch,
  hayBale,
  hipRoof,
  sack,
  smoke,
  windowOn,
} from './buildingKit';
import { cone, cylinder, dome } from './buildingProps';
import type { CivicId } from '../engine/civic';
import { drawConstructionSite, type SiteFootprint } from './buildingSites';

function tree(ctx: Ctx, gx: number, gy: number, s: number, now: number, fruit: boolean) {
  const p = gp(gx, gy);
  ctx.fillStyle = 'rgba(15,10,5,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y, 8 * s, 3 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5b3d20';
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x, p.y - 12 * s);
  ctx.stroke();
  const sway = Math.sin(now * 0.002 + gx * 3) * 0.8;
  ctx.fillStyle = '#3f7f3a';
  ctx.beginPath();
  ctx.ellipse(p.x + sway, p.y - 17 * s, 9 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#58a04c';
  ctx.beginPath();
  ctx.ellipse(p.x + sway - 2, p.y - 19 * s, 5 * s, 4.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  if (fruit) {
    ctx.fillStyle = '#c0392b';
    for (const [dx, dy] of [[-4, -16], [3, -14], [5, -20], [-2, -21]]) {
      ctx.beginPath();
      ctx.arc(p.x + dx * s + sway, p.y + dy * s, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function sailWheel(ctx: Ctx, x: number, y: number, r: number, now: number, spin: boolean) {
  const ang = spin ? now * 0.0012 : 0.4;
  ctx.strokeStyle = '#d8cdb0';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,232,214,0.85)';
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25);
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    ctx.lineTo(x + Math.cos(a + 0.35) * r * 0.9, y + Math.sin(a + 0.35) * r * 0.9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#5b3d20';
  ctx.beginPath();
  ctx.arc(x, y, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

/** Illustrated models for the civic (people-pleasing / food chain) buildings. */
export function drawCivicBuilding(ctx: Ctx, id: CivicId, fp: SiteFootprint, now: number) {
  const cx = fp.minGx + fp.w / 2;
  const cy = fp.minGy + fp.h / 2;
  groundPatch(ctx, cx, cy, fp.w * 0.48, fp.h * 0.48, '#a39274', fp.minGx + fp.minGy * 3, 0.55);

  switch (id) {
    case 'mill': {
      const tower = box(ctx, cx, cy, 1.2, 1.2, 26, '#d4cab4', { tex: 'plaster', seed: 3 });
      doorOn(ctx, tower, 'L', 0.5, 0.26, 12, { arch: true });
      windowOn(ctx, tower, 'R', 0.5, 15, 0.18, 7, { lit: true });
      hipRoof(ctx, cx, cy, 1.2, 1.2, 26, 12, { kind: 'shingle', color: '#8a4a33' });
      const hub = gp(cx + 0.25, cy + 0.5, 30);
      sailWheel(ctx, hub.x, hub.y, 24, now, true);
      sack(ctx, gp(cx - 0.9, cy + 0.7).x, gp(cx - 0.9, cy + 0.7).y);
      sack(ctx, gp(cx - 0.7, cy + 0.85).x, gp(cx - 0.7, cy + 0.85).y, '#cdbd92');
      break;
    }
    case 'bakery': {
      const house = box(ctx, cx, cy - 0.05, 1.5, 1.3, 18, '#c9a77a', { tex: 'plaster', seed: 5 });
      doorOn(ctx, house, 'L', 0.35, 0.26, 12, { color: '#4a2f19' });
      windowOn(ctx, house, 'L', 0.75, 9, 0.2, 7, { lit: true, shutter: '#8a4a33' });
      windowOn(ctx, house, 'R', 0.5, 9, 0.22, 7, { lit: true, shutter: '#8a4a33' });
      gableRoof(ctx, cx, cy - 0.05, 1.5, 1.3, 18, 10, { kind: 'tile', color: '#b5502e' }, { axis: 'x', overhang: 0.08, gableColor: '#c9a77a' });
      chimney(ctx, cx + 0.45, cy - 0.35, 0.22, 22, 36);
      const ch = gp(cx + 0.45, cy - 0.35, 38);
      smoke(ctx, ch.x, ch.y, now, 0.8);
      // bread stall
      box(ctx, cx - 0.1, cy + 0.9, 0.9, 0.3, 6, '#7a5430', { tex: 'plank' });
      const bp = gp(cx - 0.1, cy + 0.9, 9);
      ctx.fillStyle = '#d9a35a';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.ellipse(bp.x + i * 5, bp.y + (i % 2), 3.2, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'orchard': {
      for (let i = 0; i < fp.w; i++) {
        for (let j = 0; j < fp.h; j++) {
          tree(ctx, fp.minGx + 0.5 + i, fp.minGy + 0.5 + j, 0.95, now, true);
        }
      }
      crate(ctx, cx + 0.8, cy + fp.h / 2 - 0.1, 0.3, 7, '#9a6c3c');
      break;
    }
    case 'dairy': {
      const barn = box(ctx, cx - 0.2, cy - 0.35, 1.7, 1.0, 17, '#a8472f', { tex: 'plank', seed: 8 });
      doorOn(ctx, barn, 'L', 0.5, 0.35, 12, { color: '#5a3a22', double: true });
      gableRoof(ctx, cx - 0.2, cy - 0.35, 1.7, 1.0, 17, 10, { kind: 'shingle', color: '#6b5a48' }, { axis: 'x', overhang: 0.08, gableColor: '#a8472f', gableTex: 'plank' });
      // paddock with cows
      const pad = [gp(cx - 1.3, cy + 0.25), gp(cx + 1.3, cy + 0.25), gp(cx + 1.3, cy + 0.95), gp(cx - 1.3, cy + 0.95)];
      ctx.strokeStyle = '#7b5430';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pad.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
      const sway = Math.sin(now * 0.002) * 1.2;
      for (const [dx, spot] of [[-0.7, true], [0.1, false], [0.8, true]] as const) {
        const p = gp(cx + dx, cy + 0.6);
        ctx.fillStyle = '#efe6d2';
        ctx.beginPath();
        ctx.ellipse(p.x + sway * 0.3, p.y - 4, 6, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x + 6 + sway * 0.3, p.y - 6, 2.2, 0, Math.PI * 2);
        ctx.fill();
        if (spot) {
          ctx.fillStyle = '#4a3a2a';
          ctx.beginPath();
          ctx.arc(p.x - 1, p.y - 5, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      hayBale(ctx, cx + 1.1, cy - 0.7, 0.34);
      break;
    }
    case 'brewery': {
      const hall = box(ctx, cx, cy - 0.1, 1.5, 1.2, 17, '#b9a07a', { tex: 'timber', seed: 6, frame: '#5a3d22' });
      doorOn(ctx, hall, 'L', 0.4, 0.3, 11, { color: '#3d2713' });
      windowOn(ctx, hall, 'R', 0.55, 9, 0.2, 7, { lit: true });
      gableRoof(ctx, cx, cy - 0.1, 1.5, 1.2, 17, 10, { kind: 'shingle', color: '#6d4b30' }, { axis: 'y', overhang: 0.08, gableColor: '#b9a07a' });
      for (const [dx, dy] of [[-0.9, 0.7], [-0.55, 0.9], [0.95, 0.8]]) {
        const p = gp(cx + dx, cy + dy);
        barrel(ctx, p.x, p.y, 1.1);
      }
      const vat = gp(cx + 0.9, cy - 0.75);
      cylinder(ctx, vat.x, vat.y, 6, 16, '#a86d3c', '#6b4a2b');
      break;
    }
    case 'inn': {
      const lower = box(ctx, cx, cy - 0.1, 2.0, 1.1, 20, '#cdb98f', { tex: 'timber', seed: 4, frame: '#5a3d22' });
      doorOn(ctx, lower, 'L', 0.45, 0.22, 13, { arch: true, color: '#4a2f19' });
      windowOn(ctx, lower, 'L', 0.18, 10, 0.12, 7, { lit: true });
      windowOn(ctx, lower, 'L', 0.78, 10, 0.12, 7, { lit: true });
      windowOn(ctx, lower, 'R', 0.5, 10, 0.2, 7, { lit: true, shutter: '#6a2f2f' });
      gableRoof(ctx, cx, cy - 0.1, 2.0, 1.1, 20, 11, { kind: 'tile', color: '#a8452c' }, { axis: 'x', overhang: 0.09, gableColor: '#cdb98f' });
      chimney(ctx, cx + 0.7, cy - 0.35, 0.2, 24, 38);
      const ch = gp(cx + 0.7, cy - 0.35, 40);
      smoke(ctx, ch.x, ch.y, now, 0.7);
      // hanging tavern sign
      const sg = gp(cx - 1.02, cy + 0.38, 17);
      ctx.strokeStyle = '#3a2615';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sg.x, sg.y);
      ctx.lineTo(sg.x - 8, sg.y);
      ctx.stroke();
      ctx.fillStyle = '#d9a526';
      ctx.fillRect(sg.x - 14, sg.y + 1, 9, 7);
      barrel(ctx, gp(cx + 1.0, cy + 0.85).x, gp(cx + 1.0, cy + 0.85).y, 1.0);
      break;
    }
    case 'fletcher': {
      const shop = box(ctx, cx, cy - 0.1, 1.5, 1.2, 15, '#b08a5a', { tex: 'plank', seed: 7 });
      doorOn(ctx, shop, 'L', 0.4, 0.26, 10, { color: '#3d2713' });
      windowOn(ctx, shop, 'R', 0.5, 8, 0.2, 6, { lit: true });
      gableRoof(ctx, cx, cy - 0.1, 1.5, 1.2, 15, 9, { kind: 'thatch', color: '#c3a35b' }, { axis: 'x', overhang: 0.09, gableColor: '#b08a5a', gableTex: 'plank' });
      // bows on a rack + target
      const r = gp(cx - 0.9, cy + 0.75);
      ctx.strokeStyle = '#6a4724';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(r.x + i * 5, r.y - 8, 8, -1.2, 1.2);
        ctx.stroke();
      }
      const t = gp(cx + 1.0, cy + 0.65);
      ctx.fillStyle = '#e7d9b6';
      ctx.beginPath();
      ctx.arc(t.x, t.y - 11, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(t.x, t.y - 11, 3.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'poleturner': {
      const shed = box(ctx, cx, cy - 0.2, 1.5, 0.9, 14, '#9a7a4c', { tex: 'plank', seed: 9 });
      doorOn(ctx, shed, 'L', 0.5, 0.35, 10, { color: '#3d2713', double: true });
      gableRoof(ctx, cx, cy - 0.2, 1.5, 0.9, 14, 8, { kind: 'shingle', color: '#6b5a48' }, { axis: 'x', overhang: 0.09, gableColor: '#9a7a4c', gableTex: 'plank' });
      // spear rack
      const r = gp(cx - 0.5, cy + 0.65);
      ctx.strokeStyle = '#7a5a33';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(r.x + i * 4, r.y);
        ctx.lineTo(r.x + i * 4 + 3, r.y - 26);
        ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(r.x + i * 4 + 3, r.y - 26);
        ctx.lineTo(r.x + i * 4 + 5.5, r.y - 21);
        ctx.lineTo(r.x + i * 4 + 0.5, r.y - 21);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'mercenary_camp': {
      // Layered desert tents with pennants and a campfire
      const tent = (tx: number, ty: number, w: number, hgt: number, col: string, stripe: string) => {
        const left = gp(tx - w, ty + w);
        const front = gp(tx + w, ty + w);
        const right = gp(tx + w, ty - w);
        const apex = gp(tx, ty, hgt);
        const shade = (c: string, f: number) => {
          const n = parseInt(c.slice(1), 16);
          const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
          return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
        };
        ctx.fillStyle = 'rgba(20,12,5,0.25)';
        ctx.beginPath();
        ctx.ellipse(front.x - 2, front.y - 1, w * 40, w * 18, 0, 0, Math.PI * 2);
        ctx.fill();
        // left face
        ctx.fillStyle = shade(col, 0.78);
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(front.x, front.y);
        ctx.lineTo(apex.x, apex.y);
        ctx.closePath();
        ctx.fill();
        // right face
        ctx.fillStyle = shade(col, 1.0);
        ctx.beginPath();
        ctx.moveTo(front.x, front.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(apex.x, apex.y);
        ctx.closePath();
        ctx.fill();
        // stripe + dark door slit on the front edge
        ctx.fillStyle = stripe;
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y);
        ctx.lineTo(front.x - 5, front.y);
        ctx.lineTo(front.x + 5, front.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(30,18,8,0.75)';
        ctx.beginPath();
        ctx.moveTo(front.x, front.y);
        ctx.lineTo(front.x - 3, front.y);
        ctx.lineTo(front.x, front.y - hgt * 0.45);
        ctx.lineTo(front.x + 3, front.y);
        ctx.closePath();
        ctx.fill();
        flag(ctx, apex.x, apex.y, 12, '#e0a526', now, 9);
      };
      tent(cx - 0.7, cy - 0.35, 0.55, 36, '#d9c8a0', '#9b2f2f');
      tent(cx + 0.9, cy - 0.3, 0.45, 30, '#cfb98a', '#1f6f6b');
      tent(cx + 0.1, cy + 0.45, 0.4, 26, '#e1d2ad', '#b68a2d');
      const fire = gp(cx - 0.9, cy + 0.65);
      ctx.fillStyle = 'rgba(255,170,60,0.9)';
      ctx.beginPath();
      ctx.ellipse(fire.x, fire.y - 3, 3.2, 5 + Math.sin(now * 0.02) * 1, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'church': {
      const nave = box(ctx, cx, cy + 0.15, 2.3, 1.5, 24, '#d9d3c3', { tex: 'ashlar', seed: 10, block: 0.4 });
      doorOn(ctx, nave, 'L', 0.5, 0.2, 15, { arch: true, color: '#4a2f19', double: true, step: true });
      for (const u of [0.2, 0.8]) windowOn(ctx, nave, 'L', u, 14, 0.1, 10, { arch: true, lit: true });
      windowOn(ctx, nave, 'R', 0.5, 14, 0.16, 10, { arch: true, lit: true });
      gableRoof(ctx, cx, cy + 0.15, 2.3, 1.5, 24, 12, { kind: 'slate', color: '#5c6470' }, { axis: 'x', overhang: 0.07, gableColor: '#d9d3c3' });
      // bell tower with dome and crescent-less finial (neutral)
      const tw = box(ctx, cx - 0.85, cy - 0.7, 0.7, 0.7, 40, '#d2ccba', { tex: 'ashlar', seed: 12, block: 0.3 });
      windowOn(ctx, tw, 'L', 0.5, 30, 0.2, 7, { arch: true, barred: true });
      const tp = gp(cx - 0.85, cy - 0.7, 40);
      cone(ctx, tp.x, tp.y, 9, 20, '#7a3a2a');
      flag(ctx, tp.x, tp.y - 20, 12, '#e0a526', now, 9);
      void dome;
      break;
    }
  }
}

export function drawCivicPlot(
  ctx: Ctx,
  id: CivicId,
  fp: SiteFootprint,
  built: boolean,
  now: number,
  outline: string,
  highlight: boolean
) {
  if (built) drawCivicBuilding(ctx, id, fp, now);
  else drawConstructionSite(ctx, fp, now, outline, highlight);
}
