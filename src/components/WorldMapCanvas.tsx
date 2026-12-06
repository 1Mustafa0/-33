import React, { useEffect, useRef } from 'react';
import { Compass, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CASTLE_INFLUENCE_RADIUS,
  newWorld,
  WORLD_COLS,
  WORLD_RESOURCE_BY_ID,
  WORLD_ROWS,
  type GeneratedWorld,
  type WorldResourceSpec,
  type WorldTile,
} from '../engine/worldGen';
import type { GameState, Kingdom, WorldResourceId } from '../types/game';

export type WorldMapViewMode = 'world' | 'local';

interface WorldMapCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  mapViewMode: WorldMapViewMode;
  selectedResourceFilter: WorldResourceId | null;
  onSelectKingdom: (kingdomId: string) => void;
  onSelectResourceFilter?: (resId: WorldResourceId | null) => void;
  onHoverTileInfo?: (
    info: {
      col: number;
      row: number;
      biomeName: string;
      resSpec?: WorldResourceSpec;
    } | null
  ) => void;
}

const MAP_W = 1000;
const MAP_H = 680;
const PAD_X = 36;
const PAD_Y = 34;
const INNER_W = MAP_W - PAD_X * 2;
const INNER_H = MAP_H - PAD_Y * 2;
const CELL_W = INNER_W / WORLD_COLS;
const CELL_H = INNER_H / WORLD_ROWS;

const MIN_MAP_ZOOM = 0.9;
const MAX_MAP_ZOOM = 2.85;

// Pre-baked HiDPI offscreen canvases keyed by `${seed}_${mode}` (bounded LRU)
const TERRAIN_BAKE_CACHE = new Map<string, HTMLCanvasElement>();

function tileToWorldPx(col: number, row: number): { x: number; y: number } {
  return {
    x: PAD_X + (col + 0.5) * CELL_W,
    y: PAD_Y + (row + 0.5) * CELL_H,
  };
}

/**
 * North-up isometric projection for the local castle territory view:
 * ux = world East offset, uy = world South offset
 * -> North (-uy) is strictly UP, South (+uy) DOWN, East (+ux) RIGHT, West (-ux) LEFT.
 */
function localWorldOffsetToIso(ux: number, uy: number): { x: number; y: number } {
  const stepX = 25;
  const stepY = 12.5;
  return {
    x: MAP_W * 0.5 + ux * stepX,
    y: MAP_H * 0.52 + uy * stepY,
  };
}

function tileHash(x: number, y: number): number {
  return ((x * 73856093) ^ (y * 19349663) ^ 0x9e3779b9) >>> 0;
}

function computeFitTransform(width: number, height: number, dpr: number) {
  const margin = 10 * dpr;
  const availW = Math.max(120, width - margin * 2);
  const availH = Math.max(120, height - margin * 2);
  const scale = Math.min(availW / MAP_W, availH / MAP_H);
  return {
    baseScale: scale,
    baseOx: (width - MAP_W * scale) * 0.5,
    baseOy: (height - MAP_H * scale) * 0.5,
  };
}

function computeRiverFlowMap(world: GeneratedWorld): Map<string, number> {
  const incoming = new Map<string, number>();
  const flow = new Map<string, number>();
  const riverTiles = world.tiles.filter((t) => t.river);
  for (const t of riverTiles) {
    flow.set(`${t.x},${t.y}`, 1);
    if (t.down && t.down.river) {
      const dk = `${t.down.x},${t.down.y}`;
      incoming.set(dk, (incoming.get(dk) ?? 0) + 1);
    }
  }
  const queue = riverTiles.filter((t) => (incoming.get(`${t.x},${t.y}`) ?? 0) === 0);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curFlow = flow.get(`${cur.x},${cur.y}`) ?? 1;
    if (cur.down && cur.down.river) {
      const dk = `${cur.down.x},${cur.down.y}`;
      flow.set(dk, Math.max(flow.get(dk) ?? 1, curFlow + 1));
      const rem = (incoming.get(dk) ?? 1) - 1;
      incoming.set(dk, rem);
      if (rem <= 0) queue.push(cur.down);
    }
  }
  return flow;
}

function isNearAnyCastle(world: GeneratedWorld, x: number, y: number, radius = 2): boolean {
  for (const c of world.castles) {
    if (Math.max(Math.abs(x - c.t.x), Math.abs(y - c.t.y)) <= radius) return true;
  }
  return false;
}

function hasNeighborBiome(
  world: GeneratedWorld,
  x: number,
  y: number,
  biomes: ReadonlyArray<WorldTile['b']>
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const n = world.at(x + dx, y + dy);
      if (n && biomes.includes(n.b)) return true;
    }
  }
  return false;
}

function isForestEdge(world: GeneratedWorld, x: number, y: number): boolean {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const n = world.at(x + dx, y + dy);
    if (!n || n.b !== 'forest') return true;
  }
  return false;
}

function isAdjacentToDesert(world: GeneratedWorld, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = world.at(x + dx, y + dy);
      if (n && n.b === 'desert') return true;
    }
  }
  return false;
}

function getBakedTerrainCanvas(
  world: GeneratedWorld,
  mode: WorldMapViewMode
): HTMLCanvasElement {
  const key = `v3_${world.seed}_${mode}`;
  const existing = TERRAIN_BAKE_CACHE.get(key);
  if (existing) return existing;

  const scale = 2;
  const off = document.createElement('canvas');
  off.width = Math.round(MAP_W * scale);
  off.height = Math.round(MAP_H * scale);
  const octx = off.getContext('2d');
  if (octx) {
    octx.scale(scale, scale);
    if (mode === 'world') {
      bakeWorldTerrain(octx, world);
    } else {
      bakeLocalIsometricTerrain(octx, world);
    }
  }

  if (TERRAIN_BAKE_CACHE.size >= 8) {
    const oldest = TERRAIN_BAKE_CACHE.keys().next().value;
    if (oldest !== undefined) TERRAIN_BAKE_CACHE.delete(oldest);
  }
  TERRAIN_BAKE_CACHE.set(key, off);
  return off;
}

