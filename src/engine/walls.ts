import type { CastleStructure, GameState, Resources, WallKind, WallSegment } from '../types/game';
import { STAGE1_BLUEPRINTS } from '../config/architecture';

/** Size of the island grid in tiles */
export const WALL_GRID_SIZE = 48;
/** A wall may not reach further than this many tiles from the keep */
export const WALL_MAX_RADIUS = 9;
/** Share of the cost returned when a wall segment is removed */
export const WALL_REFUND_RATIO = 0.5;

/** Cost per tile of wall */
export const WALL_TILE_COST: Record<WallKind, Partial<Resources>> = {
  palisade: { wood: 2 },
  stone: { stone: 3, wood: 2 },
};

export interface WallEnv {
  /** Keep anchor on the grid, the centre of the wall radius */
  keepGx: number;
  keepGy: number;
  /** True for water and mountain tiles that a wall may not cross */
  blocked: (gx: number, gy: number) => boolean;
  /** Level of the keep; stone walls need the stone castle (level 2+) */
  keepLevel: number;
}

/** Tiles from a to b along a straight or 45-degree line, both ends included; null if not a valid line */
export function wallTiles(ax: number, ay: number, bx: number, by: number): Array<[number, number]> | null {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.max(Math.abs(dx), Math.abs(dy));
  if (len === 0) return null;
  const straight = dx === 0 || dy === 0;
  const diagonal = Math.abs(dx) === Math.abs(dy);
  if (!straight && !diagonal) return null;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const tiles: Array<[number, number]> = [];
  for (let i = 0; i <= len; i++) tiles.push([ax + sx * i, ay + sy * i]);
  return tiles;
}

export function wallCost(kind: WallKind, tileCount: number): Partial<Resources> {
  const per = WALL_TILE_COST[kind];
  const cost: Partial<Resources> = {};
  for (const [k, v] of Object.entries(per) as Array<[keyof Resources, number]>) {
    cost[k] = v * tileCount;
  }
  return cost;
}

/** Tiles covered by the building blueprints (built or not) */
function buildingTiles(structures: CastleStructure[]): Set<string> {
  const set = new Set<string>();
  for (const st of structures) {
    const bp = STAGE1_BLUEPRINTS[st.id];
    if (!bp) continue;
    for (let x = bp.minGx; x < bp.minGx + bp.w; x++) {
      for (let y = bp.minGy; y < bp.minGy + bp.h; y++) set.add(`${x},${y}`);
    }
  }
  return set;
}

export interface WallCheck {
  ok: boolean;
  reason?: string;
  tiles: Array<[number, number]>;
  cost: Partial<Resources>;
}

/** Checks a wall line without changing anything */
export function checkWall(
  state: GameState,
  a: [number, number],
  b: [number, number],
  kind: WallKind,
  env: WallEnv
): WallCheck {
  const fail = (reason: string): WallCheck => ({ ok: false, reason, tiles: [], cost: {} });
  const tiles = wallTiles(a[0], a[1], b[0], b[1]);
  if (!tiles) return fail('السور يُرسم في خط مستقيم أو قطري فقط');
  if (kind === 'stone' && env.keepLevel < 2) return fail('السور الحجري يحتاج القصر الحجري (مستوى 2)');
  if (kind === 'palisade' && env.keepLevel < 1) return fail('السياج يحتاج القصبة أولاً');

  for (const [x, y] of tiles) {
    if (x < 0 || y < 0 || x >= WALL_GRID_SIZE || y >= WALL_GRID_SIZE) return fail('السور خارج حدود الأرض');
    if (Math.max(Math.abs(x - env.keepGx), Math.abs(y - env.keepGy)) > WALL_MAX_RADIUS) {
      return fail(`السور لا يبعد أكثر من ${WALL_MAX_RADIUS} خطوة عن القصبة`);
    }
    if (env.blocked(x, y)) return fail('السور لا يعبر المياه أو الجبال');
  }

  const buildings = buildingTiles(state.structures);
  for (const [x, y] of tiles) {
    if (buildings.has(`${x},${y}`)) return fail('السور لا يمر فوق مبنى');
  }

  // Walls may meet at their ends but never share a tile in the middle of a line
  const existing = state.wallSegments ?? [];
  const endpoints = new Set([`${a[0]},${a[1]}`, `${b[0]},${b[1]}`]);
  for (const seg of existing) {
    const others = wallTiles(seg.ax, seg.ay, seg.bx, seg.by) ?? [];
    for (const [x, y] of tiles) {
      const key = `${x},${y}`;
      const hit = others.some(([ox, oy]) => ox === x && oy === y);
      if (hit && !endpoints.has(key)) return fail('السور لا يتقاطع مع سور آخر');
    }
  }

  return { ok: true, tiles, cost: wallCost(kind, tiles.length - 1) };
}

/** Draws a wall line and pays for it. Returns the reason on failure. */
export function placeWall(
  state: GameState,
  a: [number, number],
  b: [number, number],
  kind: WallKind,
  env: WallEnv
): { ok: boolean; reason?: string; segment?: WallSegment } {
  const check = checkWall(state, a, b, kind, env);
  if (!check.ok) return { ok: false, reason: check.reason };
  const cost = check.cost;
  for (const [k, v] of Object.entries(cost) as Array<[keyof Resources, number]>) {
    if ((state.resources[k] ?? 0) < v) return { ok: false, reason: 'الموارد لا تكفي لبناء هذا السور' };
  }
  for (const [k, v] of Object.entries(cost) as Array<[keyof Resources, number]>) {
    state.resources[k] = (state.resources[k] ?? 0) - v;
  }
  const segment: WallSegment = {
    id: `wall_${Date.now().toString(36)}_${(state.wallSegments?.length ?? 0).toString(36)}`,
    ax: a[0],
    ay: a[1],
    bx: b[0],
    by: b[1],
    kind,
  };
  state.wallSegments = [...(state.wallSegments ?? []), segment];
  return { ok: true, segment };
}

/** Removes a wall segment and returns part of its cost */
export function removeWall(state: GameState, id: string): { ok: boolean; reason?: string } {
  const seg = (state.wallSegments ?? []).find((w) => w.id === id);
  if (!seg) return { ok: false, reason: 'السور غير موجود' };
  const tiles = wallTiles(seg.ax, seg.ay, seg.bx, seg.by) ?? [];
  const cost = wallCost(seg.kind, Math.max(0, tiles.length - 1));
  for (const [k, v] of Object.entries(cost) as Array<[keyof Resources, number]>) {
    state.resources[k] = (state.resources[k] ?? 0) + Math.floor(v * WALL_REFUND_RATIO);
  }
  state.wallSegments = (state.wallSegments ?? []).filter((w) => w.id !== id);
  return { ok: true };
}
