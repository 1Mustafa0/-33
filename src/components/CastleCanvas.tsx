import React, { useEffect, useRef, useState, useMemo } from 'react';
import { LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CASTLE_ENGINEERING,
  COURTYARD_WALL_STAIRS,
  STAGE1_BLUEPRINTS,
  type BuildingBlueprint,
} from '../config/architecture';
import {
  buildClosedWallRing,
  buildIsoTerrainMap,
  CITADEL_RING,
  findBlueprintAtTile,
  getUnlockedBounds,
  gridToIsoLocal,
  isoLocalToGrid,
  ISO_GRID_SIZE,
  ISO_TILE_H,
  ISO_TILE_W,
  legacyToGrid,
  STAGE1_BUILDING_ANCHORS,
  STAGE1_BUILDING_LABELS,
  validateTilePlacement,
  VISUAL_PALETTE,
  ZOOM_LEVELS,
  type IsoTerrainCell,
  type WallRingTile,
} from '../engine/isoGrid';
import {
  FARM_PATH_TO_STORAGE,
  FORGE_TO_DEPOT_PATH,
  LUMBER_PATH_TO_STORAGE,
  MARKET_PATH_TO_PLAZA,
  QUARRY_PATH_BACK,
  QUARRY_PATH_OUT,
  samplePolyline,
  type GridPoint,
} from '../engine/logistics';
import type {
  CastleStructure,
  GameState,
  LogisticsCarrier,
  UnitEntity,
} from '../types/game';

interface CastleCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  onSelectStructure: (structureId: string | null) => void;
}

const WELL_PATH_NORTH: GridPoint[] = [
  { gx: 26.5, gy: 21.3 },
  { gx: 26.4, gy: 24.4 },
  { gx: 26.4, gy: 26.3 },
  { gx: 26.85, gy: 26.35 },
];

const WELL_PATH_SOUTH: GridPoint[] = [
  { gx: 26.45, gy: 28.1 },
  { gx: 26.45, gy: 26.7 },
  { gx: 26.85, gy: 26.65 },
];

function pingPongPath(pts: GridPoint[], tNorm: number): {
  gx: number;
  gy: number;
  dx: number;
  dy: number;
  returning: boolean;
} {
  const t = ((tNorm % 1) + 1) % 1;
  if (t < 0.5) {
    const p = samplePolyline(pts, t / 0.5);
    return { ...p, returning: false };
  }
  const rev = [...pts].reverse();
  const p = samplePolyline(rev, (t - 0.5) / 0.5);
  return { ...p, returning: true };
}

