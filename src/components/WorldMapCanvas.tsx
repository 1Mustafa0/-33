import React, { useEffect, useRef } from 'react';
import type { GameState, Kingdom } from '../types/game';

interface WorldMapCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  onSelectKingdom: (kingdomId: string) => void;
}

const MAP_W = 1000;
const MAP_H = 680;
const CITADEL_X = 500;
const CITADEL_Y = 345;

function computeMapTransform(
  width: number,
  height: number,
  dpr: number,
  cssWidth: number
) {
  const isDesktop = cssWidth >= 768;
  const leftInset = isDesktop ? Math.min(358 * dpr, width * 0.36) : 0;
  const topInset = (isDesktop ? 56 : 74) * dpr;
  const bottomInset = (isDesktop ? 58 : 74) * dpr;
  const availW = Math.max(120, width - leftInset);
  const availH = Math.max(120, height - topInset - bottomInset);
  const scale = Math.min(availW / MAP_W, availH / MAP_H);
  const ox = leftInset + (availW - MAP_W * scale) * 0.5;
  const oy = topInset + (availH - MAP_H * scale) * 0.5;
  return { scale, ox, oy };
}

export const WorldMapCanvas: React.FC<WorldMapCanvasProps> = ({
  stateRef,
  onSelectKingdom,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverKingdomRef = useRef<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const render = (now: number) => {
      const state = stateRef.current;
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

      ctx.save();
      ctx.fillStyle = '#120F0C';
      ctx.fillRect(0, 0, w, h);

      const { scale, ox, oy } = computeMapTransform(w, h, dpr, rect.width);
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);

      drawCartography(ctx, now);

      // Draw curved strategic roads between Citadel and Neighboring Kingdoms
      for (const k of state.kingdoms) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(CITADEL_X, CITADEL_Y);
        const midX = (CITADEL_X + k.mapX) * 0.5;
        const midY = (CITADEL_Y + k.mapY) * 0.5 - 24;
        ctx.quadraticCurveTo(midX, midY, k.mapX, k.mapY);

        // Underlay stone road bed
        ctx.strokeStyle = 'rgba(20, 16, 12, 0.55)';
        ctx.lineWidth = 6;
        ctx.stroke();

        if (k.occupied) {
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
          ctx.lineWidth = 3.2;
        } else if (k.treaties.alliance) {
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
          ctx.lineWidth = 3;
        } else if (k.treaties.trade) {
          ctx.strokeStyle = 'rgba(212, 163, 89, 0.68)';
          ctx.lineWidth = 2.6;
        } else if (k.stance === 'hostile' || k.stance === 'war') {
          ctx.strokeStyle = 'rgba(220, 38, 38, 0.65)';
          ctx.setLineDash([8, 6]);
          ctx.lineWidth = 2.4;
        } else {
          ctx.strokeStyle = 'rgba(214, 196, 166, 0.34)';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 2;
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw active expeditions moving along routes
      for (const exp of state.expeditions) {
        const k = state.kingdoms.find((item) => item.id === exp.kingdomId);
        if (!k) continue;
        const t = exp.direction === 'outbound' ? exp.progress : 1 - exp.progress;
        const midX = (CITADEL_X + k.mapX) * 0.5;
        const midY = (CITADEL_Y + k.mapY) * 0.5 - 24;
        const px =
          (1 - t) * (1 - t) * CITADEL_X + 2 * (1 - t) * t * midX + t * t * k.mapX;
        const py =
          (1 - t) * (1 - t) * CITADEL_Y + 2 * (1 - t) * t * midY + t * t * k.mapY;

        drawExpeditionMarker(ctx, exp, px, py, now);
      }

      // If active campaign is currently engaging at a castle, draw battle clash marker
      if (state.activeCampaign && state.activeCampaign.phase === 'engaging') {
        const targetK = state.kingdoms.find((item) => item.id === state.activeCampaign?.kingdomId);
        if (targetK) {
          drawActiveSiegeRing(ctx, targetK.mapX, targetK.mapY, now);
        }
      }

      // Draw Player Citadel at center
      drawPlayerCitadelNode(ctx, now);

      // Draw Neighboring Kingdoms with detailed architectural castle emblems
      for (const k of state.kingdoms) {
        const isSelected = state.selectedKingdomId === k.id;
        const isHovered = hoverKingdomRef.current === k.id;
        drawKingdomNode(ctx, k, isSelected, isHovered, now);
      }

      // Decorative cartography border & compass rose
      drawMapFrameAndCompass(ctx);

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [stateRef]);

  const toMapCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { scale, ox, oy } = computeMapTransform(rect.width, rect.height, 1, rect.width);
    return {
      x: (clientX - rect.left - ox) / scale,
      y: (clientY - rect.top - oy) / scale,
    };
  };

  const findKingdomAt = (mx: number, my: number): Kingdom | null => {
    for (const k of stateRef.current.kingdoms) {
      if (Math.hypot(mx - k.mapX, my - k.mapY) <= 56) {
        return k;
      }
    }
    return null;
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toMapCoords(e.clientX, e.clientY);
    if (!pt) return;
    const k = findKingdomAt(pt.x, pt.y);
    hoverKingdomRef.current = k ? k.id : null;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = k ? 'pointer' : 'default';
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toMapCoords(e.clientX, e.clientY);
    if (!pt) return;
    const k = findKingdomAt(pt.x, pt.y);
    if (k) {
      onSelectKingdom(k.id);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerMove={handleMove}
      onClick={handleClick}
      className="w-full h-full block select-none"
    />
  );
};

function drawCartography(ctx: CanvasRenderingContext2D, now: number) {
  // Rich dark war-table parchment terrain gradient
  const bg = ctx.createRadialGradient(500, 340, 40, 500, 340, 620);
  bg.addColorStop(0, '#32291F');
  bg.addColorStop(0.55, '#251E16');
  bg.addColorStop(1, '#17130E');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  // Subtle topographic contour rings & latitude/longitude lines
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 100; x < MAP_W; x += 140) {
    ctx.beginPath();
    ctx.moveTo(x, 16);
    ctx.lineTo(x, MAP_H - 16);
    ctx.stroke();
  }
  for (let y = 90; y < MAP_H; y += 125) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(MAP_W - 16, y);
    ctx.stroke();
  }

  // Fertile green valley biome around Green Plains (top-right)
  const fertileGrad = ctx.createRadialGradient(745, 195, 20, 745, 195, 195);
  fertileGrad.addColorStop(0, 'rgba(63, 102, 48, 0.34)');
  fertileGrad.addColorStop(1, 'rgba(63, 102, 48, 0)');
  ctx.fillStyle = fertileGrad;
  ctx.beginPath();
  ctx.arc(745, 195, 195, 0, Math.PI * 2);
  ctx.fill();

  // Volcanic ash biome around Ash Citadel (bottom-left)
  const ashGrad = ctx.createRadialGradient(255, 505, 18, 255, 505, 180);
  ashGrad.addColorStop(0, 'rgba(128, 38, 28, 0.25)');
  ashGrad.addColorStop(1, 'rgba(128, 38, 28, 0)');
  ctx.fillStyle = ashGrad;
  ctx.beginPath();
  ctx.arc(255, 505, 180, 0, Math.PI * 2);
  ctx.fill();

  // Eastern sea coast near Coral Port with layered surf & animated waves
  ctx.fillStyle = 'rgba(24, 68, 86, 0.56)';
  ctx.beginPath();
  ctx.moveTo(865, 14);
  ctx.quadraticCurveTo(805, 210, 855, 410);
  ctx.quadraticCurveTo(885, 550, 775, MAP_H - 14);
  ctx.lineTo(MAP_W - 14, MAP_H - 14);
  ctx.lineTo(MAP_W - 14, 14);
  ctx.closePath();
  ctx.fill();

  // Sandy coastline highlight
  ctx.strokeStyle = 'rgba(222, 188, 128, 0.38)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(865, 14);
  ctx.quadraticCurveTo(805, 210, 855, 410);
  ctx.quadraticCurveTo(885, 550, 775, MAP_H - 14);
  ctx.stroke();

  // Wave shimmer + miniature docked merchant sails near Coral Port
  ctx.strokeStyle = 'rgba(147, 210, 232, 0.26)';
  ctx.lineWidth = 1.4;
  for (const [wx, wy] of [
    [905, 180],
    [895, 320],
    [885, 460],
    [855, 585],
  ]) {
    const shift = Math.sin(now * 0.002 + wy) * 4;
    ctx.beginPath();
    ctx.moveTo(wx - 12 + shift, wy);
    ctx.quadraticCurveTo(wx + shift, wy - 4, wx + 12 + shift, wy);
    ctx.stroke();
  }
  drawTinyShip(ctx, 892, 480);
  drawTinyShip(ctx, 932, 530);

  // Winding river with dark bank and glowing shimmer
  ctx.strokeStyle = 'rgba(18, 46, 62, 0.65)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(645, 16);
  ctx.quadraticCurveTo(690, 220, 610, 390);
  ctx.quadraticCurveTo(560, 520, 645, MAP_H - 16);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(72, 165, 198, 0.42)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(645, 16);
  ctx.quadraticCurveTo(690, 220, 610, 390);
  ctx.quadraticCurveTo(560, 520, 645, MAP_H - 16);
  ctx.stroke();

  // Sculpted Mountain Ranges (Iron Valley north-west & Ash Citadel south-west)
  const mountains: Array<[number, number, number]> = [
    [110, 175, 26],
    [152, 152, 32],
    [195, 165, 24],
    [275, 168, 28],
    [318, 185, 20],
    [125, 475, 26],
    [165, 525, 32],
    [205, 578, 25],
    [325, 558, 22],
    [360, 125, 21],
  ];
  for (const [mx, my, size] of mountains) {
    drawMountainPeak(ctx, mx, my, size);
  }

  // Illustrated Forest Clusters (around Green Plains & western hills)
  const forestCenters: Array<[number, number]> = [
    [690, 130],
    [720, 115],
    [742, 138],
    [835, 245],
    [858, 265],
    [668, 275],
    [390, 250],
    [412, 268],
    [435, 445],
    [458, 462],
  ];
  for (const [fx, fy] of forestCenters) {
    drawMapTreeCluster(ctx, fx, fy);
  }

  // Compass rings centered on Player Citadel
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.11)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(CITADEL_X, CITADEL_Y, 170, 0, Math.PI * 2);
  ctx.arc(CITADEL_X, CITADEL_Y, 315, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawMountainPeak(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  // Light left face
  ctx.fillStyle = '#574C3E';
  ctx.beginPath();
  ctx.moveTo(x - size, y + size * 0.55);
  ctx.lineTo(x, y - size * 0.7);
  ctx.lineTo(x + size * 0.1, y + size * 0.55);
  ctx.closePath();
  ctx.fill();

  // Dark right shadow face
  ctx.fillStyle = '#342D24';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.7);
  ctx.lineTo(x + size, y + size * 0.55);
  ctx.lineTo(x + size * 0.06, y + size * 0.55);
  ctx.closePath();
  ctx.fill();

  // Snow/limestone ridge highlight
  ctx.fillStyle = 'rgba(225, 212, 190, 0.32)';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.28, y - size * 0.34);
  ctx.lineTo(x, y - size * 0.7);
  ctx.lineTo(x + size * 0.24, y - size * 0.36);
  ctx.lineTo(x, y - size * 0.24);
  ctx.closePath();
  ctx.fill();
}

