import { gridToIsoLocal } from '../engine/isoGrid';

/**
 * Opening of a campaign that starts from a caravan: the caravan walks in from the
 * edge of the map, then raises the wooden outpost in front of the player.
 */
export const CARAVAN_WALK_MS = 6000;
export const CARAVAN_BUILD_MS = 2600;
export const CARAVAN_HOLD_MS = 1400;
export const CARAVAN_INTRO_MS = CARAVAN_WALK_MS + CARAVAN_BUILD_MS + CARAVAN_HOLD_MS;

const CARAVAN_FROM = { gx: 4, gy: 42 };
const CARAVAN_OFFSET_TO_KEEP = { gx: -0.5, gy: 3.5 };

export interface CaravanIntroState {
  seed: number;
  start: number;
  skipped: boolean;
}

/**
 * Returns how far into the opening we are (ms), or null when it is not playing.
 * It plays once per new campaign, only on day 1, while the keep is still wooden.
 */
export function caravanIntroElapsed(
  ref: { current: CaravanIntroState | null },
  keep: { material?: string } | undefined,
  day: number,
  seed: number,
  now: number
): number | null {
  if (!keep || keep.material !== 'wood' || day > 1) return null;
  if (!ref.current || ref.current.seed !== seed) {
    ref.current = { seed, start: now, skipped: false };
  }
  const cur = ref.current;
  if (cur.skipped) return null;
  const t = now - cur.start;
  return t < CARAVAN_INTRO_MS ? t : null;
}

export function caravanIntroCaption(t: number): string {
  if (t < CARAVAN_WALK_MS) return 'تتقدم القافلة إلى موقع القصبة · انقر للتخطي';
  if (t < CARAVAN_WALK_MS + CARAVAN_BUILD_MS) return 'تُقام القصبة الخشبية · انقر للتخطي';
  return 'قامت القصبة الخشبية، ابدأ بجمع الموارد';
}

function fillPoly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>, fill: string) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A box on the grid, lifted by z0 and rising h pixels: top, left and right visible faces */
function isoBox(
  ctx: CanvasRenderingContext2D,
  gx0: number,
  gy0: number,
  gx1: number,
  gy1: number,
  z0: number,
  h: number,
  top: string,
  left: string,
  right: string
) {
  const lift = (gx: number, gy: number, dz: number) => {
    const p = gridToIsoLocal(gx, gy);
    return { x: p.x, y: p.y - dz };
  };
  const A = lift(gx0, gy0, z0);
  const B = lift(gx1, gy0, z0);
  const C = lift(gx1, gy1, z0);
  const D = lift(gx0, gy1, z0);
  const tA = { x: A.x, y: A.y - h };
  const tB = { x: B.x, y: B.y - h };
  const tC = { x: C.x, y: C.y - h };
  const tD = { x: D.x, y: D.y - h };
  fillPoly(ctx, [D, C, tC, tD], left);
  fillPoly(ctx, [B, C, tC, tB], right);
  fillPoly(ctx, [tA, tB, tC, tD], top);
}

/**
 * Wooden outpost on a 3x3 platform around the keep anchor. progress 0..1 grows it
 * from the ground up; at 1 it is complete.
 */
export function drawWoodenOutpost(ctx: CanvasRenderingContext2D, gx: number, gy: number, progress: number) {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0) return;
  const platform = 4 * p;
  isoBox(ctx, gx - 1.5, gy - 1.5, gx + 1.5, gy + 1.5, 0, platform, '#B88B54', '#8A6436', '#6E4D28');

  // Palisade stakes around the platform edge
  ctx.fillStyle = '#5E4226';
  const stakes: Array<[number, number]> = [];
  for (let t = -1.5; t <= 1.5001; t += 0.5) {
    stakes.push([gx + t, gy - 1.5], [gx + t, gy + 1.5], [gx - 1.5, gy + t], [gx + 1.5, gy + t]);
  }
  for (const [sx, sy] of stakes) {
    const g = gridToIsoLocal(sx, sy);
    const h = 12 * p;
    ctx.fillRect(g.x - 1.5, g.y - platform - h, 3, h);
  }

  // Timber tower with a red pitched roof
  const towerZ = platform;
  const towerH = 26 * p;
  isoBox(ctx, gx - 0.6, gy - 0.6, gx + 0.6, gy + 0.6, towerZ, towerH, '#C49A62', '#94703F', '#765430');
  const roofZ = towerZ + towerH;
  const corner = (dx: number, dy: number) => {
    const g = gridToIsoLocal(gx + dx, gy + dy);
    return { x: g.x, y: g.y - roofZ };
  };
  const tA = corner(-0.6, -0.6);
  const tB = corner(0.6, -0.6);
  const tC = corner(0.6, 0.6);
  const tD = corner(-0.6, 0.6);
  const apexBase = gridToIsoLocal(gx, gy);
  const apex = { x: apexBase.x, y: apexBase.y - roofZ - 16 * p };
  fillPoly(ctx, [tD, tA, apex], '#7F2E22');
  fillPoly(ctx, [tA, tB, apex], '#8E3326');
  fillPoly(ctx, [tB, tC, apex], '#9C3B2C');
  fillPoly(ctx, [tC, tD, apex], '#B54A38');

  // Pole and blue banner on top
  ctx.fillStyle = '#4A3018';
  ctx.fillRect(apex.x - 0.8, apex.y - 14 * p, 1.6, 14 * p);
  fillPoly(
    ctx,
    [
      { x: apex.x, y: apex.y - 14 * p },
      { x: apex.x + 10 * p, y: apex.y - 12 * p },
      { x: apex.x, y: apex.y - 9 * p },
    ],
    '#2F5BA8'
  );
}

