import { type Ctx, type Pt, box, darken, gp, hash, lighten, poly } from './buildingKit';

export function boulder(ctx: Ctx, x: number, y: number, r: number, color = '#8c8472', seed = 1) {
  const n = 9;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const j = 0.78 + hash(seed, i) * 0.4;
    pts.push({ x: x + Math.cos(a) * r * j, y: y - r * 0.55 + Math.sin(a) * r * 0.62 * j });
  }
  ctx.fillStyle = 'rgba(15,10,5,0.26)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.25, y + 0.5, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(x - r, y - r * 1.2, x + r, y);
  g.addColorStop(0, lighten(color, 0.22));
  g.addColorStop(0.55, color);
  g.addColorStop(1, darken(color, 0.32));
  poly(ctx, pts, g, 'rgba(30,22,14,0.45)', 0.6);
}

/** Vertical cylinder (silo, tower drum, column). */
export function cylinder(ctx: Ctx, x: number, y: number, r: number, h: number, color: string, band?: string) {
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, lighten(color, 0.18));
  g.addColorStop(0.45, color);
  g.addColorStop(1, darken(color, 0.34));
  ctx.fillStyle = 'rgba(15,10,5,0.24)';
  ctx.beginPath();
  ctx.ellipse(x + h * 0.3, y + h * 0.1, r * 1.2, r * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x - r, y - h);
  ctx.ellipse(x, y - h, r, r * 0.5, 0, Math.PI, 0, true);
  ctx.lineTo(x + r, y);
  ctx.ellipse(x, y, r, r * 0.5, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lighten(color, 0.2);
  ctx.beginPath();
  ctx.ellipse(x, y - h, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (band) {
    ctx.strokeStyle = band;
    ctx.lineWidth = 1.2;
    for (const t of [0.25, 0.6]) {
      ctx.beginPath();
      ctx.ellipse(x, y - h * t, r, r * 0.5, 0, 0, Math.PI);
      ctx.stroke();
    }
  }
}

export function cone(ctx: Ctx, x: number, y: number, r: number, h: number, color: string) {
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, lighten(color, 0.16));
  g.addColorStop(0.5, color);
  g.addColorStop(1, darken(color, 0.34));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - r * 1.08, y);
  ctx.lineTo(x, y - h);
  ctx.lineTo(x + r * 1.08, y);
  ctx.ellipse(x, y, r * 1.08, r * 0.54, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,8,0,0.28)';
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    ctx.beginPath();
    ctx.ellipse(x, y - h * t * 0.0, r * (1.08 * (1 - t)), r * 0.54 * (1 - t), 0, 0, Math.PI);
    ctx.stroke();
  }
}