function drawMapTreeCluster(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = 'rgba(18, 16, 14, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 5, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#3B5E2B';
  ctx.beginPath();
  ctx.arc(x - 5, y, 7, 0, Math.PI * 2);
  ctx.arc(x + 5, y + 1, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#557E3B';
  ctx.beginPath();
  ctx.arc(x, y - 4, 7.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawTinyShip(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = '#6E4C2E';
  ctx.beginPath();
  ctx.moveTo(x - 9, y);
  ctx.lineTo(x + 9, y);
  ctx.lineTo(x + 6, y + 5);
  ctx.lineTo(x - 6, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#F3EAD8';
  ctx.beginPath();
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x + 7, y - 2);
  ctx.lineTo(x, y - 2);
  ctx.closePath();
  ctx.fill();
}

function drawPlayerCitadelNode(ctx: CanvasRenderingContext2D, now: number) {
  const pulse = 1 + Math.sin(now * 0.004) * 0.05;
  ctx.save();
  ctx.fillStyle = 'rgba(212, 163, 89, 0.16)';
  ctx.beginPath();
  ctx.arc(CITADEL_X, CITADEL_Y, 44 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Outer bastion ring
  ctx.fillStyle = '#2A221A';
  ctx.strokeStyle = '#D4A359';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(CITADEL_X, CITADEL_Y, 31, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Illustrated Multi-Tower Castle Silhouette
  ctx.fillStyle = '#CFC6B4';
  ctx.fillRect(CITADEL_X - 15, CITADEL_Y - 5, 30, 16);
  ctx.fillStyle = '#EAE2D2';
  ctx.fillRect(CITADEL_X - 8, CITADEL_Y - 14, 16, 25);
  // Battlements
  ctx.fillRect(CITADEL_X - 16, CITADEL_Y - 10, 5, 6);
  ctx.fillRect(CITADEL_X + 11, CITADEL_Y - 10, 5, 6);
  ctx.fillRect(CITADEL_X - 9, CITADEL_Y - 19, 4, 5);
  ctx.fillRect(CITADEL_X - 2, CITADEL_Y - 19, 4, 5);
  ctx.fillRect(CITADEL_X + 5, CITADEL_Y - 19, 4, 5);
  // Gate arch
  ctx.fillStyle = '#5E3B1D';
  ctx.fillRect(CITADEL_X - 4, CITADEL_Y + 3, 8, 8);
  // Royal Blue Pennant
  ctx.strokeStyle = '#FFF8EB';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(CITADEL_X, CITADEL_Y - 19);
  ctx.lineTo(CITADEL_X, CITADEL_Y - 31);
  ctx.stroke();
  ctx.fillStyle = '#1F5AA6';
  ctx.beginPath();
  ctx.moveTo(CITADEL_X, CITADEL_Y - 31);
  ctx.lineTo(CITADEL_X + 12, CITADEL_Y - 27);
  ctx.lineTo(CITADEL_X, CITADEL_Y - 23);
  ctx.closePath();
  ctx.fill();

  // Pill label backing
  ctx.fillStyle = 'rgba(20, 16, 12, 0.85)';
  ctx.fillRect(CITADEL_X - 66, CITADEL_Y + 36, 132, 22);
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(CITADEL_X - 66, CITADEL_Y + 36, 132, 22);

  ctx.font = '700 13px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF3DC';
  ctx.fillText('قلعة الصمود (حصنك)', CITADEL_X, CITADEL_Y + 51);
  ctx.restore();
}

function drawKingdomNode(
  ctx: CanvasRenderingContext2D,
  k: Kingdom,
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
    ctx.fillStyle = k.occupied ? 'rgba(59, 130, 246, 0.2)' : 'rgba(212, 163, 89, 0.18)';
    ctx.beginPath();
    ctx.arc(k.mapX, k.mapY, 47, 0, Math.PI * 2);
    ctx.fill();
  }

  // Medallion base
  ctx.fillStyle = '#1C1713';
  ctx.strokeStyle = isSelected ? '#FBBF24' : ringColor;
  ctx.lineWidth = isSelected ? 3.4 : 2.4;
  ctx.beginPath();
  ctx.arc(k.mapX, k.mapY, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Unique Illustrated Mini-Fortress Silhouette per Kingdom
  drawKingdomFortressEmblem(ctx, k, now);

  // Crisp readable plaque under node
  ctx.fillStyle = 'rgba(18, 15, 12, 0.88)';
  ctx.fillRect(k.mapX - 78, k.mapY + 36, 156, 38);
  ctx.strokeStyle = isSelected ? '#FBBF24' : k.occupied ? '#3B82F6' : 'rgba(212, 163, 89, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(k.mapX - 78, k.mapY + 36, 156, 38);

  ctx.font = '700 13.5px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F5EFE6';
  ctx.fillText(k.name, k.mapX, k.mapY + 51);

  const stanceLabel = k.occupied
    ? `محتلة · خراج يومي`
    : k.treaties.alliance
    ? 'حليف استراتيجي'
    : k.treaties.peace
    ? 'معاهدة سلام'
    : k.stance === 'war'
    ? 'حرب مفتوحة'
    : k.stance === 'hostile'
    ? 'عدائي'
    : 'محايد';

  ctx.font = '600 10.5px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = k.occupied ? '#93C5FD' : ringColor;
  ctx.fillText(
    k.occupied ? `${stanceLabel} (${k.garrisonAssigned ?? 0} حامية)` : `${stanceLabel} · قوة ${k.militaryPower}`,
    k.mapX,
    k.mapY + 67
  );

  ctx.restore();
}

function drawKingdomFortressEmblem(
  ctx: CanvasRenderingContext2D,
  k: Kingdom,
  now: number
) {
  const x = k.mapX;
  const y = k.mapY;
  ctx.fillStyle = '#9C907E';
  ctx.fillRect(x - 14, y - 4, 28, 15);
  ctx.fillStyle = '#CFC6B4';
  ctx.fillRect(x - 16, y - 10, 8, 21);
  ctx.fillRect(x + 8, y - 10, 8, 21);

  if (k.id === 'ash_citadel') {
    // Jagged dark spiked towers & brazier glow
    ctx.fillStyle = '#574E49';
    ctx.fillRect(x - 16, y - 12, 32, 23);
    ctx.fillStyle = k.occupied ? '#3B82F6' : '#F97316';
    const flicker = 3.5 + Math.sin(now * 0.015) * 1.2;
    ctx.beginPath();
    ctx.arc(x - 12, y - 14, flicker, 0, Math.PI * 2);
    ctx.arc(x + 12, y - 14, flicker, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.id === 'coral_port') {
    // Lighthouse tower + turquoise domes
    ctx.fillStyle = '#2A9D8F';
    ctx.beginPath();
    ctx.arc(x, y - 10, 7, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.arc(x + 12, y - 14, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (k.id === 'green_plains') {
    // Twin pointed emerald roofs
    ctx.fillStyle = '#4F9D69';
    ctx.beginPath();
    ctx.moveTo(x - 17, y - 10);
    ctx.lineTo(x - 12, y - 18);
    ctx.lineTo(x - 7, y - 10);
    ctx.moveTo(x + 7, y - 10);
    ctx.lineTo(x + 12, y - 18);
    ctx.lineTo(x + 17, y - 10);
    ctx.fill();
  }

  // Faction banner flying on central keep (switches to royal player blue + gold emblem when occupied)
  ctx.strokeStyle = '#FFF8EB';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y - 22);
  ctx.stroke();
  ctx.fillStyle = k.occupied ? '#1F5AA6' : k.color;
  ctx.fillRect(x, y - 22, 12, 7.5);
  if (k.occupied) {
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(x + 3, y - 20, 4, 3.5);
  }

  // Gate arch
  ctx.fillStyle = '#3B2818';
  ctx.fillRect(x - 4, y + 3, 8, 8);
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
    const pulse = 13 + Math.sin(now * 0.008) * 3;
    ctx.fillStyle = isCampaign ? 'rgba(59, 130, 246, 0.25)' : 'rgba(239, 68, 68, 0.25)';
    ctx.beginPath();
    ctx.arc(px, py, pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px, py, isCampaign ? 9.5 : isRaid ? 8.5 : 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#12100E';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (isCampaign) {
    // Tiny crossed swords glyph on campaign army icon
    ctx.strokeStyle = '#FFF8EB';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px - 4, py + 4);
    ctx.lineTo(px + 4, py - 4);
    ctx.moveTo(px + 4, py + 4);
    ctx.lineTo(px - 4, py - 4);
    ctx.stroke();
  }

  const secsLeft = Math.max(0, Math.ceil((1 - exp.progress) * exp.durationSec));
  ctx.font = '600 10.5px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFF8EB';
  ctx.fillText(`${exp.label} (${secsLeft}ث)`, px, py - 14);
  ctx.restore();
}

function drawActiveSiegeRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  now: number
) {
  ctx.save();
  const r = 38 + Math.sin(now * 0.01) * 4;
  ctx.strokeStyle = '#F97316';
  ctx.lineWidth = 2.8;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '700 11px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FDBA74';
  ctx.fillText('حصار نشط!', x, y - 42);
  ctx.restore();
}

function drawMapFrameAndCompass(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, MAP_W - 20, MAP_H - 20);
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 16, MAP_W - 32, MAP_H - 32);

  // Compass Rose (top right over eastern sea, clear of bottom UI)
  const cx = MAP_W - 56;
  const cy = 62;
  ctx.fillStyle = 'rgba(20, 16, 12, 0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = '#D4A359';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx + 5, cy);
  ctx.lineTo(cx, cy + 18);
  ctx.lineTo(cx - 5, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#F5EFE6';
  ctx.font = '700 10px "Amiri", serif';
  ctx.textAlign = 'center';
  ctx.fillText('ش', cx, cy - 20);
  ctx.fillText('ج', cx, cy + 27);
  ctx.restore();
}