function bakeWorldTerrain(ctx: CanvasRenderingContext2D, world: GeneratedWorld) {
  const bg = ctx.createRadialGradient(MAP_W * 0.5, MAP_H * 0.5, 90, MAP_W * 0.5, MAP_H * 0.5, 640);
  bg.addColorStop(0, '#272017');
  bg.addColorStop(1, '#120E0A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  ctx.fillStyle = '#181410';
  ctx.fillRect(PAD_X - 3, PAD_Y - 3, INNER_W + 6, INNER_H + 6);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD_X, PAD_Y, INNER_W, INNER_H);
  ctx.clip();

  const riverFlow = computeRiverFlowMap(world);
  const tileUnit = Math.min(CELL_W, CELL_H);

  // Layer 1: Exact Biome Ground Base + 3-Tier Water Depth
  for (const t of world.tiles) {
    const px = PAD_X + t.x * CELL_W;
    const py = PAD_Y + t.y * CELL_H;
    const h = tileHash(t.x, t.y);

    if (t.b === 'sea') {
      const seaCol = t.shore
        ? '#4D97AC' // Shallow coastal water
        : t.x > WORLD_COLS * 0.85
        ? '#245B78'
        : '#2C6B8B'; // Deep water
      ctx.fillStyle = seaCol;
      ctx.fillRect(px - 0.35, py - 0.35, CELL_W + 0.7, CELL_H + 0.7);
    } else {
      let base = '#8AA550'; // Plain
      if (t.b === 'plain') {
        base = t.dr <= 2 ? (h % 2 === 0 ? '#91AD55' : '#8AA550') : h % 3 === 0 ? '#819B4A' : '#8AA550';
      } else if (t.b === 'forest') {
        base = h % 2 === 0 ? '#4F7A37' : '#477030';
      } else if (t.b === 'hill') {
        base = h % 2 === 0 ? '#A3915F' : '#998756';
      } else if (t.b === 'mount') {
        base = h % 2 === 0 ? '#857B6D' : '#7A7164';
      } else if (t.b === 'desert') {
        base = h % 2 === 0 ? '#D3B676' : '#C9AC6C';
      }
      ctx.fillStyle = base;
      ctx.fillRect(px - 0.35, py - 0.35, CELL_W + 0.7, CELL_H + 0.7);

      if (t.b === 'desert' && h % 2 === 0) {
        ctx.strokeStyle = 'rgba(155, 118, 56, 0.38)';
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.moveTo(px + 1, py + CELL_H * 0.65);
        ctx.quadraticCurveTo(px + CELL_W * 0.5, py + CELL_H * 0.35, px + CELL_W - 1, py + CELL_H * 0.65);
        ctx.stroke();
      }
    }
  }

  // Layer 2: 3-Step Shoreline Transition (#D3C08C warm sand belt -> #4D97AC shallow -> #2C6B8B deep)
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (const t of world.tiles) {
    if (!t.land) continue;
    const px = PAD_X + t.x * CELL_W;
    const py = PAD_Y + t.y * CELL_H;
    const nN = world.at(t.x, t.y - 1);
    const nS = world.at(t.x, t.y + 1);
    const nW = world.at(t.x - 1, t.y);
    const nE = world.at(t.x + 1, t.y);

    if (t.shore && t.b !== 'mount') {
      ctx.fillStyle = 'rgba(211, 192, 140, 0.32)';
      ctx.fillRect(px, py, CELL_W, CELL_H);
    }

    ctx.strokeStyle = '#D3C08C';
    if (nN && !nN.land) {
      ctx.beginPath();
      ctx.moveTo(px, py + 0.6);
      ctx.lineTo(px + CELL_W, py + 0.6);
      ctx.stroke();
    }
    if (nS && !nS.land) {
      ctx.beginPath();
      ctx.moveTo(px, py + CELL_H - 0.6);
      ctx.lineTo(px + CELL_W, py + CELL_H - 0.6);
      ctx.stroke();
    }
    if (nW && !nW.land) {
      ctx.beginPath();
      ctx.moveTo(px + 0.6, py);
      ctx.lineTo(px + 0.6, py + CELL_H);
      ctx.stroke();
    }
    if (nE && !nE.land) {
      ctx.beginPath();
      ctx.moveTo(px + CELL_W - 0.6, py);
      ctx.lineTo(px + CELL_W - 0.6, py + CELL_H);
      ctx.stroke();
    }
  }

  // Layer 3: Tapered Smooth Organic Rivers (20% width at source -> 45% width at mouth)
  const riverTiles = world.tiles.filter((t) => t.river);
  const riverWidthFor = (t: WorldTile) => {
    const rank = riverFlow.get(`${t.x},${t.y}`) ?? 1;
    const prog = Math.min(1, (rank - 1) / 10);
    return tileUnit * (0.20 + prog * 0.25);
  };
  for (const pass of ['bank', 'water', 'glint'] as const) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const t of riverTiles) {
      if (!t.down) continue;
      const w = riverWidthFor(t);
      const p1 = tileToWorldPx(t.x, t.y);
      const p2 = tileToWorldPx(t.down.x, t.down.y);
      const jx = ((tileHash(t.x, t.y) % 5) - 2) * 0.85;
      const jy = ((tileHash(t.y, t.x) % 5) - 2) * 0.85;
      ctx.strokeStyle =
        pass === 'bank'
          ? 'rgba(138, 108, 66, 0.72)'
          : pass === 'water'
          ? '#2F6784'
          : 'rgba(148, 219, 244, 0.56)';
      ctx.lineWidth = pass === 'bank' ? w + 2.6 : pass === 'water' ? w : Math.max(1.1, w * 0.34);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo((p1.x + p2.x) * 0.5 + jx, (p1.y + p2.y) * 0.5 + jy, p2.x, p2.y);
      ctx.stroke();
    }
  }

  // Layer 5: Low grass blades (0-3), light flowers (0-2) on plain, reeds ONLY near wet non-desert banks
  for (let y = 0; y < WORLD_ROWS; y++) {
    for (let x = 0; x < WORLD_COLS; x++) {
      const t = world.at(x, y);
      if (!t) continue;
      const c = tileToWorldPx(x, y);
      const h = tileHash(x, y);

      if (t.b === 'plain' && !t.river && !t.res) {
        const grassCount = h % 4;
        ctx.strokeStyle = '#5D7E30';
        ctx.lineWidth = 0.9;
        for (let g = 0; g < grassCount; g++) {
          const gx = c.x - 4 + ((h >> (g * 2)) % 8);
          const gy = c.y - 2 + ((h >> (g * 3 + 1)) % 6);
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + (g % 2 === 0 ? -1 : 1), gy - 2.3);
          ctx.stroke();
        }
        const flowerCount = h % 5 === 0 ? (h % 2) + 1 : 0;
        for (let f = 0; f < flowerCount; f++) {
          ctx.fillStyle = f % 2 === 0 ? '#FDE047' : '#F8FAFC';
          ctx.fillRect(c.x - 3 + f * 5, c.y + (h % 3) - 1, 1.5, 1.5);
        }
      }

      // Reeds strictly on wet banks (dr===1 or lake shore), NEVER adjacent to desert
      if (t.land && !t.river && !t.res && t.b !== 'desert' && t.b !== 'mount' && (t.dr === 1 || t.shore)) {
        if (!isAdjacentToDesert(world, x, y) && h % 3 === 0) {
          ctx.strokeStyle = '#3E5E24';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x - 3, c.y + 3);
          ctx.lineTo(c.x - 3.6, c.y - 1.5);
          ctx.moveTo(c.x - 1, c.y + 3.5);
          ctx.lineTo(c.x - 0.5, c.y - 1);
          ctx.stroke();
        }
      }
    }
  }

  // Layer 6: Depth-sorted tall elements (Y ascending) - strictly honoring castle clearings & water/desert exclusions
  for (let y = 0; y < WORLD_ROWS; y++) {
    for (let x = 0; x < WORLD_COLS; x++) {
      const t = world.at(x, y);
      if (!t) continue;
      const c = tileToWorldPx(x, y);
      const h = tileHash(x, y);
      const inClearing = isNearAnyCastle(world, x, y, 2);

      // Page 11 On-Ground Resource Visuals (always unobstructed)
      if (t.res) {
        drawWorldResourceGroundArt(ctx, c.x, c.y, t, h);
        continue;
      }

      if (inClearing) continue; // Castle + 2 tiles clear of tall trees/boulders/hills/mounts

      if (t.b === 'hill') {
        ctx.fillStyle = '#B59E68';
        ctx.beginPath();
        ctx.arc(c.x, c.y + 2.5, 5.8, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(72, 60, 34, 0.34)';
        ctx.beginPath();
        ctx.arc(c.x + 2.2, c.y + 2.5, 4.1, Math.PI * 1.35, 0);
        ctx.fill();
      } else if (t.b === 'forest' && !t.river && t.land) {
        const nearElev = hasNeighborBiome(world, x, y, ['hill', 'mount']);
        const edge = isForestEdge(world, x, y);
        const treeCount = edge ? 1 : 2;
        const slots = edge ? [[0, 0.8]] : [[-2.7, 2.2], [2.7, 1.3]];
        for (let ti = 0; ti < treeCount; ti++) {
          const th = tileHash(x * 7 + ti, y * 13 + ti);
          const scale = 0.75 + ((th % 56) / 100); // 0.75..1.30
          const isPine = nearElev ? th % 10 < 7 : th % 10 >= 7; // 70% pine near hills/mounts, 70% oak near plains/rivers
          const tx = c.x + slots[ti][0];
          const ty = c.y + slots[ti][1];
          if (isPine) {
            drawMiniMapPine(ctx, tx, ty, 5.4 * scale, '#2F6130', '#4D8A3C');
          } else {
            drawMiniMapOak(ctx, tx, ty, 4.2 * scale);
          }
        }
      } else if (t.b === 'plain' && !t.river && h % 33 === 0) {
        // Rare single decorative tree on ~3% of plain tiles
        const scale = 0.78 + ((h % 35) / 100);
        drawMiniMapOak(ctx, c.x, c.y + 1.5, 3.8 * scale);
      } else if (t.b === 'mount' && t.land && !t.river) {
        const mh = 9.4 + (h % 3);
        const mw = 7.6;
        ctx.fillStyle = 'rgba(14, 11, 8, 0.3)';
        ctx.beginPath();
        ctx.ellipse(c.x + 1.6, c.y + 4.8, mw, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // West sunlit face (#A39A8B)
        ctx.fillStyle = '#A39A8B';
        ctx.beginPath();
        ctx.moveTo(c.x - mw, c.y + 4.8);
        ctx.lineTo(c.x, c.y + 4.8 - mh);
        ctx.lineTo(c.x + 0.8, c.y + 4.8);
        ctx.closePath();
        ctx.fill();

        // East shaded face (#746D63)
        ctx.fillStyle = '#746D63';
        ctx.beginPath();
        ctx.moveTo(c.x, c.y + 4.8 - mh);
        ctx.lineTo(c.x + mw, c.y + 4.8);
        ctx.lineTo(c.x + 0.5, c.y + 4.8);
        ctx.closePath();
        ctx.fill();

        // Snow strictly top 30% of mountain ONLY (#FBF8F0)
        const snowFrac = 0.3;
        ctx.fillStyle = '#FBF8F0';
        ctx.beginPath();
        ctx.moveTo(c.x - mw * snowFrac, c.y + 4.8 - mh * (1 - snowFrac));
        ctx.lineTo(c.x, c.y + 4.8 - mh);
        ctx.lineTo(c.x + mw * snowFrac, c.y + 4.8 - mh * (1 - snowFrac));
        ctx.lineTo(c.x, c.y + 4.8 - mh * (1 - snowFrac * 1.18));
        ctx.closePath();
        ctx.fill();
      } else if (t.b === 'desert' && t.shore && !t.river && h % 2 === 0) {
        // Coastal palm silhouette (never oak, pine, flowers, or reeds)
        ctx.strokeStyle = '#5B3D23';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y + 3);
        ctx.quadraticCurveTo(c.x + 1.5, c.y - 1, c.x + 0.5, c.y - 4.5);
        ctx.stroke();
        ctx.strokeStyle = '#4A7A2C';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(c.x + 0.5, c.y - 4.5);
        ctx.lineTo(c.x - 3.2, c.y - 3);
        ctx.moveTo(c.x + 0.5, c.y - 4.5);
        ctx.lineTo(c.x + 4, c.y - 3.2);
        ctx.moveTo(c.x + 0.5, c.y - 4.5);
        ctx.lineTo(c.x + 0.5, c.y - 7);
        ctx.stroke();
      }
    }
  }

  // Golden Sphere of Influence Circle (clipped inside map board)
  const homeCenter = tileToWorldPx(world.home.t.x, world.home.t.y);
  const rx = CASTLE_INFLUENCE_RADIUS * CELL_W;
  const ry = CASTLE_INFLUENCE_RADIUS * CELL_H;
  ctx.save();
  ctx.fillStyle = 'rgba(244, 200, 96, 0.08)';
  ctx.beginPath();
  ctx.ellipse(homeCenter.x, homeCenter.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244, 200, 96, 0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.stroke();
  ctx.restore();

  ctx.restore(); // End board clip
}

function drawWorldResourceGroundArt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  t: WorldTile,
  h: number
) {
  switch (t.res) {
    case 'wheat': {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.34)';
      ctx.fillRect(x - 5.5, y - 3, 11, 6.2);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.05;
      for (let wx = -4; wx <= 4; wx += 2.5) {
        ctx.beginPath();
        ctx.moveTo(x + wx, y + 2.8);
        ctx.lineTo(x + wx + 0.5, y - 2.8);
        ctx.stroke();
      }
      ctx.strokeStyle = '#78502A';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x - 5.5, y - 3, 11, 6.2);
      break;
    }
    case 'wood': {
      ctx.fillStyle = '#5B3D23';
      ctx.fillRect(x - 5, y + 0.5, 9, 2.3);
      ctx.fillStyle = '#7A5230';
      ctx.fillRect(x - 4, y - 1.8, 7.5, 2.1);
      ctx.fillStyle = '#C79F69';
      ctx.fillRect(x + 3.2, y + 0.7, 1.3, 1.8);
      break;
    }
    case 'clay': {
      ctx.fillStyle = '#8C4B28';
      ctx.beginPath();
      ctx.ellipse(x, y + 1.5, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B86A3D';
      ctx.beginPath();
      ctx.ellipse(x - 1, y + 0.9, 3, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'stone': {
      ctx.fillStyle = '#A8A095';
      ctx.fillRect(x - 5, y - 1, 5, 3.6);
      ctx.fillStyle = '#D6D0C4';
      ctx.fillRect(x - 0.5, y - 2.6, 5, 3.6);
      break;
    }
    case 'salt': {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(x - 5, y - 2, 4.5, 3.2);
      ctx.fillRect(x + 0.4, y - 1, 4.5, 3.2);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(x - 5, y - 2, 4.5, 3.2);
      break;
    }
    case 'iron':
    case 'gold': {
      ctx.fillStyle = '#3B342D';
      ctx.beginPath();
      ctx.arc(x, y + 2, 4.6, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = t.res === 'gold' ? '#FBBF24' : '#F87171';
      ctx.fillRect(x - 4, y + 1.2, 2.2, 1.8);
      ctx.fillRect(x + 2, y + 0.4, 2, 1.8);
      break;
    }
    case 'horse': {
      for (const ox of [-3.2, 2.4]) {
        ctx.fillStyle = h % 2 === 0 ? '#5B3D23' : '#3F2815';
        ctx.fillRect(x + ox - 2, y - 1, 4, 2.2);
        ctx.fillRect(x + ox + 1.2, y - 2.5, 1.3, 1.8);
      }
      break;
    }
    case 'fish': {
      ctx.fillStyle = '#5B3D23';
      ctx.beginPath();
      ctx.moveTo(x - 4.5, y + 1);
      ctx.lineTo(x + 4.5, y + 1);
      ctx.lineTo(x + 2.5, y + 3);
      ctx.lineTo(x - 2.5, y + 3);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}

function drawMiniMapOak(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.fillStyle = '#5B3D23';
  ctx.fillRect(x - 0.9, y - 1.5, 1.8, 3.2);
  ctx.fillStyle = '#3F7430';
  ctx.beginPath();
  ctx.arc(x - radius * 0.25, y - radius * 0.65, radius * 0.72, 0, Math.PI * 2);
  ctx.arc(x + radius * 0.25, y - radius * 0.55, radius * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5B9440';
  ctx.beginPath();
  ctx.arc(x, y - radius * 0.95, radius * 0.72, 0, Math.PI * 2);
  ctx.fill();
}

function drawMiniMapPine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  dark: string,
  light: string
) {
  ctx.fillStyle = '#5B3D23';
  ctx.fillRect(x - 0.8, y - 1.2, 1.6, 2.5);

  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(x - size * 0.55, y + 0.5);
  ctx.lineTo(x, y - size);
  ctx.lineTo(x + size * 0.55, y + 0.5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(x - size * 0.42, y - size * 0.38);
  ctx.lineTo(x, y - size * 1.12);
  ctx.lineTo(x + size * 0.42, y - size * 0.38);
  ctx.closePath();
  ctx.fill();
}

function bakeLocalIsometricTerrain(ctx: CanvasRenderingContext2D, world: GeneratedWorld) {
  const bg = ctx.createRadialGradient(MAP_W * 0.5, MAP_H * 0.5, 40, MAP_W * 0.5, MAP_H * 0.5, 580);
  bg.addColorStop(0, '#2B231A');
  bg.addColorStop(0.65, '#1B1510');
  bg.addColorStop(1, '#110E0B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  const hx = world.home.t.x;
  const hy = world.home.t.y;
  const R = CASTLE_INFLUENCE_RADIUS;
  const halfW = 24;
  const halfH = 12;
  const riverFlow = computeRiverFlowMap(world);

  const localTiles: Array<{ ux: number; uy: number; t: WorldTile }> = [];
  for (let uy = -R; uy <= R; uy++) {
    for (let ux = -R; ux <= R; ux++) {
      if (ux * ux + uy * uy > R * R + 2) continue;
      const t = world.at(hx + ux, hy + uy);
      if (t) localTiles.push({ ux, uy, t });
    }
  }
  localTiles.sort((a, b) => a.uy - b.uy || a.ux - b.ux);

  const tileElev = (t: WorldTile) =>
    t.b === 'mount' ? 11 : t.b === 'hill' ? 6 : t.b === 'sea' ? -5 : t.river ? -1.5 : t.b === 'forest' ? 1.5 : 0;

  const drawRhombusTile = (
    cx: number,
    cy: number,
    elev: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
    strokeCol?: string
  ) => {
    const ty = cy - elev;
    const skirt = Math.max(8, 8 + elev);

    ctx.beginPath();
    ctx.moveTo(cx, ty - halfH);
    ctx.lineTo(cx + halfW, ty);
    ctx.lineTo(cx, ty + halfH);
    ctx.lineTo(cx - halfW, ty);
    ctx.closePath();
    ctx.fillStyle = topCol;
    ctx.fill();
    if (strokeCol) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx - halfW, ty);
    ctx.lineTo(cx, ty + halfH);
    ctx.lineTo(cx, ty + halfH + skirt);
    ctx.lineTo(cx - halfW, ty + skirt);
    ctx.closePath();
    ctx.fillStyle = leftCol;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + halfW, ty);
    ctx.lineTo(cx, ty + halfH);
    ctx.lineTo(cx, ty + halfH + skirt);
    ctx.lineTo(cx + halfW, ty + skirt);
    ctx.closePath();
    ctx.fillStyle = rightCol;
    ctx.fill();
  };

  // Layer 1 & 2: Base terrain diamonds + 3-tier coastal water/shoreline
  for (const { ux, uy, t } of localTiles) {
    const p = localWorldOffsetToIso(ux, uy);
    const h = tileHash(t.x, t.y);

    if (t.b === 'sea') {
      drawRhombusTile(
        p.x,
        p.y,
        -5,
        t.shore ? '#4D97AC' : '#2C6B8B',
        '#1D4B63',
        '#14384B',
        'rgba(147, 210, 232, 0.24)'
      );
      continue;
    }

    const elev = tileElev(t);
    let top = '#8AA550';
    let left = '#687E3B';
    let right = '#53652E';

    if (t.b === 'forest') {
      top = h % 2 === 0 ? '#4F7A37' : '#477030';
      left = '#355422';
      right = '#29421A';
    } else if (t.b === 'hill') {
      top = '#A3915F';
      left = '#7E6D45';
      right = '#685937';
    } else if (t.b === 'mount') {
      top = '#857B6D';
      left = '#5D554B';
      right = '#474139';
    } else if (t.b === 'desert') {
      top = '#D3B676';
      left = '#AA8D52';
      right = '#8E733F';
    } else if (t.dr <= 2) {
      top = h % 2 === 0 ? '#91AD55' : '#8AA550';
    }

    if (t.shore && t.b !== 'mount') {
      top = '#D3C08C';
    }

    drawRhombusTile(p.x, p.y, elev, top, left, right, 'rgba(18, 15, 11, 0.22)');
  }

  // Layer 3: Tapered organic connected river flow across local iso tiles
  for (const pass of ['bank', 'water', 'glint'] as const) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const { ux, uy, t } of localTiles) {
      if (!t.river || !t.down) continue;
      const p1 = localWorldOffsetToIso(ux, uy);
      const p2 = localWorldOffsetToIso(t.down.x - hx, t.down.y - hy);
      const rank = riverFlow.get(`${t.x},${t.y}`) ?? 1;
      const w = 22 * (0.20 + Math.min(1, (rank - 1) / 10) * 0.25);
      ctx.strokeStyle =
        pass === 'bank'
          ? 'rgba(138, 108, 66, 0.72)'
          : pass === 'water'
          ? '#2F6784'
          : 'rgba(165, 229, 250, 0.62)';
      ctx.lineWidth = pass === 'bank' ? w + 3.2 : pass === 'water' ? w : Math.max(1.4, w * 0.34);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y + 1.5);
      ctx.lineTo(p2.x, p2.y + 1.5);
      ctx.stroke();
    }
  }

  // Layer 5 & 6: Low ground details first, then strictly Y-sorted tall props & resource ground visuals
  for (const { ux, uy, t } of localTiles) {
    const p = localWorldOffsetToIso(ux, uy);
    const h = tileHash(t.x, t.y);
    const topY = p.y - tileElev(t);
    const inClearing = isNearAnyCastle(world, t.x, t.y, 2);

    if (t.b === 'desert') {
      ctx.strokeStyle = 'rgba(155, 118, 56, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x - 9, topY + 1);
      ctx.quadraticCurveTo(p.x, topY - 2, p.x + 9, topY + 1);
      ctx.stroke();
    } else if (t.b === 'plain' && !t.river && !t.res) {
      const grassCount = h % 4;
      ctx.strokeStyle = '#5D7E30';
      ctx.lineWidth = 1.1;
      for (let g = 0; g < grassCount; g++) {
        const gx = p.x - 6 + ((h >> (g * 2)) % 12);
        const gy = topY - 2 + ((h >> (g * 3 + 1)) % 5);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + (g % 2 === 0 ? -1.2 : 1.2), gy - 3.5);
        ctx.stroke();
      }
      if (h % 5 === 0) {
        ctx.fillStyle = h % 10 === 0 ? '#FDE047' : '#F8FAFC';
        ctx.fillRect(p.x + 4, topY - 2, 2, 2);
      }
    }

    if (t.land && !t.river && !t.res && t.b !== 'desert' && t.b !== 'mount' && (t.dr === 1 || t.shore)) {
      if (!isAdjacentToDesert(world, t.x, t.y) && h % 3 === 0) {
        ctx.strokeStyle = '#3E5E24';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x - 6, topY + 4);
        ctx.lineTo(p.x - 7, topY - 3);
        ctx.moveTo(p.x - 3, topY + 5);
        ctx.lineTo(p.x - 2, topY - 2);
        ctx.stroke();
      }
    }

    if (t.res) {
      if (t.res === 'wheat') {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 1.4;
        for (let i = -8; i <= 8; i += 4) {
          ctx.beginPath();
          ctx.moveTo(p.x + i, topY + 3);
          ctx.lineTo(p.x + i + 1, topY - 5);
          ctx.stroke();
        }
        ctx.strokeStyle = '#78502A';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(p.x - 10, topY - 3, 20, 7);
      } else if (t.res === 'salt') {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(p.x - 8, topY - 3, 7, 5);
        ctx.fillRect(p.x + 1, topY - 2, 7, 5);
      } else if (t.res === 'clay') {
        ctx.fillStyle = '#8C4B28';
        ctx.beginPath();
        ctx.ellipse(p.x, topY + 1, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (t.res === 'wood') {
        ctx.fillStyle = '#5B3D23';
        ctx.fillRect(p.x - 7, topY, 13, 3.2);
        ctx.fillStyle = '#7A5230';
        ctx.fillRect(p.x - 5, topY - 3.2, 10, 3);
      } else if (t.res === 'stone') {
        ctx.fillStyle = '#A8A095';
        ctx.fillRect(p.x - 7, topY - 3, 7, 5);
        ctx.fillStyle = '#D6D0C4';
        ctx.fillRect(p.x + 1, topY - 5, 6, 5);
      } else if (t.res === 'iron' || t.res === 'gold') {
        ctx.fillStyle = '#3B342D';
        ctx.beginPath();
        ctx.arc(p.x, topY + 2, 6.5, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = t.res === 'gold' ? '#FBBF24' : '#F87171';
        ctx.fillRect(p.x - 6, topY + 1, 3, 2.4);
        ctx.fillRect(p.x + 3, topY - 1, 2.8, 2.2);
      }
      continue;
    }

    if (inClearing) continue;

    if (t.b === 'hill') {
      ctx.fillStyle = '#B8A677';
      ctx.beginPath();
      ctx.ellipse(p.x, topY - 1, 9, 4.5, 0, Math.PI, 0);
      ctx.fill();
    } else if (t.b === 'forest' && !t.river && t.land) {
      const nearElev = hasNeighborBiome(world, t.x, t.y, ['hill', 'mount']);
      const edge = isForestEdge(world, t.x, t.y);
      const count = edge ? 1 : 3;
      const slots: ReadonlyArray<readonly [number, number]> = edge ? [[0, 1]] : [[-5, 2], [5, 3], [0, -1]];
      for (let ti = 0; ti < count; ti++) {
        const th = tileHash(t.x * 11 + ti, t.y * 17 + ti);
        const scale = 0.75 + ((th % 56) / 100);
        const isPine = nearElev ? th % 10 < 7 : th % 10 >= 7;
        const tx = p.x + slots[ti][0];
        const ty = topY + slots[ti][1];
        if (isPine) {
          drawLocalPine(ctx, tx, ty, 13.5 * scale);
        } else {
          drawLocalOak(ctx, tx, ty, 6.5 * scale);
        }
      }
    } else if (t.b === 'plain' && !t.river && h % 33 === 0) {
      drawLocalOak(ctx, p.x, topY + 1, 6.0);
    } else if (t.b === 'mount' && t.land && !t.river) {
      const mh = 22 + (h % 5);
      ctx.fillStyle = '#A39A8B';
      ctx.beginPath();
      ctx.moveTo(p.x - 16, topY + 1);
      ctx.lineTo(p.x, topY - mh);
      ctx.lineTo(p.x + 1, topY + 3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#746D63';
      ctx.beginPath();
      ctx.moveTo(p.x, topY - mh);
      ctx.lineTo(p.x + 16, topY + 1);
      ctx.lineTo(p.x + 1, topY + 3);
      ctx.closePath();
      ctx.fill();

      const snowFrac = 0.3;
      ctx.fillStyle = '#FBF8F0';
      ctx.beginPath();
      ctx.moveTo(p.x - 16 * snowFrac, topY - mh * (1 - snowFrac));
      ctx.lineTo(p.x, topY - mh);
      ctx.lineTo(p.x + 16 * snowFrac, topY - mh * (1 - snowFrac));
      ctx.lineTo(p.x + 1, topY - mh * (1 - snowFrac * 1.15));
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawLocalOak(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.fillStyle = 'rgba(15, 13, 10, 0.26)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 2, radius * 0.9, radius * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5B3D23';
  ctx.fillRect(x - 1.3, y - 5, 2.6, 6);
  ctx.fillStyle = '#3F7430';
  ctx.beginPath();
  ctx.arc(x - radius * 0.35, y - 6.5, radius * 0.72, 0, Math.PI * 2);
  ctx.arc(x + radius * 0.35, y - 6, radius * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5B9440';
  ctx.beginPath();
  ctx.arc(x, y - 9.5, radius * 0.78, 0, Math.PI * 2);
  ctx.fill();
}

function drawLocalPine(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  ctx.fillStyle = 'rgba(15, 13, 10, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 2, 5.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#5B3D23';
  ctx.fillRect(x - 1.2, y - 4, 2.4, 5);

  ctx.fillStyle = '#2F6130';
  ctx.beginPath();
  ctx.moveTo(x - 6.5, y - 3);
  ctx.lineTo(x, y - h);
  ctx.lineTo(x + 6.5, y - 3);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4D8A3C';
  ctx.beginPath();
  ctx.moveTo(x - 4.8, y - h * 0.45);
  ctx.lineTo(x, y - h - 2);
  ctx.lineTo(x + 4.8, y - h * 0.45);
  ctx.closePath();
  ctx.fill();
}

export const WorldMapCanvas: React.FC<WorldMapCanvasProps> = ({
  stateRef,
  mapViewMode,
  selectedResourceFilter,
  onSelectKingdom,
  onSelectResourceFilter,
  onHoverTileInfo,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverKingdomRef = useRef<string | null>(null);
  const hoverTileCoordRef = useRef<{ col: number; row: number } | null>(null);
  const modeRef = useRef<WorldMapViewMode>(mapViewMode);
  const filterRef = useRef<WorldResourceId | null>(selectedResourceFilter);
  const onHoverTileInfoRef = useRef(onHoverTileInfo);
  modeRef.current = mapViewMode;
  filterRef.current = selectedResourceFilter;
  onHoverTileInfoRef.current = onHoverTileInfo;

  // Smooth Zoom & Pan Camera State
  const zoomRef = useRef<number>(1.0);
  const targetZoomRef = useRef<number>(1.0);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetPanRef = useRef<{ x: number; y: number } | null>(null);
  const zoomAnchorRef = useRef<{ sx: number; sy: number } | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const zoomOutBtnRef = useRef<HTMLButtonElement | null>(null);
  const zoomInBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastZoomPctRef = useRef<number>(100);
  const metricsRef = useRef<{ width: number; height: number; left: number; top: number }>({
    width: 0,
    height: 0,
    left: 0,
    top: 0,
  });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
  });

  const syncZoomDom = (z: number) => {
    const pct = Math.round(z * 100);
    if (pct !== lastZoomPctRef.current) {
      lastZoomPctRef.current = pct;
      if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${pct}%`;
      if (zoomOutBtnRef.current) zoomOutBtnRef.current.disabled = z <= MIN_MAP_ZOOM + 0.01;
      if (zoomInBtnRef.current) zoomInBtnRef.current.disabled = z >= MAX_MAP_ZOOM - 0.01;
    }
  };

  const resetCamera = () => {
    zoomAnchorRef.current = null;
    targetZoomRef.current = 1.0;
    targetPanRef.current = { x: 0, y: 0 };
  };

  const focusPlayerCastle = () => {
    const m = metricsRef.current;
    if (m.width === 0 || m.height === 0) return;
    const world = newWorld(stateRef.current.seed || 104729);
    const homePx =
      modeRef.current === 'world'
        ? tileToWorldPx(world.home.t.x, world.home.t.y)
        : localWorldOffsetToIso(0, 0);
    const { baseScale } = computeFitTransform(m.width, m.height, 1);
    const nextZ = 1.65;
    const relX = (homePx.x - MAP_W * 0.5) * baseScale * nextZ;
    const relY = (homePx.y - MAP_H * 0.5) * baseScale * nextZ;
    zoomAnchorRef.current = null;
    targetZoomRef.current = nextZ;
    targetPanRef.current = { x: -relX, y: -relY };
  };

  const stepButtonZoom = (dir: 1 | -1) => {
    zoomAnchorRef.current = null;
    targetPanRef.current = null;
    const next = Math.max(
      MIN_MAP_ZOOM,
      Math.min(MAX_MAP_ZOOM, Number((targetZoomRef.current + dir * 0.28).toFixed(2)))
    );
    targetZoomRef.current = Math.abs(next - 1) < 0.08 ? 1 : next;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const updateMetrics = () => {
      const rect = canvas.getBoundingClientRect();
      metricsRef.current = {
        width: rect.width,
        height: rect.height,
        left: rect.left,
        top: rect.top,
      };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (rect.width > 0 && rect.height > 0) {
        const tw = Math.round(rect.width * dpr);
        const th = Math.round(rect.height * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
      }
    };

    updateMetrics();
    const resizeObs = new ResizeObserver(updateMetrics);
    resizeObs.observe(canvas);
    window.addEventListener('resize', updateMetrics);

    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= 240;
      const clampedDy = Math.max(-120, Math.min(120, dy));
      if (Math.abs(clampedDy) < 0.01) return;

      const factor = Math.exp(-clampedDy * 0.0024);
      targetZoomRef.current = Math.max(
        MIN_MAP_ZOOM,
        Math.min(MAX_MAP_ZOOM, targetZoomRef.current * factor)
      );
      targetPanRef.current = null;

      const m = metricsRef.current;
      if (m.width > 0 && m.height > 0) {
        zoomAnchorRef.current = {
          sx: e.clientX - m.left - m.width * 0.5,
          sy: e.clientY - m.top - m.height * 0.5,
        };
      }
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });

    let rafId = 0;
    let lastMs = performance.now();

    const render = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      // Smooth zoom lerp
      const zDiff = targetZoomRef.current - zoomRef.current;
      if (Math.abs(zDiff) > 0.0005) {
        const prevZ = zoomRef.current;
        const alpha = 1 - Math.exp(-15 * dtSec);
        const nextZ = Math.abs(zDiff) < 0.0015 ? targetZoomRef.current : prevZ + zDiff * alpha;
        const ratio = nextZ / prevZ;
        const anchor = zoomAnchorRef.current;
        if (anchor) {
          panRef.current.x = anchor.sx - (anchor.sx - panRef.current.x) * ratio;
          panRef.current.y = anchor.sy - (anchor.sy - panRef.current.y) * ratio;
        } else {
          panRef.current.x *= ratio;
          panRef.current.y *= ratio;
        }
        zoomRef.current = nextZ;
      } else {
        zoomRef.current = targetZoomRef.current;
      }

      if (targetPanRef.current) {
        const tp = targetPanRef.current;
        const alpha = 1 - Math.exp(-13 * dtSec);
        panRef.current.x += (tp.x - panRef.current.x) * alpha;
        panRef.current.y += (tp.y - panRef.current.y) * alpha;
        if (Math.hypot(tp.x - panRef.current.x, tp.y - panRef.current.y) < 0.5) {
          panRef.current = { ...tp };
          targetPanRef.current = null;
        }
      }

      // Clamp pan smoothly so map doesn't drift off-screen
      const m = metricsRef.current;
      const { baseScale } = computeFitTransform(m.width || 800, m.height || 600, 1);
      const maxPanX = Math.max(80, MAP_W * baseScale * zoomRef.current * 0.48);
      const maxPanY = Math.max(60, MAP_H * baseScale * zoomRef.current * 0.48);
      panRef.current.x = Math.max(-maxPanX, Math.min(maxPanX, panRef.current.x));
      panRef.current.y = Math.max(-maxPanY, Math.min(maxPanY, panRef.current.y));
      syncZoomDom(zoomRef.current);

      const state = stateRef.current;
      const world = newWorld(state.seed || 104729);
      const mode = modeRef.current;
      const activeFilter = filterRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width;
      const h = canvas.height;
      if (w === 0 || h === 0 || m.width === 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      ctx.save();
      ctx.fillStyle = '#120F0C';
      ctx.fillRect(0, 0, w, h);

      const { baseScale: fitScale } = computeFitTransform(w, h, dpr);
      const totalScale = fitScale * zoomRef.current;
      const cx = w * 0.5 + panRef.current.x * dpr;
      const cy = h * 0.5 + panRef.current.y * dpr;

      ctx.translate(cx - MAP_W * 0.5 * totalScale, cy - MAP_H * 0.5 * totalScale);
      ctx.scale(totalScale, totalScale);

      const baked = getBakedTerrainCanvas(world, mode);
      ctx.drawImage(baked, 0, 0, MAP_W, MAP_H);

      if (mode === 'world') {
        drawWorldDynamicLayer(
          ctx,
          state,
          world,
          activeFilter,
          hoverKingdomRef.current,
          hoverTileCoordRef.current,
          now
        );
      } else {
        drawLocalDynamicLayer(ctx, world, activeFilter, hoverTileCoordRef.current, now);
      }

      drawMapFrameAndCompass(ctx, world.seed);

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('resize', updateMetrics);
      canvas.removeEventListener('wheel', onNativeWheel);
    };
  }, [stateRef]);

  const toMapCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { baseScale } = computeFitTransform(rect.width, rect.height, 1);
    const totalScale = baseScale * zoomRef.current;
    const cx = rect.width * 0.5 + panRef.current.x;
    const cy = rect.height * 0.5 + panRef.current.y;
    const ox = cx - MAP_W * 0.5 * totalScale;
    const oy = cy - MAP_H * 0.5 * totalScale;
    return {
      x: (clientX - rect.left - ox) / totalScale,
      y: (clientY - rect.top - oy) / totalScale,
    };
  };

  const findKingdomAt = (mx: number, my: number): Kingdom | null => {
    if (modeRef.current !== 'world') return null;
    const world = newWorld(stateRef.current.seed || 104729);
    for (const k of stateRef.current.kingdoms) {
      const kx =
        k.worldCol !== undefined ? tileToWorldPx(k.worldCol, k.worldRow ?? 0).x : k.mapX;
      const ky =
        k.worldRow !== undefined ? tileToWorldPx(k.worldCol ?? 0, k.worldRow).y : k.mapY;
      if (Math.hypot(mx - kx, my - ky) <= 38) {
        return k;
      }
    }
    void world;
    return null;
  };

  const findTileAt = (mx: number, my: number, world: GeneratedWorld): WorldTile | null => {
    if (modeRef.current === 'world') {
      const col = Math.floor((mx - PAD_X) / CELL_W);
      const row = Math.floor((my - PAD_Y) / CELL_H);
      return world.at(col, row);
    }
    const ux = Math.round((mx - MAP_W * 0.5) / 25);
    const uy = Math.round((my - MAP_H * 0.52) / 12.5);
    if (ux * ux + uy * uy > CASTLE_INFLUENCE_RADIUS * CASTLE_INFLUENCE_RADIUS + 2) {
      return null;
    }
    return world.at(world.home.t.x + ux, world.home.t.y + uy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    targetPanRef.current = null;
    zoomAnchorRef.current = null;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: panRef.current.x,
      originPanY: panRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 5) {
        dragRef.current.moved = true;
      }
      if (dragRef.current.moved) {
        panRef.current = {
          x: dragRef.current.originPanX + dx,
          y: dragRef.current.originPanY + dy,
        };
        if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
        return;
      }
    }

    const pt = toMapCoords(e.clientX, e.clientY);
    if (!pt) return;
    const k = findKingdomAt(pt.x, pt.y);
    hoverKingdomRef.current = k ? k.id : null;

    const world = newWorld(stateRef.current.seed || 104729);
    const tile = findTileAt(pt.x, pt.y, world);
    hoverTileCoordRef.current = tile ? { col: tile.x, row: tile.y } : null;

    if (onHoverTileInfoRef.current) {
      if (tile) {
        const biomeNames: Record<WorldTile['b'], string> = {
          sea: tile.shore ? 'شاطئ بحري' : 'بحر أو بحيرة',
          plain: tile.river ? 'نهر في السهل' : 'سهل خصب',
          forest: 'غابة كثيفة',
          hill: 'تلال صخرية',
          mount: 'جبال مرتفعة',
          desert: 'صحراء جافة',
        };
        onHoverTileInfoRef.current({
          col: tile.x,
          row: tile.y,
          biomeName: tile.river ? 'مجرى نهر' : biomeNames[tile.b],
          resSpec: tile.res ? WORLD_RESOURCE_BY_ID[tile.res] : undefined,
        });
      } else {
        onHoverTileInfoRef.current(null);
      }
    }

    if (canvasRef.current) {
      canvasRef.current.style.cursor = k || tile?.res ? 'pointer' : 'grab';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (canvasRef.current) canvasRef.current.style.cursor = 'grab';
    if (wasMoved) return;

    const pt = toMapCoords(e.clientX, e.clientY);
    if (!pt) return;
    const k = findKingdomAt(pt.x, pt.y);
    if (k) {
      onSelectKingdom(k.id);
      return;
    }
    if (onSelectResourceFilter) {
      const world = newWorld(stateRef.current.seed || 104729);
      const tile = findTileAt(pt.x, pt.y, world);
      if (tile?.res) {
        onSelectResourceFilter(filterRef.current === tile.res ? null : tile.res);
      }
    }
  };

  const handleLeave = () => {
    hoverKingdomRef.current = null;
    hoverTileCoordRef.current = null;
    onHoverTileInfoRef.current?.(null);
  };

  return (
    <div className="relative w-full h-full">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handleLeave}
        className="w-full h-full block select-none touch-none cursor-grab"
      />

      {/* Smooth Zoom, Pan Reset & Focus Player Citadel Controls (strictly bottom-left inside map playfield) */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-1 p-1.5 rounded-xl bg-[#181411]/92 border border-[#D4A359]/30 shadow-lg">
        <button
          type="button"
          onClick={focusPlayerCastle}
          title="تقريب على قلعتك"
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-[11px] font-semibold text-[#FFF8EB] cursor-pointer whitespace-nowrap"
        >
          <LocateFixed className="w-3.5 h-3.5 text-[#E0A526]" />
          <span className="hidden sm:inline">قلعتك</span>
        </button>

        <button
          type="button"
          onClick={resetCamera}
          title="عرض الخريطة كاملة"
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-[11px] font-semibold text-[#D8CEBE] cursor-pointer whitespace-nowrap"
        >
          <Compass className="w-3.5 h-3.5 text-[#D4A359]" />
          <span className="hidden sm:inline">الكل</span>
        </button>

        <button
          ref={zoomOutBtnRef}
          type="button"
          onClick={() => stepButtonZoom(-1)}
          aria-label="تصغير الخريطة"
          className="p-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <span
          ref={zoomLabelRef}
          dir="ltr"
          className="font-num text-[11px] text-[#D8CEBE] px-1 whitespace-nowrap"
        >
          100%
        </span>

        <button
          ref={zoomInBtnRef}
          type="button"
          onClick={() => stepButtonZoom(1)}
          aria-label="تكبير الخريطة"
          className="p-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

function getKingdomWorldCanvasPos(k: Kingdom): { x: number; y: number } {
  if (k.worldCol !== undefined && k.worldRow !== undefined) {
    return tileToWorldPx(k.worldCol, k.worldRow);
  }
  return { x: k.mapX, y: k.mapY };
}

function collectWorldSheepTiles(world: GeneratedWorld): WorldTile[] {
  const candidates = world.tiles.filter(
    (t) =>
      t.b === 'plain' &&
      !t.river &&
      !t.res &&
      !isNearAnyCastle(world, t.x, t.y, 2) &&
      world.castles.some((c) => {
        const d = Math.hypot(t.x - c.t.x, t.y - c.t.y);
        return d >= 3 && d <= 8;
      })
  );
  const picked: WorldTile[] = [];
  for (let i = 0; i < candidates.length && picked.length < 7; i += Math.max(1, Math.floor(candidates.length / 7))) {
    picked.push(candidates[i]);
  }
  return picked;
}

function drawLivingSkyAndShadows(
  ctx: CanvasRenderingContext2D,
  now: number,
  clipLeft: number,
  clipTop: number,
  clipW: number,
  clipH: number
) {
  // 3-5 soft drifting cloud shadows strictly below 20% opacity (0.14)
  ctx.save();
  ctx.fillStyle = 'rgba(12, 10, 8, 0.14)';
  for (let i = 0; i < 4; i++) {
    const cx = clipLeft + (((now * (0.011 + i * 0.002) + i * 230) % (clipW + 220)) - 110);
    const cy = clipTop + 70 + ((i * 137) % Math.max(120, clipH - 140));
    ctx.beginPath();
    ctx.ellipse(cx, cy, 78 + (i % 2) * 26, 28 + (i % 3) * 8, 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flock of 5 birds gliding faster than clouds edge-to-edge, avoiding bottom-left UI corner
  const flockProgress = ((now * 0.028) % (clipW + 160)) - 80;
  const flockBaseX = clipLeft + flockProgress;
  const flockBaseY = clipTop + 95 + Math.sin(now * 0.0007) * 28;
  ctx.strokeStyle = 'rgba(26, 20, 15, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    const bx = flockBaseX - b * 14 - (b % 2) * 5;
    const by = flockBaseY + (b - 2) * 9 + Math.sin(now * 0.006 + b) * 1.8;
    const flap = Math.sin(now * 0.012 + b * 0.9) * 3.2;
    ctx.beginPath();
    ctx.moveTo(bx - 5.5, by + flap);
    ctx.quadraticCurveTo(bx - 2, by - 2.5, bx, by);
    ctx.quadraticCurveTo(bx + 2, by - 2.5, bx + 5.5, by + flap);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWorldDynamicLayer(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  world: GeneratedWorld,
  activeFilter: WorldResourceId | null,
  hoverKingdomId: string | null,
  hoverTile: { col: number; row: number } | null,
  now: number
) {
  const homePx = tileToWorldPx(world.home.t.x, world.home.t.y);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD_X, PAD_Y, INNER_W, INNER_H);
  ctx.clip();

  // 1. Subtle animated sea wave sparkles + flowing river currents (~1 tile/sec) + jumping fish
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < world.tiles.length; i += 17) {
    const t = world.tiles[i];
    if (t.b !== 'sea') continue;
    const p = tileToWorldPx(t.x, t.y);
    const shift = Math.sin(now * 0.0022 + t.x + t.y) * 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x - 4 + shift, p.y);
    ctx.quadraticCurveTo(p.x + shift, p.y - 2, p.x + 4 + shift, p.y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(224, 247, 255, 0.72)';
  for (const t of world.tiles) {
    if (!t.river || !t.down || (t.x + t.y) % 2 !== 0) continue;
    const phase = ((now * 0.001 + t.x * 0.21 + t.y * 0.17) % 1 + 1) % 1;
    const p1 = tileToWorldPx(t.x, t.y);
    const p2 = tileToWorldPx(t.down.x, t.down.y);
    ctx.beginPath();
    ctx.arc(p1.x + (p2.x - p1.x) * phase, p1.y + (p2.y - p1.y) * phase, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Jumping fish on coastal fish tiles
  for (const t of world.tiles) {
    if (t.res !== 'fish' || (t.x + t.y) % 3 !== 0) continue;
    const p = tileToWorldPx(t.x, t.y);
    const jumpPhase = ((now * 0.0011 + t.x * 0.37) % 2.4);
    if (jumpPhase < 0.75) {
      const arc = Math.sin((jumpPhase / 0.75) * Math.PI) * 5.2;
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.ellipse(p.x + (jumpPhase - 0.37) * 5, p.y - arc - 1, 2.3, 1.1, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Curved strategic roads + bridges ONLY where a road crosses a river
  for (const k of state.kingdoms) {
    const kPos = getKingdomWorldCanvasPos(k);
    const midX = (homePx.x + kPos.x) * 0.5;
    const midY = (homePx.y + kPos.y) * 0.5 - 24;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(homePx.x, homePx.y);
    ctx.quadraticCurveTo(midX, midY, kPos.x, kPos.y);

    ctx.strokeStyle = 'rgba(20, 16, 12, 0.48)';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    if (k.occupied) {
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
      ctx.lineWidth = 2.6;
    } else if (k.treaties.alliance) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
      ctx.lineWidth = 2.5;
    } else if (k.treaties.trade) {
      ctx.strokeStyle = 'rgba(212, 163, 89, 0.75)';
      ctx.lineWidth = 2.3;
    } else if (k.stance === 'hostile' || k.stance === 'war') {
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.65)';
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2.1;
    } else {
      ctx.strokeStyle = 'rgba(235, 218, 184, 0.42)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.7;
    }
    ctx.stroke();
    ctx.restore();

    // Draw bridges ONLY where this road crosses a river tile
    let lastBridgeKey = '';
    for (let u = 0.04; u <= 0.96; u += 0.02) {
      const omt = 1 - u;
      const rx = omt * omt * homePx.x + 2 * omt * u * midX + u * u * kPos.x;
      const ry = omt * omt * homePx.y + 2 * omt * u * midY + u * u * kPos.y;
      const col = Math.floor((rx - PAD_X) / CELL_W);
      const row = Math.floor((ry - PAD_Y) / CELL_H);
      const rt = world.at(col, row);
      if (!rt || !rt.river) continue;
      const bk = `${col},${row}`;
      if (bk === lastBridgeKey) continue;
      lastBridgeKey = bk;

      const tx = 2 * omt * (midX - homePx.x) + 2 * u * (kPos.x - midX);
      const ty = 2 * omt * (midY - homePx.y) + 2 * u * (kPos.y - midY);
      const ang = Math.atan2(ty, tx);
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(ang);
      ctx.fillStyle = '#5B3D23';
      ctx.fillRect(-5.5, -3.2, 11, 6.4);
      ctx.strokeStyle = '#D4A359';
      ctx.lineWidth = 0.85;
      ctx.strokeRect(-5.5, -3.2, 11, 6.4);
      ctx.restore();
    }
  }

  // Living grazing sheep on open plains near castles (never water, mount, or castle clearing)
  const sheepTiles = collectWorldSheepTiles(world);
  for (let i = 0; i < sheepTiles.length; i++) {
    const st = sheepTiles[i];
    const sp = tileToWorldPx(st.x, st.y);
    const wanderX = Math.sin(now * 0.0008 + i * 2.1) * 2.2;
    const wanderY = Math.cos(now * 0.0006 + i * 1.7) * 1.4;
    ctx.fillStyle = '#F5F2EB';
    ctx.beginPath();
    ctx.ellipse(sp.x + wanderX, sp.y + wanderY, 2.3, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3E2723';
    ctx.fillRect(sp.x + wanderX + 1.5, sp.y + wanderY - 0.8, 1.3, 1.3);
  }

  // 3. Clickable Resource Medallions (highlighted when selected in Legend)
  for (const t of world.tiles) {
    if (!t.res) continue;
    const spec = WORLD_RESOURCE_BY_ID[t.res];
    const isMatch = !activeFilter || activeFilter === t.res;
    const p = tileToWorldPx(t.x, t.y);
    const pulse = activeFilter === t.res ? 1.24 + Math.sin(now * 0.008 + t.x) * 0.12 : 1;

    ctx.save();
    ctx.globalAlpha = isMatch ? 1 : 0.24;
    if (activeFilter === t.res) {
      ctx.fillStyle = `${spec.color}48`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#14110E';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7.2 * (activeFilter === t.res ? 1.15 : 1), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.7 * (activeFilter === t.res ? 1.15 : 1), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#12100E';
    ctx.font = '700 8.5px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.letter, p.x, p.y + 0.5);
    ctx.restore();
  }

  // 4. Hovered tile subtle outline
  if (hoverTile) {
    const px = PAD_X + hoverTile.col * CELL_W;
    const py = PAD_Y + hoverTile.row * CELL_H;
    ctx.strokeStyle = 'rgba(255, 248, 235, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px, py, CELL_W, CELL_H);
  }

  // 5. Active expeditions moving along quadratic roads
  for (const exp of state.expeditions) {
    const k = state.kingdoms.find((item) => item.id === exp.kingdomId);
    if (!k) continue;
    const kPos = getKingdomWorldCanvasPos(k);
    const t = exp.direction === 'outbound' ? exp.progress : 1 - exp.progress;
    const midX = (homePx.x + kPos.x) * 0.5;
    const midY = (homePx.y + kPos.y) * 0.5 - 24;
    const px = (1 - t) * (1 - t) * homePx.x + 2 * (1 - t) * t * midX + t * t * kPos.x;
    const py = (1 - t) * (1 - t) * homePx.y + 2 * (1 - t) * t * midY + t * t * kPos.y;
    drawExpeditionMarker(ctx, exp, px, py, now);
  }

  // 6. Active siege ring if engaging
  if (state.activeCampaign && state.activeCampaign.phase === 'engaging') {
    const targetK = state.kingdoms.find((item) => item.id === state.activeCampaign?.kingdomId);
    if (targetK) {
      const kPos = getKingdomWorldCanvasPos(targetK);
      drawActiveSiegeRing(ctx, kPos.x, kPos.y, now);
    }
  }

  // Layer 8: Gliding birds & cloud shadows clipped strictly inside map board
  drawLivingSkyAndShadows(ctx, now, PAD_X, PAD_Y, INNER_W, INNER_H);

  ctx.restore(); // End board clip so kingdom badges near edges stay crisp & readable

  // 7. Player Citadel Node
  drawPlayerCitadelNode(ctx, homePx.x, homePx.y, now);

  // 8. 4 Rival Kingdom Fortress Nodes
  for (const k of state.kingdoms) {
    const kPos = getKingdomWorldCanvasPos(k);
    const isSelected = state.selectedKingdomId === k.id;
    const isHovered = hoverKingdomId === k.id;
    drawKingdomNode(ctx, k, kPos.x, kPos.y, isSelected, isHovered, now);
  }
}

function drawLocalDynamicLayer(
  ctx: CanvasRenderingContext2D,
  world: GeneratedWorld,
  activeFilter: WorldResourceId | null,
  hoverTile: { col: number; row: number } | null,
  now: number
) {
  const hx = world.home.t.x;
  const hy = world.home.t.y;
  const R = CASTLE_INFLUENCE_RADIUS;

  const localTiles: Array<{ ux: number; uy: number; t: WorldTile }> = [];
  for (let uy = -R; uy <= R; uy++) {
    for (let ux = -R; ux <= R; ux++) {
      if (ux * ux + uy * uy > R * R + 2) continue;
      const t = world.at(hx + ux, hy + uy);
      if (t) localTiles.push({ ux, uy, t });
    }
  }
  localTiles.sort((a, b) => a.uy - b.uy || a.ux - b.ux);

  if (hoverTile) {
    const ux = hoverTile.col - hx;
    const uy = hoverTile.row - hy;
    const ht = world.at(hoverTile.col, hoverTile.row);
    if (ht) {
      const p = localWorldOffsetToIso(ux, uy);
      const elev =
        ht.b === 'mount' ? 11 : ht.b === 'hill' ? 6 : ht.b === 'sea' ? -5 : ht.river ? -1.5 : ht.b === 'forest' ? 1.5 : 0;
      const ty = p.y - elev;
      ctx.save();
      ctx.strokeStyle = '#FFF8EB';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p.x, ty - 12);
      ctx.lineTo(p.x + 24, ty);
      ctx.lineTo(p.x, ty + 12);
      ctx.lineTo(p.x - 24, ty);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const { ux, uy, t } of localTiles) {
    const p = localWorldOffsetToIso(ux, uy);
    const elev =
      t.b === 'mount' ? 11 : t.b === 'hill' ? 6 : t.b === 'sea' ? -5 : t.river ? -1.5 : t.b === 'forest' ? 1.5 : 0;
    const inClearing = isNearAnyCastle(world, t.x, t.y, 2);

    // Animated directional river glint
    if (t.river && t.down && (t.x + t.y) % 2 === 0) {
      const phase = ((now * 0.001 + t.x * 0.21) % 1 + 1) % 1;
      const p2 = localWorldOffsetToIso(t.down.x - hx, t.down.y - hy);
      ctx.fillStyle = 'rgba(224, 247, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(p.x + (p2.x - p.x) * phase, p.y + 1.5 + (p2.y - p.y) * phase, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated sheep on open plain outside clearing
    if (!inClearing && t.b === 'plain' && !t.river && !t.res && tileHash(t.x, t.y) % 9 === 0) {
      const wx = Math.sin(now * 0.001 + ux) * 3;
      ctx.fillStyle = '#F5F2EB';
      ctx.beginPath();
      ctx.ellipse(p.x + wx, p.y - elev - 2, 3.2, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3E2723';
      ctx.fillRect(p.x + wx + 2, p.y - elev - 3, 1.5, 1.5);
    }

    if (t.res === 'fish') {
      const jp = ((now * 0.0012 + ux * 0.4) % 2.2);
      if (jp < 0.75) {
        const arc = Math.sin((jp / 0.75) * Math.PI) * 7;
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.ellipse(p.x + (jp - 0.37) * 7, p.y - elev - arc - 2, 3, 1.4, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (t.res === 'horse') {
      const hop = Math.abs(Math.sin(now * 0.004 + ux)) * 1.5;
      for (const hxOff of [-6, 3]) {
        ctx.fillStyle = hxOff < 0 ? '#5C3A21' : '#3F2815';
        ctx.fillRect(p.x + hxOff - 2, p.y - elev - 5 - hop, 6.5, 3.6);
        ctx.fillRect(p.x + hxOff + 3, p.y - elev - 7.5 - hop, 2.2, 3);
        ctx.fillRect(p.x + hxOff - 1.5, p.y - elev - 1.5 - hop, 1.2, 2.5);
        ctx.fillRect(p.x + hxOff + 2.5, p.y - elev - 1.5 - hop, 1.2, 2.5);
      }
    }

    if (ux === 0 && uy === 0) {
      drawPlayerCitadelNode(ctx, p.x, p.y - 6, now);
    }

    if (t.res) {
      const spec = WORLD_RESOURCE_BY_ID[t.res];
      const isMatch = !activeFilter || activeFilter === t.res;
      const bob = Math.sin(now * 0.003 + ux + uy) * 1.5;
      const my = p.y - elev - (t.b === 'mount' ? 18 : 8) + bob;

      ctx.save();
      ctx.globalAlpha = isMatch ? 1 : 0.25;
      if (activeFilter === t.res) {
        ctx.fillStyle = `${spec.color}48`;
        ctx.beginPath();
        ctx.arc(p.x, my, 12.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#14110E';
      ctx.beginPath();
      ctx.arc(p.x, my, 8.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.color;
      ctx.beginPath();
      ctx.arc(p.x, my, 6.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#12100E';
      ctx.font = '700 9.5px "IBM Plex Sans Arabic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.letter, p.x, my + 0.5);
      ctx.restore();
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD_X, PAD_Y, INNER_W, INNER_H);
  ctx.clip();
  drawLivingSkyAndShadows(ctx, now, PAD_X, PAD_Y, INNER_W, INNER_H);
  ctx.restore();
}

function drawPlayerCitadelNode(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  now: number
) {
  const pulse = 1 + Math.sin(now * 0.004) * 0.05;
  ctx.save();
  ctx.fillStyle = 'rgba(212, 163, 89, 0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy, 26 * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#251E17';
  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#CFC6B4';
  ctx.fillRect(cx - 9, cy - 3, 18, 10);
  ctx.fillStyle = '#EAE2D2';
  ctx.fillRect(cx - 5, cy - 9, 10, 16);
  ctx.fillStyle = '#5E3B1D';
  ctx.fillRect(cx - 2.3, cy + 2, 4.6, 5.5);

  ctx.strokeStyle = '#FFF8EB';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx, cy - 19);
  ctx.stroke();
  ctx.fillStyle = '#1F5AA6';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 19);
  ctx.lineTo(cx + 9, cy - 16);
  ctx.lineTo(cx, cy - 13);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(18, 15, 12, 0.92)';
  ctx.fillRect(cx - 32, cy + 19, 64, 16);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - 32, cy + 19, 64, 16);

  ctx.font = '700 10.5px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF3DC';
  ctx.fillText('قلعتك', cx, cy + 30.5);
  ctx.restore();
}

function drawKingdomNode(
  ctx: CanvasRenderingContext2D,
  k: Kingdom,
  x: number,
  y: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  ctx.save();
  const ringColor = k.occupied
    ? '#3B82F6'
    : k.treaties.alliance
    ? '#10B981'
    : k.stance === 'hostile' || k.stance === 'war'
    ? '#EF4444'
    : k.treaties.peace
    ? '#38BDF8'
    : '#D4A359';

  if (isSelected || isHovered || k.occupied) {
    ctx.fillStyle = k.occupied ? 'rgba(59, 130, 246, 0.24)' : 'rgba(212, 163, 89, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, 25, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#1C1713';
  ctx.strokeStyle = isSelected ? '#FBBF24' : ringColor;
  ctx.lineWidth = isSelected ? 2.6 : 1.9;
  ctx.beginPath();
  ctx.arc(x, y, 16.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  drawKingdomFortressEmblem(ctx, x, y, k, now);

  ctx.fillStyle = 'rgba(18, 15, 12, 0.92)';
  ctx.fillRect(x - 49, y + 19, 98, 26);
  ctx.strokeStyle = isSelected ? '#FBBF24' : k.occupied ? '#3B82F6' : 'rgba(212, 163, 89, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 49, y + 19, 98, 26);

  ctx.font = '700 10.5px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F5EFE6';
  ctx.fillText(k.name, x, y + 30.5);

  const stanceLabel = k.occupied
    ? `محتلة · خراج`
    : k.treaties.alliance
    ? 'حليف'
    : k.treaties.peace
    ? 'سلام'
    : k.stance === 'war'
    ? 'حرب'
    : k.stance === 'hostile'
    ? 'عدائي'
    : 'محايد';

  ctx.font = '600 9px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = k.occupied ? '#93C5FD' : ringColor;
  ctx.fillText(
    k.occupied ? `${stanceLabel} (${k.garrisonAssigned ?? 0})` : `${stanceLabel} · قوة ${k.militaryPower}`,
    x,
    y + 41.5
  );
  ctx.restore();
}

function drawKingdomFortressEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: Kingdom,
  now: number
) {
  ctx.fillStyle = '#9C907E';
  ctx.fillRect(x - 8, y - 2, 16, 8);
  ctx.fillStyle = '#CFC6B4';
  ctx.fillRect(x - 9, y - 5.5, 4.5, 11.5);
  ctx.fillRect(x + 4.5, y - 5.5, 4.5, 11.5);

  if (k.id === 'ash_citadel') {
    ctx.fillStyle = '#574E49';
    ctx.fillRect(x - 9, y - 6.5, 18, 12.5);
    ctx.fillStyle = k.occupied ? '#3B82F6' : '#F97316';
    const flicker = 2.2 + Math.sin(now * 0.015) * 0.65;
    ctx.beginPath();
    ctx.arc(x - 6.5, y - 8, flicker, 0, Math.PI * 2);
    ctx.arc(x + 6.5, y - 8, flicker, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#FFF8EB';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x, y - 3);
  ctx.lineTo(x, y - 13);
  ctx.stroke();
  ctx.fillStyle = k.occupied ? '#1F5AA6' : k.color;
  ctx.fillRect(x, y - 13, 7.5, 4.5);
  ctx.fillStyle = '#3B2818';
  ctx.fillRect(x - 2.3, y + 1.5, 4.6, 4.5);
}

function drawExpeditionMarker(
  ctx: CanvasRenderingContext2D,
  exp: GameState['expeditions'][number],
  px: number,
  py: number,
  now: number
) {
  ctx.save();
  const isCampaign = exp.kind === 'player_campaign';
  const isRaid = exp.kind === 'enemy_raid';
  const color = isCampaign
    ? '#3B82F6'
    : isRaid
    ? '#EF4444'
    : exp.kind === 'trade_caravan'
    ? '#FBBF24'
    : '#38BDF8';

  if (isCampaign || isRaid) {
    const pulse = 11 + Math.sin(now * 0.008) * 2.5;
    ctx.fillStyle = isCampaign ? 'rgba(59, 130, 246, 0.25)' : 'rgba(239, 68, 68, 0.25)';
    ctx.beginPath();
    ctx.arc(px, py, pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px, py, isCampaign ? 8 : isRaid ? 7 : 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#12100E';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  const secsLeft = Math.max(0, Math.ceil((1 - exp.progress) * exp.durationSec));
  ctx.font = '600 10px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF8EB';
  ctx.fillText(`${exp.label} (${secsLeft}ث)`, px, py - 11);
  ctx.restore();
}

function drawActiveSiegeRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  now: number
) {
  ctx.save();
  const r = 24 + Math.sin(now * 0.01) * 3;
  ctx.strokeStyle = '#F97316';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '700 10.5px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FDBA74';
  ctx.fillText('حصار نشط!', x, y - 28);
  ctx.restore();
}

function drawMapFrameAndCompass(ctx: CanvasRenderingContext2D, seed: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(8, 8, MAP_W - 16, MAP_H - 16);
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.2)';
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD_X, PAD_Y, INNER_W, INNER_H);

  ctx.font = '600 10.5px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(225, 212, 188, 0.78)';
  ctx.fillText(`عالم #${seed}`, PAD_X + 4, 22);

  // Ornate North Compass at top-right of cartographic frame
  const cx = MAP_W - 26;
  const cy = 26;
  ctx.fillStyle = 'rgba(18, 14, 10, 0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#D4A359';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9.5);
  ctx.lineTo(cx + 3, cy);
  ctx.lineTo(cx, cy + 9.5);
  ctx.lineTo(cx - 3, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFF3DC';
  ctx.font = '700 8px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillText('ش', cx, cy - 11);
  ctx.restore();
}
