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

/** Where the caravan is on the grid at time t (ms into the opening) */
export function caravanGridAt(t: number, keepGx: number, keepGy: number): { gx: number; gy: number } {
  const walkT = Math.min(1, t / CARAVAN_WALK_MS);
  const eased = 1 - (1 - walkT) * (1 - walkT);
  const toGx = keepGx + CARAVAN_OFFSET_TO_KEEP.gx;
  const toGy = keepGy + CARAVAN_OFFSET_TO_KEEP.gy;
  return {
    gx: CARAVAN_FROM.gx + (toGx - CARAVAN_FROM.gx) * eased,
    gy: CARAVAN_FROM.gy + (toGy - CARAVAN_FROM.gy) * eased,
  };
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
export function isoBox(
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

/** Caravan at a grid position: covered wagon with cargo, two oxen, four escort horsemen and drivers */
export function drawCaravan(ctx: CanvasRenderingContext2D, gx: number, gy: number, t: number) {
  const c = gridToIsoLocal(gx, gy);
  const S = 2.1;
  const bob = Math.sin(t * 0.012) * 0.6;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(S, S);
  ctx.translate(-c.x, -c.y);
  const x = c.x;
  const y = c.y + bob;

  // Wagon bed with planks, then cargo: sacks and crates
  ctx.fillStyle = '#6E4A2A';
  ctx.fillRect(x - 10, y - 9, 20, 7);
  ctx.fillStyle = '#8B5E34';
  for (let i = 0; i < 4; i++) ctx.fillRect(x - 10, y - 9 + i * 1.8, 20, 0.8);
  ctx.fillStyle = '#B8924F';
  ctx.beginPath(); ctx.ellipse(x - 5, y - 11, 3.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + 3, y - 11.5, 3.6, 2.9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7A5530';
  ctx.fillRect(x - 1, y - 14, 4, 3.5);
  ctx.fillRect(x + 6, y - 12.5, 3, 3);

  // Canvas cover over hoops
  ctx.strokeStyle = '#5A3D20';
  ctx.lineWidth = 0.8;
  for (const hx of [-8, -2, 4]) {
    ctx.beginPath();
    ctx.moveTo(x + hx, y - 9);
    ctx.lineTo(x + hx, y - 17);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(x, y - 17, 9.5, 4, 0, Math.PI, 0);
  ctx.fillStyle = '#EDE2C6';
  ctx.fill();
  ctx.strokeStyle = '#B8A57E';
  ctx.stroke();

  // Wheels with spokes
  for (const dx of [-7, 7]) {
    ctx.beginPath();
    ctx.arc(x + dx, y - 1, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#3A2412';
    ctx.fill();
    ctx.strokeStyle = '#6E4A2A';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x + dx - 3, y - 1);
    ctx.lineTo(x + dx + 3, y - 1);
    ctx.moveTo(x + dx, y - 4);
    ctx.lineTo(x + dx, y + 2);
    ctx.stroke();
  }

  // Two oxen in the yoke ahead of the wagon
  for (const [ox, oy] of [[-19, 2], [-22, 4]] as Array<[number, number]>) {
    const bx = x + ox;
    const by = y + oy + Math.sin(t * 0.01 + ox) * 0.4;
    ctx.fillStyle = '#7B5234';
    ctx.beginPath(); ctx.ellipse(bx, by, 4.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(bx + 3, by - 4.2, 2.4, 3.2);
    ctx.fillStyle = '#4A3018';
    ctx.fillRect(bx - 3, by + 1.4, 1, 2.2);
    ctx.fillRect(bx + 1.5, by + 1.4, 1, 2.2);
  }
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = '#5A3D20';
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 1);
  ctx.lineTo(x - 17, y + 1);
  ctx.stroke();

  // Escort horsemen with spears
  const riders: Array<[number, number]> = [
    [-14, -7],
    [14, -7],
    [-9, 8],
    [9, 8],
  ];
  riders.forEach(([dx, dy], i) => {
    const hx = x + dx;
    const hy = c.y + dy + Math.sin(t * 0.016 + i) * 0.5;
    ctx.fillStyle = '#8B5A2B';
    ctx.beginPath(); ctx.ellipse(hx, hy, 4.2, 2.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5A3A1C';
    ctx.fillRect(hx - 2.6, hy + 1.6, 0.9, 2.4);
    ctx.fillRect(hx + 1.8, hy + 1.6, 0.9, 2.4);
    ctx.fillStyle = '#2F4068';
    ctx.fillRect(hx - 1, hy - 6.5, 2.2, 4.5);
    ctx.beginPath(); ctx.arc(hx, hy - 7.6, 1.4, 0, Math.PI * 2); ctx.fillStyle = '#C9B07A'; ctx.fill();
    ctx.strokeStyle = '#C8C8C8';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(hx + 1.2, hy - 6); ctx.lineTo(hx + 1.2, hy - 13); ctx.stroke();
  });

  // Drivers walking beside the wagon
  const walkers: Array<[number, number]> = [
    [-6, 10],
    [6, 10],
    [-20, -6],
  ];
  walkers.forEach(([dx, dy], i) => {
    const wx = x + dx;
    const wy = c.y + dy + Math.sin(t * 0.014 + i) * 0.6;
    ctx.fillStyle = '#5A4632';
    ctx.fillRect(wx - 1.3, wy - 5, 2.6, 5);
    ctx.fillStyle = '#6B4F2E';
    ctx.fillRect(wx - 1.3, wy - 1, 0.9, 3.2);
    ctx.fillRect(wx + 0.4, wy - 1, 0.9, 3.2);
    ctx.beginPath(); ctx.arc(wx, wy - 6.2, 1.5, 0, Math.PI * 2); ctx.fillStyle = '#E6C49A'; ctx.fill();
  });
  ctx.restore();
}

/** The whole opening: the caravan walks in, then the outpost is raised where it stops */
export function drawCaravanIntro(ctx: CanvasRenderingContext2D, t: number, keepGx: number, keepGy: number) {
  const { gx, gy } = caravanGridAt(t, keepGx, keepGy);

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

/** Primitive storehouse before the stone castle: a wooden pallet with crates, sacks and a cloth cover */
export function drawPrimitiveDepot(ctx: CanvasRenderingContext2D, gx: number, gy: number) {
  isoBox(ctx, gx - 1.2, gy - 1.2, gx + 1.2, gy + 1.2, 0, 3, '#A8844E', '#7A5C34', '#5E4526');
  // crates
  isoBox(ctx, gx - 0.9, gy - 0.6, gx - 0.1, gy + 0.2, 3, 7, '#B98D52', '#8A6236', '#6B4A28');
  isoBox(ctx, gx + 0.1, gy - 0.9, gx + 0.8, gy - 0.1, 3, 5, '#C49A5E', '#927045', '#72532F');
  // sacks on the front
  for (const [sx, sy] of [[0.4, 0.6], [0.9, 0.4]] as Array<[number, number]>) {
    const g = gridToIsoLocal(gx + sx, gy + sy);
    ctx.beginPath();
    ctx.ellipse(g.x, g.y - 4, 4.2, 3.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#D9C7A0';
    ctx.fill();
    ctx.strokeStyle = '#8F7C57';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  // four posts with a ridge pole: open-sided, so the crates stay visible
  const top = 14;
  const corner = (dx: number, dy: number) => gridToIsoLocal(gx + dx, gy + dy);
  const posts = [corner(-1.1, -1.1), corner(1.1, -1.1), corner(1.1, 1.1), corner(-1.1, 1.1)];
  ctx.strokeStyle = '#5E4226';
  ctx.lineWidth = 1;
  for (const p of posts) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - top);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(posts[0].x, posts[0].y - top);
  ctx.lineTo(posts[2].x, posts[2].y - top);
  ctx.moveTo(posts[1].x, posts[1].y - top);
  ctx.lineTo(posts[3].x, posts[3].y - top);
  ctx.stroke();
}