/** Caravan at a grid position: covered wagon, four escort horsemen and walking drivers */
export function drawCaravan(ctx: CanvasRenderingContext2D, gx: number, gy: number, t: number) {
  const c = gridToIsoLocal(gx, gy);
  const bob = Math.sin(t * 0.012) * 0.8;

  // Wagon body and canvas cover
  ctx.fillStyle = '#7A4E2A';
  ctx.fillRect(c.x - 9, c.y - 10 + bob, 18, 8);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - 10 + bob, 9, 4, 0, Math.PI, 0);
  ctx.fillStyle = '#EDE2C6';
  ctx.fill();
  ctx.fillStyle = '#2E1B0D';
  for (const dx of [-6, 6]) {
    ctx.beginPath();
    ctx.arc(c.x + dx, c.y - 1 + bob, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Escort horsemen
  const riders: Array<[number, number]> = [
    [-16, -4],
    [16, -4],
    [-12, 6],
    [12, 6],
  ];
  for (const [dx, dy] of riders) {
    const hx = c.x + dx;
    const hy = c.y + dy + bob;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 4, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8B5A2B';
    ctx.fill();
    ctx.fillStyle = '#3B4A6B';
    ctx.fillRect(hx - 1, hy - 6, 2, 4);
    ctx.beginPath();
    ctx.arc(hx, hy - 7, 1.3, 0, Math.PI * 2);
    ctx.fillStyle = '#C9B07A';
    ctx.fill();
  }

  // Drivers walking beside the wagon
  const walkers: Array<[number, number]> = [
    [-22, 2],
    [22, 2],
    [-2, 10],
    [-20, -10],
    [20, -10],
  ];
  walkers.forEach(([dx, dy], i) => {
    const wx = c.x + dx;
    const wy = c.y + dy + Math.sin(t * 0.014 + i) * 0.8;
    ctx.fillStyle = '#5A4632';
    ctx.fillRect(wx - 1.2, wy - 5, 2.4, 5);
    ctx.beginPath();
    ctx.arc(wx, wy - 6, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = '#E6C49A';
    ctx.fill();
  });
}

/** The whole opening: the caravan walks in, then the outpost is raised where it stops */
export function drawCaravanIntro(ctx: CanvasRenderingContext2D, t: number, keepGx: number, keepGy: number) {
  const walkT = Math.min(1, t / CARAVAN_WALK_MS);
  const eased = 1 - (1 - walkT) * (1 - walkT);
  const toGx = keepGx + CARAVAN_OFFSET_TO_KEEP.gx;
  const toGy = keepGy + CARAVAN_OFFSET_TO_KEEP.gy;
  const gx = CARAVAN_FROM.gx + (toGx - CARAVAN_FROM.gx) * eased;
  const gy = CARAVAN_FROM.gy + (toGy - CARAVAN_FROM.gy) * eased;

  // The caravan leaves once the outpost is raised
  const leaving = t - CARAVAN_WALK_MS - CARAVAN_BUILD_MS;
  const alpha = leaving > 0 ? Math.max(0, 1 - leaving / CARAVAN_HOLD_MS) : 1;
  if (alpha > 0) {
    ctx.globalAlpha = alpha;
    drawCaravan(ctx, gx, gy, t);
    ctx.globalAlpha = 1;
  }

  const buildP = (t - CARAVAN_WALK_MS) / CARAVAN_BUILD_MS;
  drawWoodenOutpost(ctx, keepGx, keepGy, buildP);
}
