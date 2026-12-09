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
  if (isDevMode()) return null;
  if (!ref.current || ref.current.seed !== seed) {
    ref.current = { seed, start: now, skipped: false };
  }
  const cur = ref.current;
  if (cur.skipped) return null;
  const t = now - cur.start;
  return t < CARAVAN_INTRO_MS ? t : null;
}

/** Test mode: the page opened with ?dev=1 */
export function isDevMode(): boolean {
  try {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('dev') === '1';
  } catch {
    return false;
  }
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

/** Shaded box: lit top, lit front face and a darker side, so the wagon reads as solid wood */
function woodBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, shade: string) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = shade;
  ctx.fillRect(x + w - 1.2, y, 1.2, h);
  ctx.fillRect(x, y + h - 0.8, w, 0.8);
}

/** Wheel seen at an angle: dark tyre, rim, six spokes and hub; rotates with the travel phase */
function wheel(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, phase: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2B1A0C';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.82, r * 0.57, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#7A5230';
  ctx.fill();
  // iron tyre with a highlight on the top edge
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.98, r * 0.68, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#4B4B4F';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.3, r * 0.94, r * 0.62, 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.strokeStyle = '#9A9AA0';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.strokeStyle = '#4A2F16';
  ctx.lineWidth = 0.5;
  for (let i = 0; i < 6; i++) {
    const a = phase + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.56);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = '#3E2814';
  ctx.fill();
}

/** Animal or rider leg pair that swings with the walk cycle */
function legs(ctx: CanvasRenderingContext2D, x: number, y: number, swing: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 1.6, y);
  ctx.lineTo(x - 1.6 + swing, y + 3.4);
  ctx.moveTo(x + 1.6, y);
  ctx.lineTo(x + 1.6 - swing, y + 3.4);
  ctx.stroke();
}

/**
 * Caravan at a grid position, facing the keep: a timber wagon with a canvas tilt,
 * cargo and a tarp, two oxen in a yoke, four escort horsemen and two drivers,
 * with dust behind it. Everything moves with the travel phase.
 */
