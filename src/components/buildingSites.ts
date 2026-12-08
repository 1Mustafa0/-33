import { type Ctx, box, crate, gp, groundPatch, logPile, plankStack } from './buildingKit';

export interface SiteFootprint {
  minGx: number;
  minGy: number;
  w: number;
  h: number;
}

/**
 * Empty plot of a building the player has not constructed yet:
 * cleared dirt, surveyor stakes, a few stacked materials and a dashed footprint.
 */
export function drawConstructionSite(
  ctx: Ctx,
  fp: SiteFootprint,
  now: number,
  outline: string,
  active: boolean
) {
  const x0 = fp.minGx;
  const y0 = fp.minGy;
  const x1 = fp.minGx + fp.w;
  const y1 = fp.minGy + fp.h;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;

  groundPatch(ctx, cx, cy, fp.w * 0.46, fp.h * 0.46, '#9a7b53', fp.minGx * 7 + fp.minGy, 0.9);
  groundPatch(ctx, cx, cy, fp.w * 0.3, fp.h * 0.3, '#b0905f', fp.minGx * 3 + fp.minGy * 5, 0.55);

  // dashed footprint
  const c = [gp(x0, y0), gp(x1, y0), gp(x1, y1), gp(x0, y1)];
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = active ? 2.2 : 1.5;
  ctx.strokeStyle = active ? outline : 'rgba(255,224,160,0.78)';
  ctx.beginPath();
  ctx.moveTo(c[0].x, c[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(c[i].x, c[i].y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // corner stakes with a flag of cloth
  const stakes: Array<[number, number]> = [
    [x0 + 0.15, y0 + 0.15],
    [x1 - 0.15, y0 + 0.15],
    [x1 - 0.15, y1 - 0.15],
    [x0 + 0.15, y1 - 0.15],
  ];
  for (const [sx, sy] of stakes) box(ctx, sx, sy, 0.08, 0.08, 16, '#7a5a35', { noShadow: true });

  // materials
  plankStack(ctx, x0 + 0.5, y1 - 0.6, 0.7, 0.3, 3);
  logPile(ctx, x1 - 1.1, y0 + 0.5, 0.8, 3, 'y');
  crate(ctx, x1 - 0.55, y1 - 0.55, 0.32, 8);

  // signpost with a gently swaying pennant
  const sp = gp(cx, y1 - 0.2);
  const sway = Math.sin(now * 0.004) * 1.6;
  ctx.strokeStyle = '#5b3d20';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sp.x, sp.y);
  ctx.lineTo(sp.x, sp.y - 30);
  ctx.stroke();
  ctx.fillStyle = '#e0a526';
  ctx.beginPath();
  ctx.moveTo(sp.x, sp.y - 30);
  ctx.lineTo(sp.x + 15 + sway, sp.y - 26);
  ctx.lineTo(sp.x, sp.y - 21);
  ctx.closePath();
  ctx.fill();
}