export const CastleCanvas: React.FC<CastleCanvasProps> = ({
  stateRef,
  onSelectStructure,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomIdx, setZoomIdx] = useState<number>(1);
  const zoomRef = useRef<number>(ZOOM_LEVELS[1]);

  const centerIso = useMemo(() => gridToIsoLocal(24, 24), []);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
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

  const hoverTileRef = useRef<{ gx: number; gy: number } | null>(null);
  const hoverStructIdRef = useRef<string | null>(null);
  const clickedBannerRef = useRef<{ gx: number; gy: number; text: string } | null>(null);
  const clickedBuildingRef = useRef<{ id: string; label: string; gx: number; gy: number } | null>(null);
  const workerOverrideTRef = useRef<number | null>(null);
  const simTimeRef = useRef<number>(0);

  const terrainCells = useMemo(() => buildIsoTerrainMap(1), []);
  const wallRing = useMemo(() => buildClosedWallRing(), []);
  const terrainLookup = useMemo(() => {
    const map = new Map<string, IsoTerrainCell>();
    for (const cell of terrainCells) {
      map.set(`${cell.gx},${cell.gy}`, cell);
    }
    return map;
  }, [terrainCells]);

  useEffect(() => {
    zoomRef.current = ZOOM_LEVELS[zoomIdx];
  }, [zoomIdx]);

  const handleRecenter = () => {
    panRef.current = { x: 0, y: 0 };
    setZoomIdx(1);
    zoomRef.current = ZOOM_LEVELS[1];
  };

  useEffect(() => {
    const win = window as unknown as {
      __CITADEL_CAMERA__?: {
        focusGrid: (gx: number, gy: number, nextZoomIdx?: number) => void;
        recenter: () => void;
        setWorkerCycleT: (t: number | null) => void;
      };
    };
    win.__CITADEL_CAMERA__ = {
      focusGrid: (gx: number, gy: number, nextZoomIdx = 2) => {
        const targetIso = gridToIsoLocal(gx, gy);
        const z = ZOOM_LEVELS[nextZoomIdx] ?? 1;
        setZoomIdx(nextZoomIdx);
        zoomRef.current = z;
        panRef.current = {
          x: (centerIso.x - targetIso.x) * z,
          y: (centerIso.y - targetIso.y) * z,
        };
      },
      recenter: handleRecenter,
      setWorkerCycleT: (t: number | null) => {
        workerOverrideTRef.current = t;
      },
    };
    return () => {
      delete win.__CITADEL_CAMERA__;
    };
  }, [centerIso]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastFrameMs = performance.now();

    const render = (now: number) => {
      const dtMs = Math.min(50, Math.max(0, now - lastFrameMs));
      lastFrameMs = now;
      const state = stateRef.current;
      if (state.phase === 'PLAYING') {
        simTimeRef.current += dtMs;
      }
      const animNow = simTimeRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const tw = Math.round(rect.width * dpr);
        const th = Math.round(rect.height * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
      }

      const w = canvas.width;
      const h = canvas.height;
      if (w === 0 || h === 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const zoom = zoomRef.current;
      const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 1.2 : 0;
      const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake * 1.2 : 0;

      ctx.save();
      ctx.fillStyle = '#241D15';
      ctx.fillRect(0, 0, w, h);

      ctx.translate(
        w * 0.5 + (panRef.current.x + shakeX) * dpr,
        h * 0.5 + (panRef.current.y + shakeY) * dpr
      );
      ctx.scale(zoom * dpr, zoom * dpr);
      ctx.translate(-centerIso.x, -centerIso.y);

      // 1. 48x48 2:1 Isometric Terrain + Cobblestone Courtyard & Supply Roads + Fog
      drawIsoGridAndFog(ctx, terrainCells, zoom);
      drawLogisticsRoads(ctx);
      drawUnlockedBoundary(ctx, 1);

      // 2. Decorative trees in West forest & river shimmer
      drawEnvironmentProps(ctx, animNow);

      // 3. Hover Tile & Engineering Blueprint Footprint Outlines
      const hTile = hoverTileRef.current;
      if (hTile) {
        const cell = terrainLookup.get(`${hTile.gx},${hTile.gy}`);
        const v = validateTilePlacement(cell);
        drawIsoDiamond(
          ctx,
          hTile.gx,
          hTile.gy,
          v.valid ? 'rgba(111, 143, 58, 0.35)' : 'rgba(178, 58, 46, 0.42)',
          v.valid ? '#A3E635' : '#FCA5A5'
        );
      }

      const activeBpId =
        clickedBuildingRef.current?.id ??
        state.selectedStructureId ??
        hoverStructIdRef.current;
      if (activeBpId && STAGE1_BLUEPRINTS[activeBpId]) {
        const isSel =
          state.selectedStructureId === activeBpId ||
          clickedBuildingRef.current?.id === activeBpId;
        drawBlueprintFootprintHighlight(
          ctx,
          STAGE1_BLUEPRINTS[activeBpId],
          isSel ? VISUAL_PALETTE.goldSelect : 'rgba(255, 248, 235, 0.85)'
        );
      }

      // Worker allocation counts for live visual population & logistics scaling
      const getWorkers = (id: string) =>
        state.structures.find((st) => st.id === id)?.workersAssigned ?? 0;
      const quarryWorkers = getWorkers('quarry_1');
      const farmWorkers = getWorkers('farm_1');
      const lumberWorkers = getWorkers('lumber_1');
      const marketWorkers = getWorkers('market_1');
      const forgeWorkers = getWorkers('forge_1');
      const hasActiveSiege = state.units.some((u) => u.faction === 'enemy' && u.hp > 0);

      // 4. Depth-sorted render queue
      interface DrawItem {
        depth: number;
        draw: () => void;
      }
      const drawQueue: DrawItem[] = [];

      // Closed 1x1 auto-connecting wall ring + 4 corners + 2 taller gate towers + depth-split 2-tile gate
      for (const wt of wallRing) {
        if (wt.kind === 'gate') {
          if (!wt.isGateAnchor) continue;
          const gateSel =
            state.selectedStructureId === wt.structureId ||
            clickedBuildingRef.current?.id === wt.structureId;
          const gateHov = hoverStructIdRef.current === wt.structureId;
          // Threshold & recessed/open oak leaves behind carts passing along gy=25.0
          drawQueue.push({
            depth: wt.gx + 24.4,
            draw: () =>
              drawGatehouseLowerPassage(ctx, wt, gateSel, gateHov, !hasActiveSiege),
          });
          // Overhead stone gatehouse arch lintel, portcullis & braziers (carts pass UNDER)
          drawQueue.push({
            depth: wt.gx + 26.2,
            draw: () =>
              drawGatehouseArchBridge(ctx, wt, gateSel, gateHov, !hasActiveSiege, animNow),
          });
          continue;
        }
        drawQueue.push({
          depth: wt.gx + wt.gy + 0.5,
          draw: () =>
            drawAutoWallTile(
              ctx,
              wt,
              state.selectedStructureId === wt.structureId,
              hoverStructIdRef.current === wt.structureId,
              !hasActiveSiege,
              animNow
            ),
        });
      }

      // Interior stone parapet stairs bridging courtyard floor to 38px wall-walk
      for (const stair of COURTYARD_WALL_STAIRS) {
        drawQueue.push({
          depth: stair.gx + stair.gy + 0.25,
          draw: () => drawWallAccessStairs(ctx, stair.gx, stair.gy, stair.axis),
        });
      }

      // Stage 1 Distinctive Buildings (including forge_1!)
      const visibleStage1Ids = new Set([
        'keep_main',
        'barracks_1',
        'forge_1',
        'quarry_1',
        'lumber_1',
        'farm_1',
        'market_1',
      ]);

      for (const s of state.structures) {
        if (!visibleStage1Ids.has(s.id)) continue;
        const anchor = STAGE1_BUILDING_ANCHORS[s.id];
        if (!anchor) continue;
        drawQueue.push({
          depth: anchor.gx + anchor.gy,
          draw: () =>
            drawDistinctiveBuilding(
              ctx,
              s.id,
              anchor.gx,
              anchor.gy,
              state.selectedStructureId === s.id || clickedBuildingRef.current?.id === s.id,
              hoverStructIdRef.current === s.id,
              animNow,
              s.workersAssigned
            ),
        });
      }

      // Courtyard Storage Depot & Central Village Well
      drawQueue.push({
        depth:
          STAGE1_BUILDING_ANCHORS.storage_yard.gx +
          STAGE1_BUILDING_ANCHORS.storage_yard.gy,
        draw: () =>
          drawStoneStorageDepot(
            ctx,
            STAGE1_BUILDING_ANCHORS.storage_yard.gx,
            STAGE1_BUILDING_ANCHORS.storage_yard.gy,
            state.resources,
            clickedBuildingRef.current?.id === 'storage_yard',
            hoverStructIdRef.current === 'storage_yard'
          ),
      });

      drawQueue.push({
        depth:
          STAGE1_BUILDING_ANCHORS.village_well.gx +
          STAGE1_BUILDING_ANCHORS.village_well.gy,
        draw: () =>
          drawCourtyardWell(
            ctx,
            STAGE1_BUILDING_ANCHORS.village_well.gx,
            STAGE1_BUILDING_ANCHORS.village_well.gy,
            clickedBuildingRef.current?.id === 'village_well',
            hoverStructIdRef.current === 'village_well',
            animNow
          ),
      });

      // Proportionally scaled Village Houses
      for (const hid of ['house_north', 'house_mid', 'house_south'] as const) {
        const anchor = STAGE1_BUILDING_ANCHORS[hid];
        drawQueue.push({
          depth: anchor.gx + anchor.gy,
          draw: () =>
            drawVillageHouse(
              ctx,
              anchor.gx,
              anchor.gy,
              clickedBuildingRef.current?.id === hid,
              hoverStructIdRef.current === hid,
              animNow
            ),
        });
      }

      // =========================================================================
      // 4B. REAL STATEFUL LOGISTICS CARRIERS (Stockpiles only rise on arrival!)
      // =========================================================================
      const overrideT = workerOverrideTRef.current;
      if (overrideT !== null) {
        const workerState = computeQuarryWorkerFrame(animNow, overrideT);
        drawQueue.push({
          depth: workerState.gx + workerState.gy + 0.25,
          draw: () => drawQuarryWorker(ctx, workerState, animNow),
        });
      }

      const carriers = state.logisticsCarriers ?? [];
      for (const carrier of carriers) {
        if (overrideT !== null && carrier.kind === 'stone_miner') continue;
        drawQueue.push({
          depth: carrier.gx + carrier.gy + 0.22,
          draw: () => drawLogisticsCarrier(ctx, carrier, animNow),
        });
      }

      // Stationary source workers actively extracting/crafting at each site
      if (quarryWorkers >= 2) {
        drawQueue.push({
          depth: 23.6 + 15.7 + 0.2,
          draw: () =>
            drawIsoPerson(ctx, {
              gx: 23.5,
              gy: 15.7,
              tunic: '#2563EB',
              hat: '#EDE6D8',
              tool: 'pickaxe',
              now: animNow + 420,
            }),
        });
      }

      const activeHarvesters = Math.min(3, Math.ceil(farmWorkers / 7));
      const farmSpots: Array<[number, number]> = [
        [33.7, 19.3],
        [32.9, 20.5],
        [34.1, 20.3],
      ];
      for (let i = 0; i < activeHarvesters; i++) {
        const [fx, fy] = farmSpots[i];
        drawQueue.push({
          depth: fx + fy + 0.25,
          draw: () =>
            drawIsoPerson(ctx, {
              gx: fx,
              gy: fy,
              tunic: i % 2 === 0 ? '#65A30D' : '#CA8A04',
              hat: '#EAB308',
              tool: 'scythe',
              now: animNow + i * 310,
            }),
        });
      }

      if (lumberWorkers > 0) {
        drawQueue.push({
          depth: 14.9 + 24.8 + 0.25,
          draw: () =>
            drawIsoPerson(ctx, {
              gx: 14.8,
              gy: 24.8,
              tunic: '#4D7C0F',
              hat: '#78350F',
              tool: 'axe',
              now: animNow,
            }),
        });
      }

      if (marketWorkers > 0) {
        drawQueue.push({
          depth: 23.6 + 33.1 + 0.25,
          draw: () =>
            drawIsoPerson(ctx, {
              gx: 23.6,
              gy: 33.1,
              tunic: '#B45309',
              hat: '#FEF3C7',
              now: animNow,
            }),
        });
      }

      drawQueue.push({
        depth: 20.8 + 27.6 + 0.25,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: 20.8,
            gy: 27.6,
            tunic: '#475569',
            hat: '#1E293B',
            tool: forgeWorkers > 0 ? 'hammer' : undefined,
            now: animNow,
          }),
      });

      // =========================================================================
      // 4C. VISIBLE DAILY-LIFE CITIZENS & WALL SENTRIES (Population alive in castle)
      // =========================================================================
      const wellNorth = pingPongPath(WELL_PATH_NORTH, animNow / 12000);
      drawQueue.push({
        depth: wellNorth.gx + wellNorth.gy + 0.2,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: wellNorth.gx,
            gy: wellNorth.gy,
            tunic: '#0F766E',
            hat: '#F5EFE6',
            walking: true,
            cargo: wellNorth.returning ? 'water_jar' : undefined,
            now: animNow + 60,
          }),
      });

      const wellSouth = pingPongPath(WELL_PATH_SOUTH, animNow / 9500 + 0.35);
      drawQueue.push({
        depth: wellSouth.gx + wellSouth.gy + 0.2,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: wellSouth.gx,
            gy: wellSouth.gy,
            tunic: '#B45309',
            hat: '#FDE68A',
            walking: true,
            cargo: wellSouth.returning ? 'water_jar' : 'basket',
            now: animNow + 190,
          }),
      });

      // Strolling Courtyard Villagers walking strictly along open 1-tile streets
      const dailyStrolls: Array<{
        pts: GridPoint[];
        periodMs: number;
        phase: number;
        tunic: string;
        hat: string;
        cargo?: 'basket' | 'water_jar';
      }> = [
        {
          pts: [
            { gx: 26.6, gy: 21.3 },
            { gx: 26.4, gy: 24.4 },
            { gx: 29.2, gy: 25.0 },
          ],
          periodMs: 14000,
          phase: 0.1,
          tunic: '#7C2D12',
          hat: '#E7E5E4',
          cargo: 'basket',
        },
        {
          pts: [
            { gx: 26.1, gy: 25.3 },
            { gx: 22.4, gy: 26.4 },
            { gx: 22.3, gy: 22.6 },
          ],
          periodMs: 13000,
          phase: 0.45,
          tunic: '#1D4ED8',
          hat: '#FDE68A',
        },
        {
          pts: [
            { gx: 26.5, gy: 27.6 },
            { gx: 26.35, gy: 26.5 },
            { gx: 22.4, gy: 26.4 },
            { gx: 21.4, gy: 26.6 },
          ],
          periodMs: 15500,
          phase: 0.72,
          tunic: '#6D28D9',
          hat: '#F3EAD8',
          cargo: 'basket',
        },
        {
          pts: [
            { gx: 26.4, gy: 21.5 },
            { gx: 26.4, gy: 24.8 },
            { gx: 26.4, gy: 26.3 },
          ],
          periodMs: 11500,
          phase: 0.25,
          tunic: '#3F6212',
          hat: '#FEF3C7',
        },
      ];
      for (let i = 0; i < dailyStrolls.length; i++) {
        const st = dailyStrolls[i];
        const pos = pingPongPath(st.pts, animNow / st.periodMs + st.phase);
        drawQueue.push({
          depth: pos.gx + pos.gy + 0.2,
          draw: () =>
            drawIsoPerson(ctx, {
              gx: pos.gx,
              gy: pos.gy,
              tunic: st.tunic,
              hat: st.hat,
              walking: true,
              cargo: st.cargo,
              now: animNow + i * 170,
            }),
        });
      }

      // Stationary socializing villagers by the Well (27,26), Keep Portal Steward, and Wall Sentries
      drawQueue.push({
        depth: 26.75 + 26.25 + 0.2,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: 26.75,
            gy: 26.25,
            tunic: '#9A3412',
            hat: '#FDE68A',
            idleNod: true,
            now: animNow,
          }),
      });
      drawQueue.push({
        depth: 27.45 + 25.85 + 0.2,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: 27.45,
            gy: 25.85,
            tunic: '#1E40AF',
            hat: '#F5EFE6',
            idleNod: true,
            now: animNow + 500,
          }),
      });
      // Royal Steward at Keep East Grand Steps
      drawQueue.push({
        depth: 26.35 + 24.5 + 0.2,
        draw: () =>
          drawIsoPerson(ctx, {
            gx: 26.35,
            gy: 24.5,
            tunic: '#991B1B',
            hat: '#FBBF24',
            idleNod: true,
            now: animNow + 250,
          }),
      });

      // Wall parapet sentries patrolling atop the 38px wall-walk behind the battlements
      if (!hasActiveSiege) {
        const wallElev = CASTLE_ENGINEERING.elevationsPx.curtainWallDeck - 2;
        const northSentry = pingPongPath(
          [
            { gx: 20.5, gy: 18.5 },
            { gx: 28.5, gy: 18.5 },
          ],
          animNow / 18000
        );
        drawQueue.push({
          depth: northSentry.gx + northSentry.gy + 0.65,
          draw: () =>
            drawWallParapetGuard(ctx, northSentry.gx, northSentry.gy, wallElev, animNow),
        });

        const eastSentry = pingPongPath(
          [
            { gx: 30.5, gy: 19.5 },
            { gx: 30.5, gy: 23.0 },
          ],
          animNow / 14000
        );
        drawQueue.push({
          depth: eastSentry.gx + eastSentry.gy + 0.65,
          draw: () =>
            drawWallParapetGuard(ctx, eastSentry.gx, eastSentry.gy, wallElev, animNow + 200),
        });
      }

      // Combat / Garrison Units (proportionally scaled to match buildings & workers)
      for (const u of state.units) {
        const g = legacyToGrid(u.x, u.y);
        drawQueue.push({
          depth: g.gx + g.gy,
          draw: () => drawSimpleIsoUnit(ctx, u, g.gx, g.gy, animNow),
        });
      }

      drawQueue.sort((a, b) => a.depth - b.depth);
      for (const item of drawQueue) {
        item.draw();
      }

      // Projectiles (feathered directional arrows & shadowed catapult boulders)
      for (const p of state.projectiles) {
        const g = legacyToGrid(p.x, p.y);
        const tg = legacyToGrid(p.targetX, p.targetY);
        const sg = legacyToGrid(p.startX, p.startY);
        const iso = gridToIsoLocal(g.gx, g.gy);
        const tIso = gridToIsoLocal(tg.gx, tg.gy);
        const sIso = gridToIsoLocal(sg.gx, sg.gy);
        const arc = Math.sin(p.progress * Math.PI) * p.arcHeight * 0.65;

        // Ground shadow
        ctx.fillStyle = 'rgba(18, 14, 10, 0.28)';
        ctx.beginPath();
        ctx.ellipse(iso.x, iso.y + 1, p.kind === 'boulder' ? 6 : 2.5, p.kind === 'boulder' ? 3 : 1.2, 0, 0, Math.PI * 2);
        ctx.fill();

        if (p.kind === 'boulder') {
          ctx.save();
          ctx.translate(iso.x, iso.y - arc);
          ctx.rotate(p.progress * 6);
          ctx.fillStyle = '#6B6254';
          ctx.beginPath();
          ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#9E9380';
          ctx.beginPath();
          ctx.arc(-1.6, -1.6, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#3B332A';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } else {
          const dx = tIso.x - sIso.x;
          const dy = (tIso.y - sIso.y) - Math.cos(p.progress * Math.PI) * p.arcHeight * 1.4;
          const ang = Math.atan2(dy, dx);
          ctx.save();
          ctx.translate(iso.x, iso.y - arc);
          ctx.rotate(ang);
          ctx.strokeStyle = '#E6C999';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(5, 0);
          ctx.stroke();
          ctx.fillStyle = '#CBD5E1';
          ctx.beginPath();
          ctx.moveTo(7, 0);
          ctx.lineTo(3.5, -1.8);
          ctx.lineTo(3.5, 1.8);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-6, -1.5);
          ctx.lineTo(-4, 0);
          ctx.lineTo(-6, 1.5);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Dust, fire embers, and siege impact particles
      for (const pt of state.particles) {
        const g = legacyToGrid(pt.x, pt.y);
        const iso = gridToIsoLocal(g.gx, g.gy);
        const alpha = Math.max(0, Math.min(1, pt.life / Math.max(0.05, pt.maxLife)));
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(iso.x, iso.y - 4, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();

      // 5A. Live Floating Delivery & Combat Texts (rendered crisp in screen space)
      for (const ft of state.floatingTexts) {
        const g =
          ft.gx !== undefined && ft.gy !== undefined
            ? { gx: ft.gx, gy: ft.gy }
            : legacyToGrid(ft.x, ft.y);
        const iso = gridToIsoLocal(g.gx, g.gy);
        const rise = Math.max(0, 1.35 - ft.life) * 20;
        const sx =
          (iso.x - centerIso.x) * zoom + rect.width * 0.5 + panRef.current.x;
        const sy =
          (iso.y - centerIso.y) * zoom +
          rect.height * 0.5 +
          panRef.current.y -
          28 * zoom -
          rise;
        const alpha = Math.max(0, Math.min(1, ft.life * 1.15));
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.globalAlpha = alpha;
        ctx.font = '700 13px "IBM Plex Sans Arabic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(16, 13, 10, 0.9)';
        ctx.strokeText(ft.text, sx, sy);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, sx, sy);
        ctx.restore();
      }

      // 5B. Click-only Building Name Label directly above clicked building
      if (clickedBuildingRef.current) {
        const cb = clickedBuildingRef.current;
        const iso = gridToIsoLocal(cb.gx, cb.gy);
        const screenX =
          (iso.x - centerIso.x) * zoom + rect.width * 0.5 + panRef.current.x;
        const screenY =
          (iso.y - centerIso.y) * zoom + rect.height * 0.5 + panRef.current.y - 46 * zoom;

        drawClampedArabicBanner(
          ctx,
          dpr,
          rect.width,
          rect.height,
          screenX,
          screenY,
          cb.label,
          '#D4A359'
        );
      }

      // 5C. Click-only Locked / Invalid Region Banner
      if (clickedBannerRef.current) {
        const cb = clickedBannerRef.current;
        const iso = gridToIsoLocal(cb.gx + 0.5, cb.gy + 0.5);
        const screenX =
          (iso.x - centerIso.x) * zoom + rect.width * 0.5 + panRef.current.x;
        const screenY =
          (iso.y - centerIso.y) * zoom + rect.height * 0.5 + panRef.current.y - 26;

        drawClampedArabicBanner(
          ctx,
          dpr,
          rect.width,
          rect.height,
          screenX,
          screenY,
          cb.text,
          '#E0A526'
        );
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [stateRef, terrainCells, terrainLookup, wallRing, centerIso]);

  const screenToIsoLocal = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const zoom = zoomRef.current;
    const sx = clientX - rect.left - rect.width * 0.5 - panRef.current.x;
    const sy = clientY - rect.top - rect.height * 0.5 - panRef.current.y;
    return {
      ix: sx / zoom + centerIso.x,
      iy: sy / zoom + centerIso.y,
    };
  };

  const findIsoInteractiveAt = (
    ix: number,
    iy: number
  ): { id: string; label: string; gx: number; gy: number; structure: CastleStructure | null } | null => {
    const structs = stateRef.current.structures;

    // 1. Exact engineering blueprint tile hit-test (3x3 Keep, 2x2 Houses, etc.)
    const g = isoLocalToGrid(ix, iy);
    const tileBp = findBlueprintAtTile(Math.floor(g.gx), Math.floor(g.gy));
    if (tileBp) {
      const s = structs.find((item) => item.id === tileBp.id) ?? null;
      return {
        id: tileBp.id,
        label: s?.name ?? tileBp.labelAr,
        gx: tileBp.anchorGx,
        gy: tileBp.anchorGy,
        structure: s,
      };
    }

    // 2. Elevated roof/spire silhouette hit-test for tall structures (Keep / Towers)
    let best: { id: string; label: string; gx: number; gy: number; structure: CastleStructure | null } | null = null;
    let bestDist = 48;

    for (const [id, anchor] of Object.entries(STAGE1_BUILDING_ANCHORS)) {
      const bp = STAGE1_BLUEPRINTS[id];
      const elevOffset = bp ? Math.min(44, bp.heightPx * 0.35) : 16;
      const pos = gridToIsoLocal(anchor.gx, anchor.gy);
      const d = Math.hypot(ix - pos.x, iy - (pos.y - elevOffset));
      if (d < bestDist) {
        bestDist = d;
        const s = structs.find((item) => item.id === id) ?? null;
        best = {
          id,
          label: s?.name ?? STAGE1_BUILDING_LABELS[id] ?? id,
          gx: anchor.gx,
          gy: anchor.gy,
          structure: s,
        };
      }
    }

    if (!best) {
      for (const wt of wallRing) {
        const pos = gridToIsoLocal(wt.gx + 0.5, wt.gy + 0.5);
        const d = Math.hypot(ix - pos.x, iy - (pos.y - 18));
        if (d < 28) {
          const s = structs.find((item) => item.id === wt.structureId) ?? null;
          return {
            id: wt.structureId,
            label: s?.name ?? STAGE1_BUILDING_LABELS[wt.structureId] ?? 'السور الحجري',
            gx: wt.gx + 0.5,
            gy: wt.gy + 0.5,
            structure: s,
          };
        }
      }
    }

    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
      }
      panRef.current = {
        x: Math.max(-1100, Math.min(1100, dragRef.current.originPanX + dx)),
        y: Math.max(-750, Math.min(750, dragRef.current.originPanY + dy)),
      };
    }

    const iso = screenToIsoLocal(e.clientX, e.clientY);
    if (!iso) return;
    const grid = isoLocalToGrid(iso.ix, iso.iy);
    const gx = Math.floor(grid.gx);
    const gy = Math.floor(grid.gy);
    if (gx >= 0 && gx < ISO_GRID_SIZE && gy >= 0 && gy < ISO_GRID_SIZE) {
      hoverTileRef.current = { gx, gy };
    } else {
      hoverTileRef.current = null;
    }

    const hit = findIsoInteractiveAt(iso.ix, iso.iy);
    hoverStructIdRef.current = hit ? hit.id : null;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = dragRef.current.active
        ? 'grabbing'
        : hit
        ? 'pointer'
        : 'grab';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!wasMoved) {
      const iso = screenToIsoLocal(e.clientX, e.clientY);
      if (!iso) return;
      const grid = isoLocalToGrid(iso.ix, iso.iy);
      const gx = Math.floor(grid.gx);
      const gy = Math.floor(grid.gy);
      const cell = terrainLookup.get(`${gx},${gy}`);

      if (cell && !cell.unlocked) {
        clickedBuildingRef.current = null;
        clickedBannerRef.current = {
          gx,
          gy,
          text: 'منطقة مقفولة بالضباب · تُفتح مع ترقية القلعة',
        };
        onSelectStructure(null);
        return;
      }

      const hit = findIsoInteractiveAt(iso.ix, iso.iy);
      if (hit) {
        clickedBannerRef.current = null;
        clickedBuildingRef.current = {
          id: hit.id,
          label: hit.label,
          gx: hit.gx,
          gy: hit.gy,
        };
        onSelectStructure(hit.structure ? hit.structure.id : null);
        return;
      }

      if (cell) {
        const v = validateTilePlacement(cell);
        if (!v.valid) {
          clickedBuildingRef.current = null;
          clickedBannerRef.current = { gx, gy, text: v.reason };
          onSelectStructure(null);
          return;
        }
      }

      clickedBannerRef.current = null;
      clickedBuildingRef.current = null;
      onSelectStructure(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoomIdx((idx) => Math.min(ZOOM_LEVELS.length - 1, idx + 1));
    } else if (e.deltaY > 0) {
      setZoomIdx((idx) => Math.max(0, idx - 1));
    }
  };

  return (
    <div className="relative w-full h-full">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          hoverTileRef.current = null;
        }}
        onWheel={handleWheel}
        className="w-full h-full block select-none touch-none"
      />

      {/* Camera Zoom (3 discrete levels) & Return to Castle Controls */}
      <div className="pointer-events-auto fixed bottom-3 right-3 z-20 flex items-center gap-1.5 p-1.5 rounded-xl bg-[#181411]/92 border border-[#D4A359]/30 shadow-lg max-w-[calc(100vw-24px)]">
        <button
          type="button"
          onClick={handleRecenter}
          title="الرجوع إلى القلعة"
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-xs font-semibold text-[#FFF8EB] cursor-pointer whitespace-nowrap"
        >
          <LocateFixed className="w-3.5 h-3.5 text-[#E0A526]" />
          <span>الرجوع إلى القلعة</span>
        </button>

        <button
          type="button"
          onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
          disabled={zoomIdx === 0}
          aria-label="تصغير"
          className="p-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <span dir="ltr" className="font-num text-[11px] text-[#D8CEBE] px-1.5 whitespace-nowrap">
          {Math.round(ZOOM_LEVELS[zoomIdx] * 100)}%
        </span>

        <button
          type="button"
          onClick={() => setZoomIdx((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))}
          disabled={zoomIdx === ZOOM_LEVELS.length - 1}
          aria-label="تكبير"
          className="p-1.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  fill: string,
  stroke?: string
) {
  const top = gridToIsoLocal(gx, gy);
  const right = { x: top.x + ISO_TILE_W * 0.5, y: top.y + ISO_TILE_H * 0.5 };
  const bottom = { x: top.x, y: top.y + ISO_TILE_H };
  const left = { x: top.x - ISO_TILE_W * 0.5, y: top.y + ISO_TILE_H * 0.5 };

  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawIsoGridAndFog(
  ctx: CanvasRenderingContext2D,
  cells: IsoTerrainCell[],
  zoom: number
) {
  const showGridLines = zoom >= 0.85;
  for (const cell of cells) {
    const hash = ((cell.gx * 73856093) ^ (cell.gy * 19349663)) >>> 0;
    let color: string = VISUAL_PALETTE.sand;
    if (cell.kind === 'courtyard') color = hash % 3 === 0 ? '#CEBF9E' : '#C5B69A';
    else if (cell.kind === 'rock') color = hash % 2 === 0 ? '#968C7C' : '#8E8475';
    else if (cell.kind === 'forest') color = hash % 2 === 0 ? '#4D682B' : VISUAL_PALETTE.grassDark;
    else if (cell.kind === 'fertile') color = hash % 2 === 0 ? '#789A42' : VISUAL_PALETTE.grass;
    else if (cell.kind === 'water') color = VISUAL_PALETTE.water;
    else if (cell.kind === 'road') color = '#B08547';
    else if (cell.kind === 'bridge') color = '#7C5A34';

    drawIsoDiamond(
      ctx,
      cell.gx,
      cell.gy,
      color,
      showGridLines ? 'rgba(35, 29, 21, 0.14)' : undefined
    );

    const p = gridToIsoLocal(cell.gx + 0.5, cell.gy + 0.5);

    if (cell.kind === 'courtyard' && showGridLines) {
      ctx.strokeStyle = 'rgba(90, 76, 56, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(p.x - 10, p.y);
      ctx.lineTo(p.x + 10, p.y);
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y + 4);
      ctx.stroke();
    } else if (cell.kind === 'fertile' && hash % 3 === 0) {
      ctx.strokeStyle = '#4B6624';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(p.x - 3, p.y + 1);
      ctx.lineTo(p.x - 5, p.y - 3);
      ctx.moveTo(p.x + 1, p.y + 1);
      ctx.lineTo(p.x + 3, p.y - 4);
      ctx.stroke();
      if (hash % 6 === 0) {
        ctx.fillStyle = hash % 12 === 0 ? '#FDE047' : '#F8FAFC';
        ctx.fillRect(p.x + 4, p.y - 2, 2.2, 2.2);
      }
    } else if (cell.kind === 'sand' && hash % 7 === 0) {
      ctx.strokeStyle = 'rgba(148, 118, 74, 0.32)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y + 1);
      ctx.quadraticCurveTo(p.x, p.y - 1, p.x + 6, p.y + 1);
      ctx.stroke();
      // Desert scrub & cactus inside unlocked sand areas away from roads & walls
      if (
        cell.unlocked &&
        hash % 14 === 0 &&
        (cell.gx < 17 || cell.gy > 31 || (cell.gx > 30 && cell.gy > 27)) &&
        cell.gy !== 24 &&
        cell.gy !== 25
      ) {
        ctx.fillStyle = '#4D7C32';
        ctx.fillRect(p.x - 1.5, p.y - 8, 3, 8);
        ctx.fillRect(p.x - 4, p.y - 6, 2.5, 1.8);
        ctx.fillRect(p.x + 1.5, p.y - 5, 2.5, 1.8);
      }
    } else if (cell.kind === 'rock' && hash % 4 === 0) {
      ctx.strokeStyle = 'rgba(55, 48, 38, 0.38)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, p.y);
      ctx.lineTo(p.x + 2, p.y + 2);
      ctx.lineTo(p.x + 6, p.y - 1);
      ctx.stroke();
      if (hash % 8 === 0) {
        ctx.fillStyle = '#786F61';
        ctx.beginPath();
        ctx.ellipse(p.x - 3, p.y - 1, 4.2, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (cell.kind === 'water') {
      if (cell.gx === 37) {
        const sl1 = gridToIsoLocal(cell.gx, cell.gy);
        const sl2 = gridToIsoLocal(cell.gx, cell.gy + 1);
        ctx.strokeStyle = 'rgba(214, 238, 245, 0.38)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sl1.x, sl1.y);
        ctx.lineTo(sl2.x, sl2.y);
        ctx.stroke();
      } else if (hash % 3 === 0) {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y);
        ctx.lineTo(p.x + 5, p.y + 2);
        ctx.stroke();
      }
    } else if (cell.kind === 'road') {
      const top = gridToIsoLocal(cell.gx + 0.2, cell.gy + 0.38);
      const end = gridToIsoLocal(cell.gx + 0.85, cell.gy + 0.38);
      const top2 = gridToIsoLocal(cell.gx + 0.2, cell.gy + 0.66);
      const end2 = gridToIsoLocal(cell.gx + 0.85, cell.gy + 0.66);
      ctx.strokeStyle = 'rgba(92, 66, 32, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(end.x, end.y);
      ctx.moveTo(top2.x, top2.y);
      ctx.lineTo(end2.x, end2.y);
      ctx.stroke();
    } else if (cell.kind === 'bridge') {
      for (const offset of [0.22, 0.48, 0.74]) {
        const p1 = gridToIsoLocal(cell.gx + offset, cell.gy + 0.14);
        const p2 = gridToIsoLocal(cell.gx + offset, cell.gy + 0.86);
        ctx.strokeStyle = '#52381E';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      const r1a = gridToIsoLocal(cell.gx, cell.gy + 0.08);
      const r1b = gridToIsoLocal(cell.gx + 1, cell.gy + 0.08);
      ctx.strokeStyle = '#422C16';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(r1a.x, r1a.y - 3);
      ctx.lineTo(r1b.x, r1b.y - 3);
      ctx.stroke();
    }

    if (!cell.unlocked) {
      drawIsoDiamond(ctx, cell.gx, cell.gy, 'rgba(18, 16, 14, 0.50)');
    }
  }
}

/**
 * Draws the exact w×h tile blueprint outline for selected/hovered structures.
 */
function drawBlueprintFootprintHighlight(
  ctx: CanvasRenderingContext2D,
  bp: BuildingBlueprint,
  strokeColor: string
) {
  const n = gridToIsoLocal(bp.minGx, bp.minGy);
  const e = gridToIsoLocal(bp.minGx + bp.w, bp.minGy);
  const s = gridToIsoLocal(bp.minGx + bp.w, bp.minGy + bp.h);
  const w = gridToIsoLocal(bp.minGx, bp.minGy + bp.h);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(e.x, e.y);
  ctx.lineTo(s.x, s.y);
  ctx.lineTo(w.x, w.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(224, 165, 38, 0.14)';
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.1;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

function drawBlueprintPlinth(
  ctx: CanvasRenderingContext2D,
  bp: BuildingBlueprint,
  topColor: string,
  leftColor: string,
  rightColor: string,
  outlineColor?: string,
  heightPx: number = CASTLE_ENGINEERING.elevationsPx.foundationPlinth
) {
  drawIsoPrism(
    ctx,
    bp.anchorGx,
    bp.anchorGy,
    bp.w - 0.08,
    bp.h - 0.08,
    heightPx,
    topColor,
    leftColor,
    rightColor,
    outlineColor
  );
}

/**
 * Draws cobbled inner courtyard supply lanes & outer camp dirt paths connecting
 * every resource site cleanly along exact 1-tile corridors through the 2-tile Gatehouse.
 */
function drawLogisticsRoads(ctx: CanvasRenderingContext2D) {
  const drawLane = (pts: GridPoint[], color: string, width: number, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([4, 5]);
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const p = gridToIsoLocal(pt.gx, pt.gy);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  };

  // Grand Royal Stone-Cobbled Avenue (Gate 30 -> Keep Steps 26)
  drawLane(
    [
      { gx: 29.8, gy: 25.0 },
      { gx: 26.2, gy: 25.0 },
    ],
    'rgba(154, 134, 102, 0.62)',
    18
  );
  // Inner Courtyard Service Streets strictly along the orthogonal 1-tile alleys
  drawLane(
    [
      { gx: 26.4, gy: 26.5 },
      { gx: 26.4, gy: 20.5 },
    ],
    'rgba(148, 126, 94, 0.44)',
    10
  );
  drawLane(
    [
      { gx: 26.4, gy: 26.5 },
      { gx: 22.3, gy: 26.5 },
      { gx: 22.3, gy: 21.8 },
    ],
    'rgba(148, 126, 94, 0.45)',
    11
  );
  drawLane(
    [
      { gx: 26.4, gy: 26.5 },
      { gx: 23.5, gy: 26.6 },
      { gx: 21.2, gy: 27.1 },
    ],
    'rgba(148, 126, 94, 0.48)',
    11
  );

  // Outer dirt supply & cart tracks strictly along dedicated 1-tile lanes
  drawLane(QUARRY_PATH_OUT.slice(3), 'rgba(140, 104, 56, 0.58)', 12);
  drawLane(FARM_PATH_TO_STORAGE.slice(0, 3), 'rgba(140, 104, 56, 0.52)', 10);
  drawLane(LUMBER_PATH_TO_STORAGE.slice(0, 5), 'rgba(140, 104, 56, 0.52)', 11);
  drawLane(MARKET_PATH_TO_PLAZA.slice(0, 3), 'rgba(140, 104, 56, 0.48)', 10);
  // Subtle wheel-rut tracks along stone quarry cart lane
  drawLane(QUARRY_PATH_OUT.slice(4), 'rgba(78, 56, 30, 0.36)', 2, true);
  void FORGE_TO_DEPOT_PATH;
}

function drawUnlockedBoundary(ctx: CanvasRenderingContext2D, stage: 1 | 2 | 3 | 4) {
  const { min, max } = getUnlockedBounds(stage);
  const n = gridToIsoLocal(min, min);
  const e = gridToIsoLocal(max + 1, min);
  const s = gridToIsoLocal(max + 1, max + 1);
  const w = gridToIsoLocal(min, max + 1);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(e.x, e.y);
  ctx.lineTo(s.x, s.y);
  ctx.lineTo(w.x, w.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(12, 10, 8, 0.72)';
  ctx.lineWidth = 4.2;
  ctx.stroke();

  ctx.strokeStyle = VISUAL_PALETTE.goldSelect;
  ctx.setLineDash([9, 6]);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

function drawEnvironmentProps(ctx: CanvasRenderingContext2D, now: number) {
  // Subtle river shimmer lines & reeds along bank
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.2;
  for (let gy = 10; gy <= 38; gy += 3) {
    if (gy === 24 || gy === 25) continue;
    const p = gridToIsoLocal(38.2, gy + ((now * 0.0005) % 2));
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y);
    ctx.lineTo(p.x + 8, p.y + 3);
    ctx.stroke();

    const reed = gridToIsoLocal(37.1, gy + 0.5);
    ctx.strokeStyle = '#4B6329';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(reed.x, reed.y);
    ctx.lineTo(reed.x - 1, reed.y - 6);
    ctx.moveTo(reed.x + 3, reed.y + 1);
    ctx.lineTo(reed.x + 4, reed.y - 5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.2;
  }

  // Courtyard stone lantern posts along Royal Avenue (gx=26..29, gy=24..25)
  for (const [lx, ly] of [
    [28.5, 24.08],
    [28.5, 25.92],
    [26.2, 25.92],
  ]) {
    const lp = gridToIsoLocal(lx, ly);
    ctx.fillStyle = '#52493D';
    ctx.fillRect(lp.x - 1.3, lp.y - 11, 2.6, 11);
    const glow = 0.65 + Math.sin(now * 0.008 + lx) * 0.2;
    ctx.fillStyle = `rgba(251, 191, 36, ${glow})`;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y - 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // West Forest trees kept cleanly clear of lumber_1 (14..16, 23..25)
  const trees: Array<[number, number, 'oak' | 'pine']> = [
    [13.4, 20.5, 'oak'],
    [15.4, 21.1, 'pine'],
    [16.8, 20.2, 'oak'],
    [14.2, 22.1, 'pine'],
    [14.0, 27.3, 'oak'],
    [15.8, 28.0, 'pine'],
    [16.7, 19.3, 'pine'],
    [16.6, 27.1, 'oak'],
    [14.5, 29.3, 'oak'],
    [16.5, 29.2, 'pine'],
  ];
  for (const [tx, ty, kind] of trees) {
    const p = gridToIsoLocal(tx, ty);
    ctx.fillStyle = 'rgba(18, 16, 14, 0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 4, p.y + 3, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5D4026';
    ctx.fillRect(p.x - 2.3, p.y - 14, 4.6, 15);

    if (kind === 'pine') {
      for (let tier = 0; tier < 3; tier++) {
        const tyBase = p.y - 10 - tier * 7;
        const wSpan = 11 - tier * 2.5;
        ctx.fillStyle = tier === 0 ? '#365314' : tier === 1 ? '#4D7C0F' : '#65A30D';
        ctx.beginPath();
        ctx.moveTo(p.x - wSpan, tyBase);
        ctx.lineTo(p.x, tyBase - 12);
        ctx.lineTo(p.x + wSpan, tyBase);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#476428';
      ctx.beginPath();
      ctx.arc(p.x - 4, p.y - 17, 8.8, 0, Math.PI * 2);
      ctx.arc(p.x + 4, p.y - 16, 8.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = VISUAL_PALETTE.grass;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 23, 9.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#89AD4B';
      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 25, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawIsoPrism(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  spanX: number,
  spanY: number,
  heightPx: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  outlineColor?: string,
  withMasonry = false
) {
  const n = gridToIsoLocal(gx - spanX * 0.5, gy - spanY * 0.5);
  const e = gridToIsoLocal(gx + spanX * 0.5, gy - spanY * 0.5);
  const s = gridToIsoLocal(gx + spanX * 0.5, gy + spanY * 0.5);
  const w = gridToIsoLocal(gx - spanX * 0.5, gy + spanY * 0.5);

  ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
  ctx.beginPath();
  ctx.moveTo(e.x, e.y);
  ctx.lineTo(e.x + heightPx * 0.42, e.y + heightPx * 0.21);
  ctx.lineTo(s.x + heightPx * 0.42, s.y + heightPx * 0.21);
  ctx.lineTo(w.x + heightPx * 0.42, w.y + heightPx * 0.21);
  ctx.lineTo(w.x, w.y);
  ctx.lineTo(s.x, s.y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = leftColor;
  ctx.beginPath();
  ctx.moveTo(w.x, w.y);
  ctx.lineTo(s.x, s.y);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.lineTo(w.x, w.y - heightPx);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightColor;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(e.x, e.y);
  ctx.lineTo(e.x, e.y - heightPx);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.closePath();
  ctx.fill();

  if (withMasonry && heightPx >= 12) {
    ctx.strokeStyle = 'rgba(28, 22, 16, 0.28)';
    ctx.lineWidth = 0.9;
    for (let h = 6; h < heightPx - 2; h += 6) {
      ctx.beginPath();
      ctx.moveTo(w.x, w.y - h);
      ctx.lineTo(s.x, s.y - h);
      ctx.lineTo(e.x, e.y - h);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 248, 235, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x, s.y - heightPx);
    ctx.stroke();
  }

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(n.x, n.y - heightPx);
  ctx.lineTo(e.x, e.y - heightPx);
  ctx.lineTo(s.x, s.y - heightPx);
  ctx.lineTo(w.x, w.y - heightPx);
  ctx.closePath();
  ctx.fill();

  if (outlineColor) {
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}

function drawWallAccessStairs(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  axis: 'north_wall' | 'west_wall'
) {
  const stepCount = 6;
  const wallDeck = CASTLE_ENGINEERING.elevationsPx.curtainWallDeck;
  for (let i = 0; i < stepCount; i++) {
    const t = (i + 1) / stepCount;
    const h = Math.round(wallDeck * t);
    if (axis === 'north_wall') {
      const stepGx = gx - 0.8 + i * 0.28;
      drawIsoPrism(
        ctx,
        stepGx,
        gy,
        0.34,
        0.46,
        h,
        '#CFC6B4',
        '#9E937E',
        '#786E5C'
      );
    } else {
      const stepGy = gy - 0.8 + i * 0.28;
      drawIsoPrism(
        ctx,
        gx,
        stepGy,
        0.46,
        0.34,
        h,
        '#CFC6B4',
        '#9E937E',
        '#786E5C'
      );
    }
  }
}

function drawGatehouseLowerPassage(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  gateOpen: boolean
) {
  const cx = wt.gx + 0.5;
  const gateCenterY = 25.0;
  const doorHeight = CASTLE_ENGINEERING.elevationsPx.gateArchOpening - 2;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.48)';

  // Recessed stone archway threshold
  const a0 = gridToIsoLocal(cx - 0.5, gateCenterY - 0.94);
  const a1 = gridToIsoLocal(cx + 0.5, gateCenterY - 0.94);
  const a2 = gridToIsoLocal(cx + 0.5, gateCenterY + 0.94);
  const a3 = gridToIsoLocal(cx - 0.5, gateCenterY + 0.94);
  ctx.fillStyle = 'rgba(28, 22, 16, 0.22)';
  ctx.beginPath();
  ctx.moveTo(a0.x, a0.y);
  ctx.lineTo(a1.x, a1.y);
  ctx.lineTo(a2.x, a2.y);
  ctx.lineTo(a3.x, a3.y);
  ctx.closePath();
  ctx.fill();

  if (gateOpen) {
    // Swung-open iron-strapped oak leaves folded neatly against inner jambs
    drawIsoPrism(ctx, cx - 0.26, gateCenterY - 0.86, 0.72, 0.16, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    drawIsoPrism(ctx, cx - 0.26, gateCenterY + 0.86, 0.72, 0.16, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    for (const doorY of [gateCenterY - 0.77, gateCenterY + 0.95]) {
      const h1 = gridToIsoLocal(cx - 0.56, doorY);
      const h2 = gridToIsoLocal(cx + 0.04, doorY);
      ctx.strokeStyle = '#374151';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(h1.x, h1.y - 9);
      ctx.lineTo(h2.x, h2.y - 9);
      ctx.moveTo(h1.x, h1.y - 20);
      ctx.lineTo(h2.x, h2.y - 20);
      ctx.stroke();
    }
  } else {
    // Lowered heavy barred oak doors across the 2-tile archway
    drawIsoPrism(ctx, cx, gateCenterY - 0.48, 0.54, 0.9, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);
    drawIsoPrism(ctx, cx, gateCenterY + 0.48, 0.54, 0.9, doorHeight, '#8D643C', '#6E4A29', '#4D3219', outline);

    const seamMid = gridToIsoLocal(cx + 0.28, gateCenterY);
    ctx.strokeStyle = '#2E343B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(seamMid.x, seamMid.y);
    ctx.lineTo(seamMid.x, seamMid.y - doorHeight);
    ctx.stroke();

    for (const yOff of [-0.52, 0.48]) {
      const b1 = gridToIsoLocal(cx + 0.29, gateCenterY + yOff - 0.34);
      const b2 = gridToIsoLocal(cx + 0.29, gateCenterY + yOff + 0.34);
      ctx.strokeStyle = '#374151';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(b1.x, b1.y - 9);
      ctx.lineTo(b2.x, b2.y - 9);
      ctx.moveTo(b1.x, b1.y - 19);
      ctx.lineTo(b2.x, b2.y - 19);
      ctx.stroke();
    }
  }
}

function drawGatehouseArchBridge(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  gateOpen: boolean,
  now: number
) {
  const cx = wt.gx + 0.5;
  const gateCenterY = 25.0;
  const archBottom = CASTLE_ENGINEERING.elevationsPx.gateArchOpening;
  const archTop = CASTLE_ENGINEERING.elevationsPx.gatehouseDeck;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.52)';

  const ln = gridToIsoLocal(cx - 0.52, gateCenterY - 1.0);
  const le = gridToIsoLocal(cx + 0.52, gateCenterY - 1.0);
  const ls = gridToIsoLocal(cx + 0.52, gateCenterY + 1.0);
  const lw = gridToIsoLocal(cx - 0.52, gateCenterY + 1.0);

  // Raised iron portcullis spikes peeking beneath the arch when open
  if (gateOpen) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    for (const syOff of [-0.58, -0.2, 0.18, 0.56]) {
      const sp = gridToIsoLocal(cx + 0.48, gateCenterY + syOff);
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y - archBottom - 1);
      ctx.lineTo(sp.x, sp.y - archBottom + 5);
      ctx.stroke();
    }
  }

  // Outer right fascia spanning overhead above the cart roadway
  ctx.fillStyle = '#8F8470';
  ctx.beginPath();
  ctx.moveTo(ls.x, ls.y - archBottom);
  ctx.lineTo(le.x, le.y - archBottom);
  ctx.lineTo(le.x, le.y - archTop);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.closePath();
  ctx.fill();

  // Inner courtyard lintel soffit
  ctx.fillStyle = '#746A58';
  ctx.beginPath();
  ctx.moveTo(lw.x, lw.y - archBottom);
  ctx.lineTo(ls.x, ls.y - archBottom);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.lineTo(lw.x, lw.y - archTop);
  ctx.closePath();
  ctx.fill();

  // Top Gatehouse Walkway Deck
  ctx.fillStyle = '#CFC6B4';
  ctx.beginPath();
  ctx.moveTo(ln.x, ln.y - archTop);
  ctx.lineTo(le.x, le.y - archTop);
  ctx.lineTo(ls.x, ls.y - archTop);
  ctx.lineTo(lw.x, lw.y - archTop);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Royal Crest Keystone centered above the Gate Archway
  const archKey = gridToIsoLocal(cx + 0.52, gateCenterY);
  ctx.fillStyle = '#1F5AA6';
  ctx.strokeStyle = '#E0A526';
  ctx.lineWidth = 1.2;
  ctx.fillRect(archKey.x - 4, archKey.y - archTop + 5, 8, 7.5);
  ctx.strokeRect(archKey.x - 4, archKey.y - archTop + 5, 8, 7.5);

  // Small crenellated parapet teeth perched neatly ON TOP of the 50px bridge deck (50..56px)
  const toothBottom = archTop;
  const toothTop = archTop + 6;
  for (const my of [-0.62, 0, 0.62]) {
    const tn = gridToIsoLocal(cx + 0.24, gateCenterY + my - 0.15);
    const te = gridToIsoLocal(cx + 0.52, gateCenterY + my - 0.15);
    const ts = gridToIsoLocal(cx + 0.52, gateCenterY + my + 0.15);
    const tw = gridToIsoLocal(cx + 0.24, gateCenterY + my + 0.15);

    ctx.fillStyle = '#A79C87';
    ctx.beginPath();
    ctx.moveTo(tw.x, tw.y - toothBottom);
    ctx.lineTo(ts.x, ts.y - toothBottom);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.lineTo(tw.x, tw.y - toothTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7F7462';
    ctx.beginPath();
    ctx.moveTo(ts.x, ts.y - toothBottom);
    ctx.lineTo(te.x, te.y - toothBottom);
    ctx.lineTo(te.x, te.y - toothTop);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#DFD6C6';
    ctx.beginPath();
    ctx.moveTo(tn.x, tn.y - toothTop);
    ctx.lineTo(te.x, te.y - toothTop);
    ctx.lineTo(ts.x, ts.y - toothTop);
    ctx.lineTo(tw.x, tw.y - toothTop);
    ctx.closePath();
    ctx.fill();
  }

  // Twin Iron Wall Braziers flanking the Gatehouse piers
  for (const ty of [gateCenterY - 0.96, gateCenterY + 0.96]) {
    const tp = gridToIsoLocal(cx + 0.56, ty);
    const flicker = 0.85 + Math.sin(now * 0.014 + ty * 7) * 0.15;
    const halo = ctx.createRadialGradient(tp.x, tp.y - 25, 1, tp.x, tp.y - 25, 16 * flicker);
    halo.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
    halo.addColorStop(0.45, 'rgba(249, 115, 22, 0.28)');
    halo.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 25, 16 * flicker, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#52381E';
    ctx.fillRect(tp.x - 1.2, tp.y - 25, 2.4, 8);
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 26, 3.3 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(tp.x, tp.y - 27, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAutoWallTile(
  ctx: CanvasRenderingContext2D,
  wt: WallRingTile,
  isSelected: boolean,
  isHovered: boolean,
  _gateOpen = true,
  now = 0
) {
  const cx = wt.gx + 0.5;
  const cy = wt.gy + 0.5;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.48)';

  const e = CASTLE_ENGINEERING.elevationsPx;

  if (wt.kind === 'gate_tower') {
    drawIsoPrism(ctx, cx, cy, 1.12, 1.12, e.gateTowerDeck, '#CFC6B4', '#A69A84', '#857964', outline, true);
    drawIsoPrism(ctx, cx, cy, 0.78, 0.78, e.gateTowerDeck + 5, '#B3A892', '#8B806B', '#6E6452');

    for (const [mx, my] of [
      [-0.36, -0.36],
      [0.36, -0.36],
      [-0.36, 0.36],
      [0.36, 0.36],
    ]) {
      drawIsoPrism(ctx, cx + mx, cy + my, 0.24, 0.24, e.gateTowerMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }

    const slit = gridToIsoLocal(cx + 0.42, cy + 0.15);
    ctx.fillStyle = '#241D15';
    ctx.fillRect(slit.x - 1.6, slit.y - 44, 3.2, 13);

    const flagBase = gridToIsoLocal(cx, cy);
    const wave = Math.sin(now * 0.006 + cy) * 1.8;
    ctx.strokeStyle = '#FFF8EB';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(flagBase.x, flagBase.y - e.gateTowerDeck - 5);
    ctx.lineTo(flagBase.x, flagBase.y - e.gateBannerApex);
    ctx.stroke();
    ctx.fillStyle = VISUAL_PALETTE.playerBanner;
    ctx.beginPath();
    ctx.moveTo(flagBase.x, flagBase.y - e.gateBannerApex);
    ctx.lineTo(flagBase.x + 14, flagBase.y - e.gateBannerApex + 4 + wave);
    ctx.lineTo(flagBase.x, flagBase.y - e.gateBannerApex + 9);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (wt.kind === 'corner') {
    drawIsoPrism(
      ctx,
      cx,
      cy,
      1.16,
      1.16,
      e.cornerTowerDeck,
      VISUAL_PALETTE.stoneLight,
      VISUAL_PALETTE.stone,
      VISUAL_PALETTE.stoneDark,
      outline,
      true
    );
    drawIsoPrism(ctx, cx, cy, 0.78, 0.78, e.cornerTowerDeck + 3, '#9E937E', '#847965', '#6E6452');
    for (const [mx, my] of [
      [-0.38, -0.38],
      [0.38, -0.38],
      [-0.38, 0.38],
      [0.38, 0.38],
    ]) {
      drawIsoPrism(ctx, cx + mx, cy + my, 0.24, 0.24, e.cornerTowerMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }
    return;
  }

  // Standard 1×1 Curtain Wall Segment: 38px recessed walk + outward battlements (46px)
  const isNorthSouthEdge = wt.gy === CITADEL_RING.minY || wt.gy === CITADEL_RING.maxY;
  const spanX = isNorthSouthEdge ? 1.04 : 0.9;
  const spanY = isNorthSouthEdge ? 0.9 : 1.04;
  drawIsoPrism(
    ctx,
    cx,
    cy,
    spanX,
    spanY,
    e.curtainWallDeck,
    VISUAL_PALETTE.stoneLight,
    VISUAL_PALETTE.stone,
    VISUAL_PALETTE.stoneDark,
    outline,
    true
  );

  // Inner walkable stone flagging groove
  drawIsoPrism(
    ctx,
    cx,
    cy,
    isNorthSouthEdge ? 0.88 : 0.42,
    isNorthSouthEdge ? 0.42 : 0.88,
    e.curtainWallDeck + 0.5,
    '#BEB4A2',
    '#9E937E',
    '#827765'
  );

  // Outer Battlements facing outward away from Courtyard
  if (wt.gy === CITADEL_RING.minY) {
    for (const mx of [-0.26, 0.26]) {
      drawIsoPrism(ctx, cx + mx, cy - 0.32, 0.26, 0.2, e.curtainWallMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }
  } else if (wt.gy === CITADEL_RING.maxY) {
    for (const mx of [-0.26, 0.26]) {
      drawIsoPrism(ctx, cx + mx, cy + 0.32, 0.26, 0.2, e.curtainWallMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }
  } else if (wt.gx === CITADEL_RING.minX) {
    for (const my of [-0.26, 0.26]) {
      drawIsoPrism(ctx, cx - 0.32, cy + my, 0.2, 0.26, e.curtainWallMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }
  } else if (wt.gx === CITADEL_RING.maxX) {
    for (const my of [-0.26, 0.26]) {
      drawIsoPrism(ctx, cx + 0.32, cy + my, 0.2, 0.26, e.curtainWallMerlon, '#DFD6C6', '#A79C87', '#7F7462');
    }
  }
}

function drawDistinctiveBuilding(
  ctx: CanvasRenderingContext2D,
  id: string,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number,
  workersAssigned = 0
) {
  const pos = gridToIsoLocal(gx, gy);
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(28, 22, 16, 0.55)';

  if (id === 'keep_main') {
    const bp = STAGE1_BLUEPRINTS.keep_main;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#B8AD98', '#968B77', '#746A58', outline, e.keepPlinth);

    // Lower Bastion Battlement Base (48px tall)
    drawIsoPrism(ctx, gx, gy, 2.75, 2.75, e.keepBastionDeck, '#CFC6B4', '#B8AD98', '#8F8470', outline, true);

    // Tall Rear Watch Turret
    drawIsoPrism(ctx, gx - 0.98, gy - 0.98, 0.62, 0.62, e.keepDonjonWall, '#E3DBC9', '#C2B7A3', '#968B77', undefined, true);
    drawPeakedIsoRoof(ctx, gx - 0.98, gy - 0.98, 0.76, 0.76, e.keepDonjonWall, 14, '#B23A2E', '#8B261D', '#691B14');

    // Left & Right Flanking Turrets
    for (const [tx, ty] of [
      [gx + 1.04, gy - 1.04],
      [gx - 1.04, gy + 1.04],
    ]) {
      drawIsoPrism(ctx, tx, ty, 0.6, 0.6, 70, '#E3DBC9', '#C2B7A3', '#968B77', undefined, true);
      drawPeakedIsoRoof(ctx, tx, ty, 0.74, 0.74, 70, 13, '#B23A2E', '#8B261D', '#691B14');
    }

    // Central Donjon Tower rising decisively above curtain walls & gatehouse
    drawIsoPrism(ctx, gx, gy, 1.92, 1.92, e.keepDonjonWall, '#DDD5C5', '#C2B7A3', '#968B77', outline, true);

    // Grand Arched Oak Entrance Portal & Stepped Threshold facing Royal Avenue
    drawIsoPrism(ctx, gx + 1.48, gy + 0.15, 0.34, 0.9, 6, '#CFC6B4', '#9E937E', '#786E5C');
    const portal = gridToIsoLocal(gx + 0.96, gy + 0.35);
    ctx.fillStyle = '#4A2E17';
    ctx.beginPath();
    ctx.roundRect(portal.x - 7.5, portal.y - 25, 15, 20, [7, 7, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#D4A359';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Warm lit lancet windows
    for (const wyOff of [-0.34, 0.34]) {
      const winPos = gridToIsoLocal(gx + 0.94, gy + wyOff);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(winPos.x - 2.4, winPos.y - 68, 4.8, 10);
      ctx.strokeStyle = '#3B2C20';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(winPos.x - 2.4, winPos.y - 68, 4.8, 10);
    }

    // Royal Crest Shield + Crimson Banner Backdrop
    const crest = gridToIsoLocal(gx + 0.12, gy + 0.96);
    ctx.fillStyle = '#8B261D';
    ctx.fillRect(crest.x - 7.5, crest.y - 72, 15, 16);
    ctx.fillStyle = '#1F5AA6';
    ctx.strokeStyle = '#E0A526';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(crest.x - 5.8, crest.y - 69);
    ctx.lineTo(crest.x + 5.8, crest.y - 69);
    ctx.lineTo(crest.x + 5.8, crest.y - 60);
    ctx.lineTo(crest.x, crest.y - 55.5);
    ctx.lineTo(crest.x - 5.8, crest.y - 60);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Central Crimson Spire Roof crowning the main Keep (84..112px)
    drawPeakedIsoRoof(ctx, gx, gy, 2.08, 2.08, e.keepDonjonWall, 28, '#B23A2E', '#8B261D', '#691B14');

    // Golden Spire Finial & Fluttering Royal Flag at 140px Apex
    const wave = Math.sin(now * 0.005) * 3;
    ctx.fillStyle = '#E0A526';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - e.keepSpireApex, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFF8EB';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - e.keepSpireApex);
    ctx.lineTo(pos.x, pos.y - e.keepBannerApex);
    ctx.stroke();

    ctx.fillStyle = VISUAL_PALETTE.playerBanner;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y - e.keepBannerApex);
    ctx.lineTo(pos.x + 28, pos.y - e.keepBannerApex + 8 + wave);
    ctx.lineTo(pos.x, pos.y - e.keepBannerApex + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(pos.x + 6, pos.y - e.keepBannerApex + 5 + wave * 0.2, 6, 4.5);
    return;
  }

  if (id === 'barracks_1') {
    const bp = STAGE1_BLUEPRINTS.barracks_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#D8B676', '#B59558', '#8F733E', outline, 3);

    drawIsoPrism(ctx, gx - 0.55, gy - 0.55, 1.75, 1.5, e.workshopEaves, '#B8AD98', '#8E7F6B', '#6E6150', outline, true);
    drawPeakedIsoRoof(ctx, gx - 0.55, gy - 0.55, 1.9, 1.65, e.workshopEaves, e.workshopRoofPeak - e.workshopEaves, '#2C63A8', '#1F4980', '#16355E');

    const bDoor = gridToIsoLocal(gx - 0.55, gy + 0.2);
    ctx.fillStyle = '#4A311B';
    ctx.fillRect(bDoor.x - 4.5, bDoor.y - e.workshopDoor, 9, e.workshopDoor);

    const tgt = gridToIsoLocal(gx + 0.95, gy - 0.15);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tgt.x - 4, tgt.y);
    ctx.lineTo(tgt.x, tgt.y - 10);
    ctx.lineTo(tgt.x + 4, tgt.y);
    ctx.stroke();
    ctx.fillStyle = '#E8D29D';
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y - 11, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y - 11, 2, 0, Math.PI * 2);
    ctx.fill();

    const d1 = gridToIsoLocal(gx + 0.72, gy + 0.72);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(d1.x, d1.y);
    ctx.lineTo(d1.x, d1.y - 13);
    ctx.moveTo(d1.x - 5, d1.y - 9);
    ctx.lineTo(d1.x + 5, d1.y - 9);
    ctx.stroke();
    ctx.fillStyle = '#D9B675';
    ctx.beginPath();
    ctx.arc(d1.x, d1.y - 14, 2.8, 0, Math.PI * 2);
    ctx.fill();

    for (const [rxOff, ryOff] of [
      [-0.2, 0.78],
      [0.35, 1.05],
    ]) {
      const rPos = gridToIsoLocal(gx + rxOff, gy + ryOff);
      ctx.strokeStyle = '#5D4026';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rPos.x - 10, rPos.y);
      ctx.lineTo(rPos.x - 10, rPos.y - 11);
      ctx.moveTo(rPos.x + 10, rPos.y);
      ctx.lineTo(rPos.x + 10, rPos.y - 11);
      ctx.moveTo(rPos.x - 11, rPos.y - 8);
      ctx.lineTo(rPos.x + 11, rPos.y - 8);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      for (let i = -6; i <= 3; i += 4.5) {
        ctx.beginPath();
        ctx.moveTo(rPos.x + i, rPos.y);
        ctx.lineTo(rPos.x + i + 1.5, rPos.y - 14);
        ctx.stroke();
      }
      ctx.fillStyle = '#1F5AA6';
      ctx.strokeStyle = '#E0A526';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rPos.x + 7, rPos.y - 5, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return;
  }

  if (id === 'forge_1') {
    const bp = STAGE1_BLUEPRINTS.forge_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#78716C', '#57534E', '#44403C', outline, 4);

    drawIsoPrism(ctx, gx - 0.12, gy - 0.12, 1.55, 1.4, e.workshopEaves, '#78716C', '#57534E', '#44403C', outline, true);
    drawPeakedIsoRoof(ctx, gx - 0.12, gy - 0.12, 1.7, 1.55, e.workshopEaves, e.workshopRoofPeak - e.workshopEaves, '#475569', '#334155', '#1E293B');

    drawIsoPrism(ctx, gx - 0.52, gy - 0.52, 0.5, 0.5, e.workshopRoofPeak + 4, '#78716C', '#57534E', '#44403C');
    const chimTop = gridToIsoLocal(gx - 0.52, gy - 0.52);
    const smokeIntensity = workersAssigned > 0 ? 1 : 0.35;
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const cycle = ((now * 0.0007 + sIdx * 0.33) % 1);
      ctx.fillStyle = `rgba(180, 174, 168, ${(1 - cycle) * 0.45 * smokeIntensity})`;
      ctx.beginPath();
      ctx.arc(
        chimTop.x + Math.sin(cycle * 5 + sIdx) * 3,
        chimTop.y - (e.workshopRoofPeak + 5) - cycle * 18,
        2.5 + cycle * 3.5,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    const hearth = gridToIsoLocal(gx + 0.35, gy + 0.38);
    const glow = 0.7 + Math.sin(now * 0.014) * 0.25;
    const fHalo = ctx.createRadialGradient(hearth.x, hearth.y - 5, 2, hearth.x, hearth.y - 5, 16);
    fHalo.addColorStop(0, `rgba(251, 146, 60, ${0.42 * glow})`);
    fHalo.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = fHalo;
    ctx.beginPath();
    ctx.arc(hearth.x, hearth.y - 5, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(249, 115, 22, ${glow})`;
    ctx.beginPath();
    ctx.roundRect(hearth.x - 5, hearth.y - 10, 10, 9, [4, 4, 0, 0]);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(hearth.x - 2.5, hearth.y - 6, 5, 4);

    const anvil = gridToIsoLocal(gx + 0.52, gy + 0.72);
    ctx.fillStyle = '#5C3D22';
    ctx.fillRect(anvil.x - 3, anvil.y - 5, 6, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(anvil.x - 4.5, anvil.y - 8, 9, 3.2);
    const barrel = gridToIsoLocal(gx + 0.78, gy + 0.42);
    ctx.fillStyle = '#6B4226';
    ctx.fillRect(barrel.x - 3.5, barrel.y - 7, 7, 7);
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.ellipse(barrel.x, barrel.y - 7, 3.3, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (workersAssigned > 0 && Math.sin(now * 0.018) > 0.65) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(anvil.x + 4, anvil.y - 10, 1.8, 0, Math.PI * 2);
      ctx.arc(anvil.x - 3, anvil.y - 11, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (id === 'quarry_1') {
    const bp = STAGE1_BLUEPRINTS.quarry_1;
    if (bp) drawBlueprintPlinth(ctx, bp, '#968C7C', '#786F61', '#5C5449', outline, 3);

    drawIsoPrism(ctx, gx - 0.1, gy - 0.55, 2.3, 1.4, 28, '#9E9484', '#7D7364', '#635B4E', outline, true);
    drawIsoPrism(ctx, gx - 0.65, gy - 0.55, 1.25, 1.05, 38, '#B3A896', '#8D8270', '#6E6455', undefined, true);
    drawIsoPrism(ctx, gx + 0.58, gy - 0.45, 0.85, 0.8, 20, '#8A8070', '#6F6557', '#564E43');

    const qTop = gridToIsoLocal(gx - 0.65, gy - 0.55);
    ctx.strokeStyle = 'rgba(35, 28, 20, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(qTop.x - 10, qTop.y - 30);
    ctx.lineTo(qTop.x + 5, qTop.y - 18);
    ctx.lineTo(qTop.x - 3, qTop.y - 6);
    ctx.moveTo(qTop.x + 8, qTop.y - 25);
    ctx.lineTo(qTop.x + 16, qTop.y - 12);
    ctx.stroke();

    const craneBase = gridToIsoLocal(gx + 0.15, gy - 0.15);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(craneBase.x, craneBase.y);
    ctx.lineTo(craneBase.x, craneBase.y - 36);
    ctx.lineTo(craneBase.x + 16, craneBase.y - 42);
    ctx.moveTo(craneBase.x, craneBase.y - 25);
    ctx.lineTo(craneBase.x + 10, craneBase.y - 38);
    ctx.stroke();
    ctx.strokeStyle = '#D6C4A4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(craneBase.x + 16, craneBase.y - 42);
    ctx.lineTo(craneBase.x + 16, craneBase.y - 28);
    ctx.stroke();
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(craneBase.x + 12, craneBase.y - 28, 8, 7);

    drawIsoPrism(ctx, gx + 0.3, gy + 0.45, 0.72, 0.6, 8, '#DBD4C6', '#BEB4A2', '#948977');
    drawIsoPrism(ctx, gx + 1.0, gy + 0.45, 0.55, 0.5, 6, '#DBD4C6', '#BEB4A2', '#948977');

    if (workersAssigned <= 0) {
      drawMovingOxCart(ctx, gx + 1.15, gy + 1.05, 1, 0, false, 0);
    }
    return;
  }

  if (id === 'lumber_1') {
    const bp = STAGE1_BLUEPRINTS.lumber_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#967A52', '#755C3B', '#58442A', outline, 3);

    drawIsoPrism(ctx, gx - 0.2, gy - 0.2, 1.55, 1.4, e.civilianEaves, '#967148', '#735331', '#573D22', outline);
    drawPeakedIsoRoof(ctx, gx - 0.2, gy - 0.2, 1.7, 1.55, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#6B4B2A', '#563B20', '#422C16');

    const lDoor = gridToIsoLocal(gx - 0.2, gy + 0.5);
    ctx.fillStyle = '#3B2312';
    ctx.fillRect(lDoor.x - 4, lDoor.y - e.civilianDoor, 8, e.civilianDoor);

    drawIsoPrism(ctx, gx + 0.85, gy + 0.25, 0.9, 0.6, 7, '#A67F54', '#82613B', '#614628');
    const logFace = gridToIsoLocal(gx + 1.3, gy + 0.25);
    ctx.fillStyle = '#E6C999';
    ctx.beginPath();
    ctx.arc(logFace.x - 4, logFace.y - 3, 2.3, 0, Math.PI * 2);
    ctx.arc(logFace.x + 1, logFace.y - 4, 2.3, 0, Math.PI * 2);
    ctx.fill();

    const stump = gridToIsoLocal(gx - 0.9, gy + 0.75);
    ctx.fillStyle = '#7A5634';
    ctx.fillRect(stump.x - 4, stump.y - 5, 8, 6);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(stump.x, stump.y - 5);
    ctx.lineTo(stump.x + 5, stump.y - 12);
    ctx.stroke();
    return;
  }

  if (id === 'farm_1') {
    const bp = STAGE1_BLUEPRINTS.farm_1;
    const e = CASTLE_ENGINEERING.elevationsPx;
    if (bp) drawBlueprintPlinth(ctx, bp, '#6F8E3B', '#57702C', '#435820', outline, 3);

    for (const row of [-0.45, -0.05, 0.35, 0.75, 1.1]) {
      const w1 = gridToIsoLocal(gx - 0.75, gy + row);
      const w2 = gridToIsoLocal(gx + 0.75, gy + row);
      ctx.strokeStyle = '#E0B44A';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(w1.x, w1.y - 3);
      ctx.lineTo(w2.x, w2.y - 3);
      ctx.stroke();
    }
    drawIsoPrism(ctx, gx - 0.15, gy - 0.75, 1.35, 1.15, e.civilianEaves, '#C7B89E', '#9C8B74', '#7A6B57', outline);
    drawPeakedIsoRoof(ctx, gx - 0.15, gy - 0.75, 1.5, 1.3, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#C78A3B', '#A36D28', '#7D511B');
    const gDoor = gridToIsoLocal(gx - 0.15, gy - 0.17);
    ctx.fillStyle = '#4A2E17';
    ctx.fillRect(gDoor.x - 4, gDoor.y - e.civilianDoor + 1, 8, e.civilianDoor - 1);

    const sc = gridToIsoLocal(gx + 0.45, gy + 0.9);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sc.x, sc.y);
    ctx.lineTo(sc.x, sc.y - 13);
    ctx.moveTo(sc.x - 5, sc.y - 9);
    ctx.lineTo(sc.x + 5, sc.y - 9);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(sc.x, sc.y - 14, 2.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (id === 'market_1') {
    const bp = STAGE1_BLUEPRINTS.market_1;
    if (bp) drawBlueprintPlinth(ctx, bp, '#D8B676', '#B59558', '#8F733E', outline, 3);

    drawIsoPrism(ctx, gx - 0.55, gy - 0.1, 1.45, 1.3, 15, '#D8B676', '#9C8560', '#7A6647', outline);
    drawPeakedIsoRoof(ctx, gx - 0.55, gy - 0.1, 1.65, 1.48, 15, 12, '#E0A526', '#1F5AA6', '#16427A');

    drawIsoPrism(ctx, gx + 0.8, gy - 0.1, 0.95, 0.95, 13, '#C7A97A', '#8B6D47', '#6E5536');
    drawPeakedIsoRoof(ctx, gx + 0.8, gy - 0.1, 1.1, 1.1, 13, 10, '#B23A2E', '#EDE6D8', '#8F2D24');

    drawIsoDiamond(ctx, gx - 0.4, gy + 0.3, '#9E2A2B', '#E0A526');
    drawIsoPrism(ctx, gx - 1.0, gy + 0.45, 0.5, 0.5, 7, '#9B6B3B', '#7A5129', '#5A3A1B');
    drawIsoPrism(ctx, gx + 0.25, gy + 0.55, 0.42, 0.42, 6, '#C84B31', '#E0A526', '#1F5AA6');

    const jar = gridToIsoLocal(gx - 0.1, gy + 0.72);
    ctx.fillStyle = '#B85D3B';
    ctx.beginPath();
    ctx.ellipse(jar.x, jar.y - 5, 3.2, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(jar.x + 6, jar.y - 4, 2.8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    drawIsoCamel(ctx, gx + 1.0, gy + 0.65);
  }
}

function drawIsoCamel(ctx: CanvasRenderingContext2D, gx: number, gy: number) {
  const p = gridToIsoLocal(gx, gy);
  ctx.save();
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + 3, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#9C7341';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(p.x - 5, p.y - 6);
  ctx.lineTo(p.x - 6, p.y + 2);
  ctx.moveTo(p.x - 2, p.y - 6);
  ctx.lineTo(p.x - 1, p.y + 2);
  ctx.moveTo(p.x + 3, p.y - 6);
  ctx.lineTo(p.x + 2, p.y + 2);
  ctx.moveTo(p.x + 6, p.y - 6);
  ctx.lineTo(p.x + 7, p.y + 2);
  ctx.stroke();

  ctx.fillStyle = '#C6975B';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 9, 8, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#B38246';
  ctx.beginPath();
  ctx.arc(p.x - 1, p.y - 12.5, 4.2, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9E2A2B';
  ctx.fillRect(p.x - 4.5, p.y - 13.5, 7, 4.5);

  ctx.strokeStyle = '#C6975B';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(p.x + 6, p.y - 9);
  ctx.quadraticCurveTo(p.x + 10, p.y - 11, p.x + 11, p.y - 18);
  ctx.stroke();
  ctx.fillStyle = '#C6975B';
  ctx.fillRect(p.x + 10, p.y - 20, 5, 3);
  ctx.restore();
}

function drawPeakedIsoRoof(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  spanX: number,
  spanY: number,
  baseHeightPx: number,
  roofHeightPx: number,
  leftSlopeColor: string,
  rightSlopeColor: string,
  backSlopeColor: string
) {
  const n = gridToIsoLocal(gx - spanX * 0.5, gy - spanY * 0.5);
  const e = gridToIsoLocal(gx + spanX * 0.5, gy - spanY * 0.5);
  const s = gridToIsoLocal(gx + spanX * 0.5, gy + spanY * 0.5);
  const w = gridToIsoLocal(gx - spanX * 0.5, gy + spanY * 0.5);
  const peak = gridToIsoLocal(gx, gy);
  const peakY = peak.y - baseHeightPx - roofHeightPx;

  ctx.fillStyle = backSlopeColor;
  ctx.beginPath();
  ctx.moveTo(n.x, n.y - baseHeightPx);
  ctx.lineTo(e.x, e.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = leftSlopeColor;
  ctx.beginPath();
  ctx.moveTo(w.x, w.y - baseHeightPx);
  ctx.lineTo(s.x, s.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rightSlopeColor;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y - baseHeightPx);
  ctx.lineTo(e.x, e.y - baseHeightPx);
  ctx.lineTo(peak.x, peakY);
  ctx.closePath();
  ctx.fill();
}

function drawStoneStorageDepot(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  resources: GameState['resources'],
  isSelected: boolean,
  isHovered: boolean
) {
  const bp = STAGE1_BLUEPRINTS.storage_yard;
  const e = CASTLE_ENGINEERING.elevationsPx;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(35, 25, 16, 0.45)';

  // Exact 3×2 Raised Timber Loading Platform
  if (bp) drawBlueprintPlinth(ctx, bp, '#9B7A50', '#7A5D3A', '#5E4629', outline, e.foundationPlinth);
  else drawIsoPrism(ctx, gx, gy, 2.8, 1.85, e.foundationPlinth, '#9B7A50', '#7A5D3A', '#5E4629', outline);

  // Roofed Storehouse Shed on back corner
  drawIsoPrism(ctx, gx - 0.72, gy - 0.35, 1.1, 0.95, e.civilianEaves, '#B8AD98', '#8F8470', '#6E6452', outline, true);
  drawPeakedIsoRoof(ctx, gx - 0.72, gy - 0.35, 1.25, 1.1, e.civilianEaves, 9, '#8B5A2B', '#6E451E', '#543314');

  // Stone Stacks (scales with resources.stone)
  const layers = Math.min(3, Math.max(1, Math.floor(resources.stone / 90) + 1));
  for (let l = 0; l < layers; l++) {
    drawIsoPrism(
      ctx,
      gx + 0.38 + l * 0.06,
      gy - 0.25 + l * 0.03,
      0.72,
      0.58,
      7 + l * 4,
      '#CFC6B4',
      '#B8AD98',
      '#8F8470'
    );
  }

  // Timber Plank Stack
  if (resources.wood > 20) {
    drawIsoPrism(ctx, gx - 0.52, gy + 0.45, 0.76, 0.45, 7, '#A67F54', '#82613B', '#614628');
  }

  // Grain Sacks
  drawIsoPrism(ctx, gx + 0.75, gy + 0.12, 0.44, 0.4, 9, '#E8D29D', '#CCB072', '#A68B4F');
  drawIsoPrism(ctx, gx + 0.32, gy + 0.48, 0.4, 0.36, 8, '#DFC48C', '#C4A76C', '#9E834E');

  // Iron-hooped supply barrels
  for (const [bxOff, byOff] of [
    [-0.08, 0.58],
    [0.88, 0.52],
  ]) {
    const bpPos = gridToIsoLocal(gx + bxOff, gy + byOff);
    ctx.fillStyle = '#7A522C';
    ctx.fillRect(bpPos.x - 4, bpPos.y - 10, 8, 9);
    ctx.fillStyle = '#9C6C3E';
    ctx.beginPath();
    ctx.ellipse(bpPos.x, bpPos.y - 10, 4, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2E343B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bpPos.x - 4, bpPos.y - 7);
    ctx.lineTo(bpPos.x + 4, bpPos.y - 7);
    ctx.moveTo(bpPos.x - 4, bpPos.y - 3);
    ctx.lineTo(bpPos.x + 4, bpPos.y - 3);
    ctx.stroke();
  }
}

function drawCourtyardWell(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const bp = STAGE1_BLUEPRINTS.village_well;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40, 32, 24, 0.5)';

  // 1×1 Dressed Stone Plaza Curb Pad around Well
  if (bp) drawBlueprintPlinth(ctx, bp, '#B6A88D', '#8F826A', '#6D624E', outline, 3);

  const p = gridToIsoLocal(gx, gy);
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 1, 13, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#8F8470';
  ctx.fillRect(p.x - 9, p.y - 10, 18, 8);
  ctx.fillStyle = '#CFC6B4';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 10, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#2F7F9E';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 10, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#6B4C2B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x - 7, p.y - 10);
  ctx.lineTo(p.x - 7, p.y - 23);
  ctx.moveTo(p.x + 7, p.y - 10);
  ctx.lineTo(p.x + 7, p.y - 23);
  ctx.moveTo(p.x - 8, p.y - 20);
  ctx.lineTo(p.x + 8, p.y - 20);
  ctx.stroke();

  const bucketBob = Math.sin(now * 0.004) * 1.5;
  ctx.strokeStyle = '#D6C4A4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 20);
  ctx.lineTo(p.x, p.y - 12 + bucketBob);
  ctx.stroke();
  ctx.fillStyle = '#7A522C';
  ctx.fillRect(p.x - 2.2, p.y - 12 + bucketBob, 4.4, 4);

  ctx.fillStyle = '#8E432C';
  ctx.beginPath();
  ctx.moveTo(p.x - 11, p.y - 22);
  ctx.lineTo(p.x, p.y - 29);
  ctx.lineTo(p.x + 11, p.y - 22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#543314';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawVillageHouse(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  isSelected: boolean,
  isHovered: boolean,
  now: number
) {
  const e = CASTLE_ENGINEERING.elevationsPx;
  const outline = isSelected
    ? VISUAL_PALETTE.goldSelect
    : isHovered
    ? '#FFF8EB'
    : 'rgba(40,30,20,0.45)';

  // Grounded stone threshold plinth inside the 2×2 housing plot
  drawIsoPrism(ctx, gx, gy, 1.85, 1.85, 3, '#AE9F87', '#8B7D67', '#6E6250');

  // Civilian Timber-Framed Dwelling (18px eaves, 30px roof peak vs 17px people & 38px wall deck)
  drawIsoPrism(ctx, gx, gy, 1.38, 1.24, e.civilianEaves, '#C7B89E', '#B8AD98', '#8F8470', outline, true);
  drawPeakedIsoRoof(ctx, gx, gy, 1.54, 1.4, e.civilianEaves, e.civilianRoofPeak - e.civilianEaves, '#B55B3F', '#8E432C', '#703320');

  const chim = gridToIsoLocal(gx - 0.34, gy - 0.28);
  ctx.fillStyle = '#786D5B';
  ctx.fillRect(chim.x - 2.3, chim.y - (e.civilianRoofPeak + 3), 4.6, 10);
  const puff = ((now * 0.00045 + gx) % 1);
  ctx.fillStyle = `rgba(220, 214, 206, ${(1 - puff) * 0.35})`;
  ctx.beginPath();
  ctx.arc(chim.x + Math.sin(puff * 4) * 2, chim.y - (e.civilianRoofPeak + 5) - puff * 10, 2 + puff * 2, 0, Math.PI * 2);
  ctx.fill();

  const tSW = gridToIsoLocal(gx - 0.69, gy + 0.62);
  const tS = gridToIsoLocal(gx + 0.69, gy + 0.62);
  const tSE = gridToIsoLocal(gx + 0.69, gy - 0.62);
  ctx.strokeStyle = '#5C3D22';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tSW.x, tSW.y - 11);
  ctx.lineTo(tS.x, tS.y - 11);
  ctx.lineTo(tSE.x, tSE.y - 11);
  for (const [vx, vy] of [
    [gx - 0.34, gy + 0.62],
    [gx + 0.34, gy + 0.62],
    [gx + 0.69, gy + 0.28],
    [gx + 0.69, gy - 0.28],
  ]) {
    const vp = gridToIsoLocal(vx, vy);
    ctx.moveTo(vp.x, vp.y);
    ctx.lineTo(vp.x, vp.y - e.civilianEaves + 1);
  }
  ctx.stroke();

  const doorBase = gridToIsoLocal(gx, gy + 0.62);
  ctx.fillStyle = '#4A311B';
  ctx.fillRect(doorBase.x - 3.5, doorBase.y - e.civilianDoor, 7, e.civilianDoor);

  for (const [wx, wy] of [
    [gx + 0.69, gy + 0.05],
    [gx - 0.38, gy + 0.62],
  ]) {
    const winBase = gridToIsoLocal(wx, wy);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(winBase.x - 2.2, winBase.y - 14.5, 4.4, 4);
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(winBase.x - 2.2, winBase.y - 14.5, 4.4, 4);
  }
}

function computeQuarryWorkerFrame(
  now: number,
  overrideT: number | null
): {
  gx: number;
  gy: number;
  phase: 'walk_out' | 'mining' | 'walk_back' | 'unload';
  phaseProgress: number;
  facingX: number;
} {
  const cycleMs = 16000;
  const t = overrideT !== null ? ((overrideT % 1) + 1) % 1 : (now % cycleMs) / cycleMs;

  if (t < 0.34) {
    const p = samplePolyline(QUARRY_PATH_OUT, t / 0.34);
    return { gx: p.gx, gy: p.gy, phase: 'walk_out', phaseProgress: t / 0.34, facingX: p.dx - p.dy };
  }
  if (t < 0.54) {
    const end = QUARRY_PATH_OUT[QUARRY_PATH_OUT.length - 1];
    return {
      gx: end.gx,
      gy: end.gy,
      phase: 'mining',
      phaseProgress: (t - 0.34) / 0.2,
      facingX: -1,
    };
  }
  if (t < 0.88) {
    const p = samplePolyline(QUARRY_PATH_BACK, (t - 0.54) / 0.34);
    return {
      gx: p.gx,
      gy: p.gy,
      phase: 'walk_back',
      phaseProgress: (t - 0.54) / 0.34,
      facingX: p.dx - p.dy,
    };
  }
  const home = QUARRY_PATH_OUT[0];
  return {
    gx: home.gx,
    gy: home.gy,
    phase: 'unload',
    phaseProgress: (t - 0.88) / 0.12,
    facingX: 1,
  };
}

function drawQuarryWorker(
  ctx: CanvasRenderingContext2D,
  worker: ReturnType<typeof computeQuarryWorkerFrame>,
  now: number
) {
  const walking = worker.phase === 'walk_out' || worker.phase === 'walk_back';
  drawIsoPerson(ctx, {
    gx: worker.gx,
    gy: worker.gy,
    tunic: VISUAL_PALETTE.playerBanner,
    hat: '#EDE6D8',
    walking,
    tool: worker.phase === 'mining' ? 'pickaxe' : worker.phase === 'walk_out' ? 'pickaxe_carry' : undefined,
    cargo: worker.phase === 'walk_back' ? 'stone_block' : worker.phase === 'unload' ? 'stone_unload' : undefined,
    unloadProgress: worker.phaseProgress,
    now,
  });
}

function drawLogisticsCarrier(
  ctx: CanvasRenderingContext2D,
  c: LogisticsCarrier,
  now: number
) {
  const isMoving =
    !c.blockedByGate && (c.phase === 'to_source' || c.phase === 'to_depot');
  const loaded = c.phase === 'to_depot' && c.cargoAmount > 0;

  if (c.kind === 'ox_cart') {
    drawMovingOxCart(ctx, c.gx, c.gy, c.dx, c.dy, loaded, isMoving ? now : 0);
  } else if (c.kind === 'wheelbarrow') {
    drawWheelbarrowCarrier(
      ctx,
      c.gx,
      c.gy,
      c.dx,
      c.dy,
      loaded ? 'grain' : null,
      isMoving ? now : 0
    );
  } else if (c.kind === 'pack_mule') {
    drawPackMuleAndDriver(
      ctx,
      c.gx,
      c.gy,
      c.dx,
      c.dy,
      loaded,
      isMoving ? now : 0
    );
  } else if (c.kind === 'stone_miner') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      tunic: VISUAL_PALETTE.playerBanner,
      hat: '#EDE6D8',
      walking: isMoving,
      tool:
        c.phase === 'loading'
          ? 'pickaxe'
          : c.phase === 'to_source'
          ? 'pickaxe_carry'
          : undefined,
      cargo: loaded
        ? 'stone_block'
        : c.phase === 'unloading'
        ? 'stone_unload'
        : undefined,
      unloadProgress: c.progress,
      now,
    });
  } else if (c.kind === 'grain_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      tunic: '#A16207',
      hat: '#FDE68A',
      walking: isMoving,
      cargo: loaded ? 'wheat_sack' : undefined,
      now,
    });
  } else if (c.kind === 'timber_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      tunic: '#3F6212',
      hat: '#B45309',
      walking: isMoving,
      cargo: loaded ? 'timber_log' : undefined,
      now,
    });
  } else if (c.kind === 'spice_porter') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      tunic: '#9E2A2B',
      hat: '#FDE68A',
      walking: isMoving,
      cargo: loaded ? 'spice_crate' : undefined,
      now,
    });
  } else if (c.kind === 'forge_runner') {
    drawIsoPerson(ctx, {
      gx: c.gx,
      gy: c.gy,
      tunic: '#64748B',
      hat: '#94A3B8',
      walking: isMoving && (c.woodReserved > 0 || loaded),
      cargo: loaded
        ? 'iron_ingot'
        : c.phase === 'to_source' && c.woodReserved > 0
        ? 'timber_log'
        : undefined,
      now,
    });
  }

  // Visual badge when carrier is paused at the barred siege gate
  if (c.blockedByGate) {
    const p = gridToIsoLocal(c.gx, c.gy);
    ctx.save();
    ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(p.x - 24, p.y - 34, 48, 13, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF2F2';
    ctx.font = '700 8.5px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('بانتظار البوابة', p.x, p.y - 27.5);
    ctx.restore();
  }
}

/**
 * Unified, proportionally consistent isometric human renderer (~12.5px tall at 1.0x zoom).
 */
function drawIsoPerson(
  ctx: CanvasRenderingContext2D,
  opts: {
    gx: number;
    gy: number;
    tunic: string;
    hat: string;
    walking?: boolean;
    idleNod?: boolean;
    tool?: 'pickaxe' | 'pickaxe_carry' | 'axe' | 'hammer' | 'scythe';
    cargo?:
      | 'stone_block'
      | 'stone_unload'
      | 'wheat_sack'
      | 'timber_log'
      | 'spice_crate'
      | 'iron_ingot'
      | 'water_jar'
      | 'basket';
    unloadProgress?: number;
    now: number;
  }
) {
  const pos = gridToIsoLocal(opts.gx, opts.gy);
  const stride = opts.walking ? Math.sin(opts.now * 0.015) * 2.4 : 0;
  const bob = opts.walking ? Math.abs(Math.sin(opts.now * 0.015)) * 1.1 : opts.idleNod ? Math.sin(opts.now * 0.004) * 0.5 : 0;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(18, 16, 14, 0.34)';
  ctx.beginPath();
  ctx.ellipse(pos.x + 2, pos.y + 1.8, 5, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated legs
  ctx.strokeStyle = '#3F2D1D';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(pos.x - 1.5, pos.y - 5);
  ctx.lineTo(pos.x - 1.5 - stride * 0.6, pos.y);
  ctx.moveTo(pos.x + 1.5, pos.y - 5);
  ctx.lineTo(pos.x + 1.5 + stride * 0.6, pos.y);
  ctx.stroke();

  // Tunic body
  ctx.fillStyle = opts.tunic;
  ctx.fillRect(pos.x - 3.2, pos.y - 11.5 - bob, 6.4, 7);

  // Head & cap
  ctx.fillStyle = '#E8C5A0';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y - 14 - bob, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = opts.hat;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y - 15.2 - bob, 2.9, Math.PI, Math.PI * 2);
  ctx.fill();

  // Active Tools
  if (opts.tool === 'pickaxe') {
    const swing = Math.sin(opts.now * 0.016) * 0.85;
    ctx.save();
    ctx.translate(pos.x - 2.5, pos.y - 10 - bob);
    ctx.rotate(-0.65 + swing);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -10);
    ctx.stroke();
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(-4, -9.5);
    ctx.lineTo(4, -9.5);
    ctx.stroke();
    ctx.restore();
    if (Math.sin(opts.now * 0.016) > 0.5) {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(pos.x - 8, pos.y - 7, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (opts.tool === 'pickaxe_carry') {
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pos.x + 3, pos.y - 8 - bob);
    ctx.lineTo(pos.x + 6, pos.y - 17 - bob);
    ctx.stroke();
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(pos.x + 3, pos.y - 17 - bob);
    ctx.lineTo(pos.x + 8, pos.y - 16 - bob);
    ctx.stroke();
  } else if (opts.tool === 'axe') {
    const chop = Math.sin(opts.now * 0.014) * 0.7;
    ctx.save();
    ctx.translate(pos.x + 2, pos.y - 10 - bob);
    ctx.rotate(0.4 + chop);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -9);
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(0, -9, 3.5, 3);
    ctx.restore();
  } else if (opts.tool === 'hammer') {
    const strike = Math.sin(opts.now * 0.018) * 0.75;
    ctx.save();
    ctx.translate(pos.x - 2, pos.y - 10 - bob);
    ctx.rotate(-0.5 + strike);
    ctx.strokeStyle = '#6B4C2B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -8);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    ctx.fillRect(-2.5, -9, 5, 2.8);
    ctx.restore();
  } else if (opts.tool === 'scythe') {
    const sweep = Math.sin(opts.now * 0.008) * 0.4;
    ctx.save();
    ctx.translate(pos.x + 2, pos.y - 9 - bob);
    ctx.rotate(sweep);
    ctx.strokeStyle = '#7A5634';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(4, -7);
    ctx.stroke();
    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(2, -7, 4, -0.6, 1.0);
    ctx.stroke();
    ctx.restore();
  }

  // Carried Logistical Cargo (Proportional to worker)
  if (opts.cargo === 'stone_block') {
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(pos.x - 4.5, pos.y - 22 - bob, 9, 5.5);
    ctx.strokeStyle = '#574E42';
    ctx.lineWidth = 1;
    ctx.strokeRect(pos.x - 4.5, pos.y - 22 - bob, 9, 5.5);
  } else if (opts.cargo === 'stone_unload') {
    const drop = Math.min(1, (opts.unloadProgress ?? 0) * 1.4) * 7;
    ctx.fillStyle = '#DDD4C3';
    ctx.fillRect(pos.x - 6, pos.y - 14 + drop, 8, 5);
  } else if (opts.cargo === 'wheat_sack') {
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.ellipse(pos.x - 2, pos.y - 17 - bob, 4.5, 3, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (opts.cargo === 'timber_log') {
    ctx.strokeStyle = '#7A522C';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(pos.x - 7, pos.y - 14 - bob);
    ctx.lineTo(pos.x + 7, pos.y - 17 - bob);
    ctx.stroke();
  } else if (opts.cargo === 'spice_crate') {
    ctx.fillStyle = '#B45309';
    ctx.fillRect(pos.x - 4, pos.y - 19 - bob, 8, 5);
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(pos.x - 4, pos.y - 19 - bob, 8, 5);
  } else if (opts.cargo === 'iron_ingot') {
    ctx.fillStyle = '#64748B';
    ctx.fillRect(pos.x - 4, pos.y - 18 - bob, 7, 4);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(pos.x - 4, pos.y - 18 - bob, 7, 4);
  } else if (opts.cargo === 'water_jar') {
    ctx.fillStyle = '#C26D47';
    ctx.beginPath();
    ctx.ellipse(pos.x + 3.2, pos.y - 16 - bob, 2.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (opts.cargo === 'basket') {
    ctx.fillStyle = '#CA8A04';
    ctx.fillRect(pos.x - 5.2, pos.y - 10 - bob, 3.8, 3.5);
  }

  ctx.restore();
}

/**
 * Animated Ox-drawn Stone Cart carrying cut limestone blocks along the road & through Gate.
 */
function drawMovingOxCart(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  loaded: boolean,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const screenDir = dx - dy >= 0 ? 1 : -1;
  const stepBob = now > 0 ? Math.sin(now * 0.012) * 0.8 : 0;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(screenDir, 1);

  // Cart & Ox Shadow
  ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
  ctx.beginPath();
  ctx.ellipse(4, 2, 18, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wooden Cart Bed
  ctx.fillStyle = '#7A5634';
  ctx.fillRect(-14, -10 + stepBob, 18, 7.5);
  if (loaded) {
    ctx.fillStyle = '#CFC6B4';
    ctx.fillRect(-12, -16 + stepBob, 14, 6.5);
    ctx.strokeStyle = '#786D5B';
    ctx.lineWidth = 1;
    ctx.strokeRect(-12, -16 + stepBob, 14, 6.5);
  }

  // Spoked Wheels
  ctx.fillStyle = '#3B2C20';
  ctx.strokeStyle = '#B0895A';
  ctx.lineWidth = 1.4;
  for (const wx of [-9, 0]) {
    ctx.beginPath();
    ctx.arc(wx, -1, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Hitch Shafts
  ctx.strokeStyle = '#6B4C2B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(4, -6 + stepBob);
  ctx.lineTo(10, -6 + stepBob);
  ctx.stroke();

  // Ox pulling cart
  ctx.strokeStyle = '#4A2B16';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(11, -3);
  ctx.lineTo(11, 2);
  ctx.moveTo(19, -3);
  ctx.lineTo(19, 2);
  ctx.stroke();
  ctx.fillStyle = '#6B4226';
  ctx.fillRect(9.5, -10.5 + stepBob, 12, 7.5);
  ctx.fillStyle = '#4A2B16';
  ctx.fillRect(19, -13 + stepBob, 5.5, 6);
  ctx.strokeStyle = '#F3EAD8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(22, -13 + stepBob);
  ctx.lineTo(25, -16.5 + stepBob);
  ctx.moveTo(20.5, -13 + stepBob);
  ctx.lineTo(18.5, -16.5 + stepBob);
  ctx.stroke();

  ctx.restore();
}

/**
 * Worker pushing a wooden wheelbarrow loaded with grain sacks.
 */
function drawWheelbarrowCarrier(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  cargo: 'grain' | null,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const dir = dx - dy >= 0 ? 1 : -1;
  drawIsoPerson(ctx, {
    gx,
    gy,
    tunic: '#854D0E',
    hat: '#FEF08A',
    walking: true,
    now,
  });

  ctx.save();
  ctx.translate(p.x + dir * 7, p.y);
  ctx.scale(dir, 1);
  ctx.fillStyle = '#7A5634';
  ctx.fillRect(-3, -7, 8, 4.5);
  if (cargo === 'grain') {
    ctx.fillStyle = '#EAB308';
    ctx.beginPath();
    ctx.ellipse(1, -8.5, 4, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3B2C20';
  ctx.beginPath();
  ctx.arc(5, -1.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Merchant leading a pack mule laden with market bundles into the courtyard.
 */
function drawPackMuleAndDriver(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  dx: number,
  dy: number,
  loaded: boolean,
  now: number
) {
  const p = gridToIsoLocal(gx, gy);
  const dir = dx - dy >= 0 ? 1 : -1;
  const bob = Math.sin(now * 0.014) * 0.8;

  drawIsoPerson(ctx, {
    gx: gx + (dir > 0 ? 0.35 : -0.35),
    gy,
    tunic: '#B45309',
    hat: '#FFFBEB',
    walking: true,
    now,
  });

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);

  ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 7, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#6B5239';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(-4.5, 1.5);
  ctx.moveTo(4, -5);
  ctx.lineTo(4.5, 1.5);
  ctx.stroke();

  ctx.fillStyle = '#8C6F52';
  ctx.fillRect(-5.5, -10 + bob, 11, 5.5);
  ctx.fillRect(4.5, -13 + bob, 4.5, 4);

  if (loaded) {
    ctx.fillStyle = '#9E2A2B';
    ctx.fillRect(-4, -12.5 + bob, 7.5, 4);
    ctx.fillStyle = '#E0A526';
    ctx.fillRect(-3, -12.5 + bob, 2, 4);
  }
  ctx.restore();
}

/**
 * Animated sentry walking atop the stone curtain wall parapet.
 */
function drawWallParapetGuard(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  elevPx: number,
  now: number
) {
  const pos = gridToIsoLocal(gx, gy);
  const stride = Math.sin(now * 0.012) * 1.8;
  const yBase = pos.y - elevPx;

  ctx.save();
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(pos.x - 1.5, yBase - 4);
  ctx.lineTo(pos.x - 1.5 - stride * 0.5, yBase);
  ctx.moveTo(pos.x + 1.5, yBase - 4);
  ctx.lineTo(pos.x + 1.5 + stride * 0.5, yBase);
  ctx.stroke();

  ctx.fillStyle = VISUAL_PALETTE.playerBanner;
  ctx.fillRect(pos.x - 3, yBase - 11, 6, 7);
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(pos.x, yBase - 13, 2.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(pos.x + 3.2, yBase - 2);
  ctx.lineTo(pos.x + 3.5, yBase - 18);
  ctx.stroke();
  ctx.restore();
}

function drawSimpleIsoUnit(
  ctx: CanvasRenderingContext2D,
  u: UnitEntity,
  gx: number,
  gy: number,
  now: number
) {
  const pos = gridToIsoLocal(gx, gy);
  const isPlayer = u.faction === 'player';
  const moving = Math.hypot(u.vx, u.vy) > 2;
  const bob = moving ? Math.abs(Math.sin(now * 0.016)) * 1.2 : 0;

  ctx.fillStyle = 'rgba(18, 16, 14, 0.35)';
  ctx.beginPath();
  ctx.ellipse(pos.x + 2, pos.y + 2, 5.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isPlayer) {
    if (u.unitClass === 'cavalry') {
      ctx.fillStyle = '#6E4225';
      ctx.fillRect(pos.x - 7, pos.y - 8 - bob, 14, 5.8);
      ctx.fillStyle = '#1E3A8A';
      ctx.fillRect(pos.x - 6, pos.y - 8 - bob, 11, 2.5);
      ctx.fillStyle = VISUAL_PALETTE.playerBanner;
      ctx.fillRect(pos.x - 2.8, pos.y - 15 - bob, 5.6, 7.5);
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 17 - bob, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x + 3.5, pos.y - 8 - bob);
      ctx.lineTo(pos.x + 5.5, pos.y - 23 - bob);
      ctx.stroke();
      ctx.fillStyle = '#D4A359';
      ctx.fillRect(pos.x + 4.8, pos.y - 22 - bob, 5, 3);
      return;
    }

    ctx.fillStyle =
      u.unitClass === 'engineer'
        ? '#B45309'
        : u.unitClass === 'archer'
        ? '#1D4ED8'
        : VISUAL_PALETTE.playerBanner;
    ctx.fillRect(pos.x - 3, pos.y - 11 - bob, 6, 8);

    ctx.fillStyle = u.unitClass === 'archer' ? '#3B7A57' : '#CBD5E1';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 13.5 - bob, 2.8, 0, Math.PI * 2);
    ctx.fill();

    if (u.unitClass === 'spearman') {
      ctx.fillStyle = '#1E3A8A';
      ctx.strokeStyle = '#E0A526';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(pos.x - 3.2, pos.y - 6.5 - bob, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pos.x + 3.2, pos.y - 2);
      ctx.lineTo(pos.x + 3.6, pos.y - 19 - bob);
      ctx.stroke();
    } else if (u.unitClass === 'archer') {
      ctx.strokeStyle = '#A16207';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pos.x + 2.8, pos.y - 8.5 - bob, 4, -1.1, 1.1);
      ctx.stroke();
    }
  } else if (u.unitClass === 'battering_ram') {
    // Wheeled Timber Battering Ram with Sloped Roof & Iron Ram Head
    ctx.fillStyle = '#3B2818';
    for (const wx of [-7, 7]) {
      ctx.beginPath();
      ctx.arc(pos.x + wx, pos.y - 1.5, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#6E4A29';
    ctx.beginPath();
    ctx.moveTo(pos.x - 12, pos.y - 4);
    ctx.lineTo(pos.x + 12, pos.y - 4);
    ctx.lineTo(pos.x + 8, pos.y - 14);
    ctx.lineTo(pos.x - 8, pos.y - 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(pos.x - 15, pos.y - 8, 7, 4.5);
  } else {
    ctx.fillStyle = VISUAL_PALETTE.enemyDanger;
    ctx.fillRect(pos.x - 3.2, pos.y - 11 - bob, 6.4, 8);
    ctx.fillStyle = '#374151';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 13.5 - bob, 2.8, 0, Math.PI * 2);
    ctx.fill();
    if (u.unitClass === 'shieldbearer') {
      ctx.fillStyle = '#7F1D1D';
      ctx.strokeStyle = '#D4A359';
      ctx.lineWidth = 1;
      ctx.fillRect(pos.x - 5.5, pos.y - 10 - bob, 3.5, 7);
      ctx.strokeRect(pos.x - 5.5, pos.y - 10 - bob, 3.5, 7);
    } else if (u.unitClass === 'siege_archer') {
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(pos.x + 2.8, pos.y - 8.5 - bob, 3.8, -1.1, 1.1);
      ctx.stroke();
    }
  }
}

function drawClampedArabicBanner(
  ctx: CanvasRenderingContext2D,
  dpr: number,
  viewW: number,
  viewH: number,
  rawX: number,
  rawY: number,
  text: string,
  borderColor = '#E0A526'
) {
  ctx.save();
  ctx.scale(dpr, dpr);
  const fontSize = viewW < 500 ? 13 : 15;
  ctx.font = `700 ${fontSize}px "IBM Plex Sans Arabic", sans-serif`;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const padX = 18;
  const maxBoxW = Math.max(200, viewW - 24);
  const measuredW = ctx.measureText(text).width + padX * 2;
  const needsWrap = measuredW > maxBoxW;

  let lines = [text];
  if (needsWrap) {
    const words = text.split(' ');
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  const lineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(maxBoxW, lineW + padX * 2);
  const boxH = lines.length > 1 ? 60 : 42;

  const topSafeY = viewW < 768 ? 132 : 90;
  const x = Math.max(12 + boxW * 0.5, Math.min(viewW - 12 - boxW * 0.5, rawX));
  const y = Math.max(topSafeY, Math.min(viewH - 68, rawY));

  ctx.fillStyle = 'rgba(20, 15, 12, 0.96)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - boxW * 0.5, y - boxH * 0.5, boxW, boxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFF8EB';
  if (lines.length === 1) {
    ctx.fillText(lines[0], x, y, boxW - 20);
  } else {
    ctx.fillText(lines[0], x, y - 11, boxW - 20);
    ctx.fillText(lines[1], x, y + 11, boxW - 20);
  }
  ctx.restore();
}