export function drawCaravan(ctx: CanvasRenderingContext2D, gx: number, gy: number, t: number) {
  const c = gridToIsoLocal(gx, gy);
  const S = 2.1;
  const walk = t * 0.011;
  const bob = Math.sin(walk * 2) * 0.35;
  const swing = Math.sin(walk * 4) * 1.4;

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(S, S);
  ctx.translate(-c.x, -c.y);
  const x = c.x;
  const y = c.y + bob;

  // Dust kicked up behind the wagon
  for (let i = 0; i < 5; i++) {
    const k = (t * 0.0009 + i / 5) % 1;
    ctx.beginPath();
    ctx.arc(x + 14 + k * 16, y - 2 - k * 3, 1.2 + k * 2.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(214, 196, 160, ${0.35 * (1 - k)})`;
    ctx.fill();
  }

  // Shafts and oxen in the yoke (drawn before the wagon body)
  ctx.strokeStyle = '#5A3D20';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 9, y - 2);
  ctx.lineTo(x - 19, y + 1);
  ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const ox = x - 23 - i * 5;
    const oy = y + 2 + i * 1.2;
    const sw = i === 0 ? swing : -swing;
    legs(ctx, ox, oy + 1, sw * 0.6, '#4A3018');
    ctx.beginPath();
    ctx.ellipse(ox, oy - 1, 4.6, 2.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7B5234';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ox - 4.2, oy - 2.4, 1.9, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8E6240';
    ctx.fill();
    ctx.strokeStyle = '#E8DCC0';
    ctx.beginPath();
    ctx.moveTo(ox - 5, oy - 3.6);
    ctx.lineTo(ox - 6, oy - 5.4);
    ctx.stroke();
    // harness strap across the chest and a brass bell
    ctx.strokeStyle = '#2E1C0E';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(ox - 2, oy - 3.4);
    ctx.lineTo(ox + 1.5, oy + 1.2);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(ox + 1, oy - 3.2, 0.7, 0, Math.PI * 2); ctx.fillStyle = '#D4A74A'; ctx.fill();
  }
  // Yoke bar across both necks
  ctx.strokeStyle = '#5A3A1C';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 20, y - 2.5);
  ctx.lineTo(x - 26, y - 1.5);
  ctx.stroke();

  // Wagon bed and sideboards
  woodBox(ctx, x - 10, y - 8, 20, 6, '#7A5530', '#4E3519');
  for (let i = 0; i < 3; i++) ctx.fillRect(x - 10, y - 8 + i * 2, 20, 0.4);
  // Spear bundle lashed to the sideboard
  ctx.strokeStyle = '#8A6A3A';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + 9.5 + i * 0.3, y - 9 - i * 0.2);
    ctx.lineTo(x + 10.5 + i * 0.3, y - 19 - i * 0.2);
    ctx.stroke();
  }
  ctx.fillStyle = '#B9BEC4';
  ctx.beginPath();
  ctx.moveTo(x + 9.5, y - 19);
  ctx.lineTo(x + 10.5, y - 22);
  ctx.lineTo(x + 11, y - 19);
  ctx.fill();
  // Cargo: sacks, barrels and crates piled in the bed
  ctx.beginPath(); ctx.ellipse(x - 6, y - 10.5, 3, 2.4, 0, 0, Math.PI * 2); ctx.fillStyle = '#C8AE76'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - 1, y - 11, 3.3, 2.6, 0, 0, Math.PI * 2); ctx.fillStyle = '#B89858'; ctx.fill();
  // Hooped barrel with two iron bands and a bung
  ctx.beginPath(); ctx.ellipse(x + 7, y - 10, 2.4, 2.9, 0, 0, Math.PI * 2); ctx.fillStyle = '#6E4A2A'; ctx.fill();
  ctx.strokeStyle = '#3D3D42';
  ctx.lineWidth = 0.6;
  for (const hy of [-12.6, -9.6]) {
    ctx.beginPath(); ctx.ellipse(x + 7, y + hy, 2.4, 0.9, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = '#2A1A0C';
  ctx.fillRect(x + 6.6, y - 13.4, 0.8, 0.8);
  // Crate with a rope cross-tie
  woodBox(ctx, x + 2.5, y - 14, 4, 4, '#9A6E3E', '#6B4A26');
  ctx.strokeStyle = '#D8C48E';
  ctx.beginPath();
  ctx.moveTo(x + 2.5, y - 12); ctx.lineTo(x + 6.5, y - 12);
  ctx.stroke();
  // Water skin hanging from the hoop
  ctx.beginPath(); ctx.ellipse(x - 1.5, y - 6.5, 1.5, 2.2, 0.2, 0, Math.PI * 2); ctx.fillStyle = '#7A5A34'; ctx.fill();
  ctx.fillStyle = '#4A3018';
  ctx.fillRect(x - 1.8, y - 9, 0.6, 1);

  // Canvas tilt over hoops, with a lit and a shaded half and rope ties
  ctx.strokeStyle = '#5A3D20';
  ctx.lineWidth = 0.8;
  for (const hx of [-8, -3, 2]) {
    ctx.beginPath();
    ctx.moveTo(x + hx, y - 8);
    ctx.lineTo(x + hx, y - 16);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 8);
  ctx.quadraticCurveTo(x - 4, y - 19.5, x + 6, y - 16.5);
  ctx.lineTo(x + 10, y - 8);
  ctx.closePath();
  ctx.fillStyle = '#EFE4C8';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 1, y - 8);
  ctx.quadraticCurveTo(x + 4, y - 17.5, x + 10, y - 8);
  ctx.closePath();
  ctx.fillStyle = 'rgba(120, 96, 60, 0.28)';
  ctx.fill();
  ctx.strokeStyle = '#A8925E';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // stitched seam and a rolled bottom edge
  ctx.setLineDash([1, 1]);
  ctx.beginPath();
  ctx.moveTo(x - 3, y - 13.5);
  ctx.quadraticCurveTo(x - 1, y - 18, x + 4, y - 14.5);
  ctx.strokeStyle = '#B8A57E';
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#D8CBA8';
  ctx.fillRect(x - 10, y - 8.8, 20, 0.9);
  // Lantern on the front hoop
  ctx.fillStyle = '#4A3018';
  ctx.fillRect(x - 9.2, y - 16, 0.5, 4);
  ctx.beginPath(); ctx.arc(x - 9, y - 16.6, 1.1, 0, Math.PI * 2); ctx.fillStyle = '#FFD27A'; ctx.fill();

  // Front board, driver's bench and the driver on it
  woodBox(ctx, x - 11.5, y - 9, 1.6, 9, '#6A4828', '#4A3018');
  ctx.fillStyle = '#5E4226';
  ctx.fillRect(x - 8, y - 9.5, 4, 1);
  ctx.beginPath();
  ctx.arc(x - 6, y - 12.6, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = '#E6C49A';
  ctx.fill();
  ctx.fillStyle = '#7A6A4E';
  ctx.fillRect(x - 7.6, y - 11.2, 3.2, 3);

  // Wheels: near wheel in front of the body, far one behind
  const spin = walk * 6;
  wheel(ctx, x - 7, y - 1, 3.6, spin);
  wheel(ctx, x + 7, y - 1, 3.6, spin);

  // Escort horsemen with spears and pennants, two on each flank
  const riders: Array<[number, number, number]> = [
    [-13, -8, 0],
    [14, -8, 1],
    [-6, 9, 2],
    [8, 9, 3],
  ];
  for (const [dx, dy, i] of riders) {
    const hx = x + dx;
    const hy = c.y + dy + Math.sin(walk * 4 + i) * 0.4;
    const hs = Math.sin(walk * 8 + i * 1.7) * 1.4;
    legs(ctx, hx, hy + 1, hs, '#4A2E14');
    ctx.beginPath();
    ctx.ellipse(hx, hy, 4.4, 2.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8B5A2B';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(hx + 4.4, hy - 1.6, 1.9, 1.6, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#7A4B24';
    ctx.fill();
    // saddle cloth and shield on the flank
    ctx.beginPath(); ctx.ellipse(hx - 0.5, hy - 1.2, 2.2, 1.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#2F5BA8' : '#C0392B';
    ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx - 2.6, hy + 0.4, 1.3, 1.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#B8A57E';
    ctx.fill();
    ctx.strokeStyle = '#3D3D42';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    // cloak and tunic
    ctx.beginPath();
    ctx.moveTo(hx - 1.4, hy - 6.2);
    ctx.lineTo(hx + 1.6, hy - 6.2);
    ctx.lineTo(hx - 2.6, hy - 1.5);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#2F4068' : '#5A2A22';
    ctx.fill();
    // helmet with a crest
    ctx.beginPath();
    ctx.arc(hx + 0.2, hy - 7.6, 1.6, Math.PI, 0);
    ctx.fillStyle = '#B8BCC4';
    ctx.fill();
    ctx.fillStyle = '#C0392B';
    ctx.fillRect(hx - 0.1, hy - 9.4, 0.6, 1.4);
    ctx.beginPath();
    ctx.arc(hx + 0.2, hy - 7.6, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = '#D6BE8A';
    ctx.fill();
    ctx.strokeStyle = '#C8C8C8';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(hx + 1.6, hy - 6);
    ctx.lineTo(hx + 1.6, hy - 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx + 1.6, hy - 14);
    ctx.lineTo(hx + 4.6, hy - 12.8);
    ctx.lineTo(hx + 1.6, hy - 11.6);
    ctx.fillStyle = i % 2 === 0 ? '#2F5BA8' : '#C0392B';
    ctx.fill();
  }

  // Two drivers walking beside the team, with cloaks and staves
  // Five people with the wagon (two drivers and three servants), matching the population
  const walkers: Array<[number, number, number]> = [
    [-17, -2, 0],
    [-19, 6, 1],
    [-27, 1, 2],
    [-9, 13, 3],
    [-24, -7, 4],
  ];
  for (const [dx, dy, i] of walkers) {
    const wx = x + dx;
    const wy = c.y + dy;
    const ws = Math.sin(walk * 4 + i * 2) * 1.2;
    legs(ctx, wx, wy, ws, '#3E2E1C');
    ctx.fillStyle = '#5A4632';
    ctx.beginPath();
    ctx.moveTo(wx - 1.6, wy - 5);
    ctx.lineTo(wx + 1.6, wy - 5);
    ctx.lineTo(wx + 2, wy);
    ctx.lineTo(wx - 2, wy);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, wy - 6.4, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#E6C49A';
    ctx.fill();
    // wide-brimmed hat and a belt
    ctx.fillStyle = '#7A5A34';
    ctx.fillRect(wx - 2.4, wy - 7.8, 4.8, 0.8);
    ctx.beginPath();
    ctx.moveTo(wx - 1.5, wy - 7.9);
    ctx.lineTo(wx + 1.5, wy - 7.9);
    ctx.lineTo(wx + 1, wy - 9.6);
    ctx.lineTo(wx - 1, wy - 9.6);
    ctx.fill();
    ctx.fillStyle = '#3A2A18';
    ctx.fillRect(wx - 1.6, wy - 3.2, 3.2, 0.6);
    ctx.strokeStyle = '#6B4A28';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(wx + 2.4, wy - 6);
    ctx.lineTo(wx + 2.8, wy + 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** The whole opening: the caravan walks in, then the outpost is raised where it stops */
export function drawCaravanIntro(ctx: CanvasRenderingContext2D, t: number, keepGx: number, keepGy: number) {
  const { gx, gy } = caravanGridAt(t, keepGx, keepGy);

  // The caravan is gone the moment it arrives; its people appear on the land at that moment
  if (t < CARAVAN_WALK_MS) {
    drawCaravan(ctx, gx, gy, t);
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