export function dome(ctx: Ctx, x: number, y: number, r: number, h: number, color: string, finial = '#e0a526') {
  const g = ctx.createRadialGradient(x - r * 0.35, y - h * 0.75, r * 0.1, x, y - h * 0.3, r * 1.3);
  g.addColorStop(0, lighten(color, 0.34));
  g.addColorStop(0.5, color);
  g.addColorStop(1, darken(color, 0.4));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.bezierCurveTo(x - r, y - h * 1.25, x + r, y - h * 1.25, x + r, y);
  ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = finial;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.94);
  ctx.lineTo(x, y - h * 0.94 - 6);
  ctx.stroke();
  ctx.fillStyle = finial;
  ctx.beginPath();
  ctx.arc(x, y - h * 0.94 - 6.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

/** Tilted striped canvas awning over a counter (sloping toward +gy). */
export function awning(
  ctx: Ctx,
  gx: number,
  gy: number,
  sx: number,
  sy: number,
  backH: number,
  frontH: number,
  palette: string[],
  stripes = 6
) {
  const bw = gp(gx - sx / 2, gy - sy / 2, backH);
  const be = gp(gx + sx / 2, gy - sy / 2, backH);
  const fw = gp(gx - sx / 2, gy + sy / 2, frontH);
  const fe = gp(gx + sx / 2, gy + sy / 2, frontH);
  const mixp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  // soft shadow beneath
  poly(ctx, [
    { x: bw.x + 2, y: bw.y + backH * 0.9 },
    { x: be.x + 2, y: be.y + backH * 0.9 },
    { x: fe.x + 2, y: fe.y + frontH * 0.9 },
    { x: fw.x + 2, y: fw.y + frontH * 0.9 },
  ], 'rgba(20,12,6,0.16)');
  for (let i = 0; i < stripes; i++) {
    const t0 = i / stripes;
    const t1 = (i + 1) / stripes;
    const c = palette[i % palette.length];
    poly(ctx, [mixp(bw, be, t0), mixp(bw, be, t1), mixp(fw, fe, t1), mixp(fw, fe, t0)], c);
    // scalloped valance
    const p3 = mixp(fw, fe, t0);
    const p2 = mixp(fw, fe, t1);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(p3.x, p3.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.quadraticCurveTo((p2.x + p3.x) / 2, (p2.y + p3.y) / 2 + 6, p3.x, p3.y);
    ctx.fill();
    ctx.strokeStyle = darken(c, 0.35);
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40,24,10,0.5)';
  ctx.lineWidth = 0.8;
  poly(ctx, [bw, be, fe, fw], undefined, 'rgba(40,24,10,0.5)', 0.8);
}

/** A tiny counter-stall: wooden table + posts + awning + goods. */
export function stall(
  ctx: Ctx,
  gx: number,
  gy: number,
  elev: number,
  palette: string[],
  goods: 'fruit' | 'cloth' | 'pots' | 'grain' = 'fruit',
  sx = 0.8,
  sy = 0.5,
  now = 0
) {
  // posts
  ctx.strokeStyle = '#5a3d22';
  ctx.lineWidth = 1.8;
  for (const [dx, dy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const a = gp(gx + (dx * sx) / 2, gy + (dy * sy) / 2, elev);
    const b = gp(gx + (dx * sx) / 2, gy + (dy * sy) / 2, elev + (dy < 0 ? 19 : 14));
    if (dy < 0) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  box(ctx, gx, gy + sy * 0.12, sx * 0.94, sy * 0.46, elev + 7, '#9a6c3c', { elev, tex: 'plank', noShadow: true });
  // goods on the counter
  const base = gp(gx, gy + sy * 0.12, elev + 7);
  for (let i = -2; i <= 2; i++) {
    const h = hash(gx, gy, i);
    const px = base.x + i * 4.6;
    const py = base.y + Math.abs(i) * 0.4;
    if (goods === 'fruit') {
      ctx.fillStyle = ['#d9442b', '#e7a13a', '#7aa63b'][(i + 2) % 3];
      ctx.beginPath();
      ctx.arc(px, py - 1.4, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(px - 1, py - 2.4, 1, 1);
    } else if (goods === 'cloth') {
      ctx.fillStyle = ['#b32d4a', '#2f5fa8', '#d6a52a', '#3d8a5a', '#7a3d8a'][(i + 2) % 5];
      ctx.fillRect(px - 2.1, py - 6, 4.2, 5.4);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(px - 2.1, py - 6, 4.2, 1.2);
    } else if (goods === 'pots') {
      ctx.fillStyle = h > 0.5 ? '#b55a30' : '#8f4224';
      ctx.beginPath();
      ctx.ellipse(px, py - 3.2, 2.7, 3.2 + h, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,230,200,0.35)';
      ctx.fillRect(px - 1.4, py - 5, 0.9, 2.6);
    } else {
      ctx.fillStyle = h > 0.5 ? '#e0c068' : '#cba84e';
      ctx.beginPath();
      ctx.ellipse(px, py - 1.4, 3, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  awning(ctx, gx, gy, sx + 0.1, sy + 0.18, elev + 19, elev + 13.5, palette, 6);
  void now;
}
