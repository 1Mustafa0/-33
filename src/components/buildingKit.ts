import { gridToIsoLocal as P } from '../engine/isoGrid';

/**
 * Drawing kit for realistic isometric buildings.
 * Everything is drawn on the 2:1 iso grid used by CastleCanvas. Heights are in screen pixels.
 * Visible faces: 'L' = the +gy face (lower-left on screen), 'R' = the +gx face (lower-right).
 */
export type Ctx = CanvasRenderingContext2D;
export type Pt = { x: number; y: number };
type RGB = [number, number, number];

// ---------------------------------------------------------------- colour helpers
function parse(c: string): RGB {
  const h = c.replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}
export function mix(a: string, b: string, k: number): string {
  const A = parse(a);
  const B = parse(b);
  const t = Math.max(0, Math.min(1, k));
  const r = Math.round(A[0] + (B[0] - A[0]) * t);
  const g = Math.round(A[1] + (B[1] - A[1]) * t);
  const bl = Math.round(A[2] + (B[2] - A[2]) * t);
  return `rgb(${r},${g},${bl})`;
}
// mix() returns rgb(); keep a hex-only variant for chained maths
function toHex(c: string): string {
  if (c.startsWith('#')) return c;
  const m = c.match(/\d+/g);
  if (!m) return '#808080';
  return '#' + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}
export const lighten = (c: string, k: number) => toHex(mix(toHex(c), '#ffffff', k));
export const darken = (c: string, k: number) => toHex(mix(toHex(c), '#000000', k));

/** Deterministic pseudo random in [0,1) so textures never flicker between frames. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(Math.floor(a * 977) | 0, 374761393) ^ Math.imul(Math.floor(b * 977) | 0, 668265263);
  h = Math.imul(h ^ Math.imul(Math.floor(c * 977) | 0, 2147483647), 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// ---------------------------------------------------------------- basic polygon helpers
export function poly(ctx: Ctx, pts: Pt[], fill?: string | CanvasGradient, stroke?: string, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpP = (a: Pt, b: Pt, t: number): Pt => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

export function gp(gx: number, gy: number, h = 0): Pt {
  const p = P(gx, gy);
  return { x: p.x, y: p.y - h };
}

// ---------------------------------------------------------------- boxes
export interface BoxGeom {
  gx: number;
  gy: number;
  sx: number;
  sy: number;
  elev: number;
  top: number;
}
export type Tex = 'ashlar' | 'rubble' | 'plank' | 'plaster' | 'timber' | 'brick' | 'log' | 'none';
export interface BoxOpts {
  elev?: number;
  tex?: Tex;
  rightColor?: string;
  topColor?: string;
  noShadow?: boolean;
  /** stone course height in px */
  course?: number;
  block?: number;
  seed?: number;
  /** darker timber for half-timber frame */
  frame?: string;
  outline?: string;
  noTop?: boolean;
}

export function facePt(b: BoxGeom, face: 'L' | 'R', u: number, v: number): Pt {
  const hx = b.sx / 2;
  const hy = b.sy / 2;
  const x = face === 'L' ? b.gx - hx + b.sx * u : b.gx + hx;
  const y = face === 'L' ? b.gy + hy : b.gy + hy - b.sy * u;
  const p = P(x, y);
  return { x: p.x, y: p.y - v };
}
export function facePoly(b: BoxGeom, face: 'L' | 'R', u0: number, u1: number, v0: number, v1: number): Pt[] {
  return [facePt(b, face, u0, v0), facePt(b, face, u1, v0), facePt(b, face, u1, v1), facePt(b, face, u0, v1)];
}

function fillFace(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', color: string) {
  const q = facePoly(b, face, 0, 1, b.elev, b.top);
  const ys = q.map((p) => p.y);
  const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  g.addColorStop(0, lighten(color, 0.05));
  g.addColorStop(0.7, color);
  g.addColorStop(1, darken(color, 0.16));
  poly(ctx, q, g);
}

function texAshlar(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', o: BoxOpts, rough: boolean) {
  const len = face === 'L' ? b.sx : b.sy;
  const course = o.course ?? (rough ? 7 : 6);
  const block = o.block ?? (rough ? 0.3 : 0.38);
  const rows = Math.max(1, Math.floor((b.top - b.elev) / course));
  const ch = (b.top - b.elev) / rows;
  const seed = (o.seed ?? 1) + (face === 'L' ? 0 : 17);
  ctx.beginPath();
  for (let r = 0; r < rows; r++) {
    const v0 = b.elev + r * ch;
    const v1 = v0 + ch;
    const bw = block * (rough ? 0.7 + hash(seed, r) * 0.7 : 1);
    let x = -((r % 2) * 0.5 * bw);
    let k = 0;
    while (x < len) {
      const w = rough ? block * (0.7 + hash(seed, r, k) * 0.7) : block;
      const u0 = Math.max(0, x / len);
      const u1 = Math.min(1, (x + w) / len);
      if (u1 - u0 > 0.015) {
        const h = hash(seed, r, k + 3);
        const q = facePoly(b, face, u0, u1, v0, v1);
        poly(ctx, q, h > 0.5 ? `rgba(255,248,230,${(h - 0.5) * 0.2})` : `rgba(20,14,8,${(0.5 - h) * 0.22})`);
        ctx.moveTo(q[0].x, q[0].y);
        ctx.lineTo(q[1].x, q[1].y);
        if (x > 0) {
          ctx.moveTo(q[0].x, q[0].y);
          ctx.lineTo(q[3].x, q[3].y);
        }
      }
      x += w;
      k++;
    }
  }
  ctx.strokeStyle = 'rgba(30,22,14,0.30)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

function texPlank(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', o: BoxOpts, color: string) {
  const len = face === 'L' ? b.sx : b.sy;
  const n = Math.max(3, Math.round(len / 0.11));
  const seed = (o.seed ?? 1) + (face === 'L' ? 0 : 29);
  for (let i = 0; i < n; i++) {
    const h = hash(seed, i);
    const q = facePoly(b, face, i / n, (i + 1) / n, b.elev, b.top);
    poly(ctx, q, h > 0.5 ? `rgba(255,236,200,${(h - 0.5) * 0.18})` : `rgba(20,10,0,${(0.5 - h) * 0.26})`);
  }
  ctx.beginPath();
  for (let i = 1; i < n; i++) {
    const a = facePt(b, face, i / n, b.elev);
    const c = facePt(b, face, i / n, b.top);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.strokeStyle = darken(color, 0.38);
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function texLog(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', o: BoxOpts, color: string) {
  const logH = 4.2;
  const rows = Math.max(2, Math.round((b.top - b.elev) / logH));
  const ch = (b.top - b.elev) / rows;
  const seed = (o.seed ?? 1) + (face === 'L' ? 0 : 41);
  for (let r = 0; r < rows; r++) {
    const v0 = b.elev + r * ch;
    const h = hash(seed, r);
    const a0 = facePt(b, face, 0, v0);
    const a1 = facePt(b, face, 1, v0);
    const c0 = facePt(b, face, 0, v0 + ch);
    const c1 = facePt(b, face, 1, v0 + ch);
    poly(ctx, [a0, a1, c1, c0], mix(toHex(color), h > 0.5 ? '#ffffff' : '#000000', 0.05 + Math.abs(h - 0.5) * 0.16));
    // highlight along upper curve, shadow along lower seam
    ctx.strokeStyle = 'rgba(255,235,190,0.28)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(lerpP(a0, c0, 0.78).x, lerpP(a0, c0, 0.78).y);
    ctx.lineTo(lerpP(a1, c1, 0.78).x, lerpP(a1, c1, 0.78).y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(25,12,0,0.55)';
    ctx.beginPath();
    ctx.moveTo(a0.x, a0.y);
    ctx.lineTo(a1.x, a1.y);
    ctx.stroke();
    // log end rings sticking out at the corner
    const e = face === 'L' ? a1 : a0;
    const ec = face === 'L' ? c1 : c0;
    const mid = lerpP(e, ec, 0.5);
    ctx.fillStyle = lighten(color, 0.32);
    ctx.beginPath();
    ctx.ellipse(mid.x, mid.y, 1.7, ch * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,5,0.55)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

function texBrick(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', o: BoxOpts) {
  const len = face === 'L' ? b.sx : b.sy;
  const rows = Math.max(2, Math.floor((b.top - b.elev) / 3));
  const ch = (b.top - b.elev) / rows;
  const bw = 0.16;
  const seed = (o.seed ?? 1) + (face === 'L' ? 0 : 7);
  ctx.beginPath();
  for (let r = 0; r < rows; r++) {
    const v0 = b.elev + r * ch;
    let k = 0;
    for (let x = -((r % 2) * 0.5 * bw); x < len; x += bw) {
      const u0 = Math.max(0, x / len);
      const u1 = Math.min(1, (x + bw) / len);
      if (u1 - u0 > 0.01) {
        const h = hash(seed, r, k);
        poly(ctx, facePoly(b, face, u0, u1, v0, v0 + ch), h > 0.5 ? `rgba(255,200,150,${(h - 0.5) * 0.2})` : `rgba(40,10,0,${(0.5 - h) * 0.25})`);
      }
      k++;
    }
    const a = facePt(b, face, 0, v0);
    const c = facePt(b, face, 1, v0);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.strokeStyle = 'rgba(60,40,28,0.35)';
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

function texPlaster(ctx: Ctx, b: BoxGeom, face: 'L' | 'R', o: BoxOpts, timber: boolean) {
  const seed = (o.seed ?? 1) + (face === 'L' ? 0 : 5);
  // weathering stains climbing from the foot of the wall
  for (let i = 0; i < 6; i++) {
    const u = hash(seed, i) * 0.9;
    const w = 0.08 + hash(seed, i, 1) * 0.12;
    const hh = 3 + hash(seed, i, 2) * 6;
    poly(ctx, facePoly(b, face, u, u + w, b.elev, b.elev + hh), `rgba(70,50,30,${0.05 + hash(seed, i, 3) * 0.07})`);
  }
  if (!timber) return;
  const frame = o.frame ?? '#4a3220';
  const H = b.top - b.elev;
  ctx.strokeStyle = frame;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const line = (u0: number, v0: number, u1: number, v1: number) => {
    const a = facePt(b, face, u0, b.elev + v0);
    const c = facePt(b, face, u1, b.elev + v1);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  };
  line(0, 0.7, 1, 0.7);
  line(0, H, 1, H);
  line(0, H * 0.52, 1, H * 0.52);
  const cols = Math.max(2, Math.round((face === 'L' ? b.sx : b.sy) / 0.55));
  for (let i = 0; i <= cols; i++) line(i / cols, 0, i / cols, H);
  for (let i = 0; i < cols; i++) {
    const a = i / cols;
    const c = (i + 1) / cols;
    if (i % 2 === 0) line(a, H * 0.52, c, H);
    else line(a, H, c, H * 0.52);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
}

export function box(
  ctx: Ctx,
  gx: number,
  gy: number,
  sx: number,
  sy: number,
  top: number,
  base: string,
  o: BoxOpts = {}
): BoxGeom {
  const elev = o.elev ?? 0;
  const b: BoxGeom = { gx, gy, sx, sy, elev, top };
  const n = P(gx - sx / 2, gy - sy / 2);
  const e = P(gx + sx / 2, gy - sy / 2);
  const s = P(gx + sx / 2, gy + sy / 2);
  const w = P(gx - sx / 2, gy + sy / 2);

  if (!o.noShadow && elev <= 0) {
    const dx = top * 0.46;
    const dy = top * 0.23;
    poly(ctx, [e, { x: e.x + dx, y: e.y + dy }, { x: s.x + dx, y: s.y + dy }, { x: w.x + dx, y: w.y + dy }, w, s], 'rgba(18,14,8,0.24)');
  }

  const leftC = base;
  const rightC = o.rightColor ?? darken(base, 0.27);
  fillFace(ctx, b, 'L', leftC);
  fillFace(ctx, b, 'R', rightC);

  const tex = o.tex ?? 'none';
  for (const face of ['L', 'R'] as const) {
    const c = face === 'L' ? leftC : rightC;
    if (tex === 'ashlar') texAshlar(ctx, b, face, o, false);
    else if (tex === 'rubble') texAshlar(ctx, b, face, o, true);
    else if (tex === 'plank') texPlank(ctx, b, face, o, c);
    else if (tex === 'log') texLog(ctx, b, face, o, c);
    else if (tex === 'brick') texBrick(ctx, b, face, o);
    else if (tex === 'plaster') texPlaster(ctx, b, face, o, false);
    else if (tex === 'timber') texPlaster(ctx, b, face, o, true);
  }

  // bright vertical arris on the front corner + soft contact shadow
  const c0 = { x: s.x, y: s.y - elev };
  const c1 = { x: s.x, y: s.y - top };
  ctx.strokeStyle = 'rgba(255,248,230,0.26)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c0.x, c0.y);
  ctx.lineTo(c1.x, c1.y);
  ctx.stroke();

  if (!o.noTop) {
    const topC = o.topColor ?? lighten(base, 0.16);
    poly(ctx, [
      { x: n.x, y: n.y - top },
      { x: e.x, y: e.y - top },
      { x: s.x, y: s.y - top },
      { x: w.x, y: w.y - top },
    ], topC);
    if (tex === 'ashlar' || tex === 'rubble') {
      // flagstone seams on the top
      ctx.strokeStyle = 'rgba(30,22,14,0.18)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      const mid = lerpP({ x: n.x, y: n.y - top }, { x: s.x, y: s.y - top }, 0.5);
      const mw = lerpP({ x: w.x, y: w.y - top }, { x: e.x, y: e.y - top }, 0.5);
      ctx.moveTo(mid.x, mid.y);
      ctx.lineTo(mw.x, mw.y);
      ctx.stroke();
    }
  }
  if (o.outline) {
    ctx.strokeStyle = o.outline;
    ctx.lineWidth = 1.2;
    poly(ctx, [
      { x: w.x, y: w.y - elev },
      { x: s.x, y: s.y - elev },
      { x: e.x, y: e.y - elev },
      { x: e.x, y: e.y - top },
      { x: n.x, y: n.y - top },
      { x: w.x, y: w.y - top },
    ], undefined, o.outline, 1.2);
  }
  return b;
}

// ---------------------------------------------------------------- openings
export function windowOn(
  ctx: Ctx,
  b: BoxGeom,
  face: 'L' | 'R',
  u: number,
  v: number,
  wU: number,
  hPx: number,
  o: { lit?: boolean; shutter?: string; frame?: string; arch?: boolean; barred?: boolean } = {}
) {
  const frame = o.frame ?? '#3a2a1a';
  const outer = facePoly(b, face, u - wU / 2 - 0.012, u + wU / 2 + 0.012, v - 1, v + hPx + 1);
  poly(ctx, outer, frame);
  const q = facePoly(b, face, u - wU / 2, u + wU / 2, v, v + hPx);
  const ys = q.map((p) => p.y);
  const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  if (o.lit) {
    g.addColorStop(0, '#ffe08a');
    g.addColorStop(1, '#f59e0b');
  } else {
    g.addColorStop(0, '#6f8aa0');
    g.addColorStop(1, '#27323d');
  }
  poly(ctx, q, g);
  ctx.strokeStyle = frame;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  const m1 = facePt(b, face, u, v);
  const m2 = facePt(b, face, u, v + hPx);
  const m3 = facePt(b, face, u - wU / 2, v + hPx / 2);
  const m4 = facePt(b, face, u + wU / 2, v + hPx / 2);
  if (o.barred) {
    for (const t of [-0.25, 0, 0.25]) {
      const a = facePt(b, face, u + wU * t, v);
      const c = facePt(b, face, u + wU * t, v + hPx);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
    }
  } else {
    ctx.moveTo(m1.x, m1.y);
    ctx.lineTo(m2.x, m2.y);
    ctx.moveTo(m3.x, m3.y);
    ctx.lineTo(m4.x, m4.y);
  }
  ctx.stroke();
  // sill
  poly(ctx, facePoly(b, face, u - wU / 2 - 0.03, u + wU / 2 + 0.03, v - 1.6, v - 0.2), '#d8d0bf');
  if (o.shutter) {
    poly(ctx, facePoly(b, face, u - wU / 2 - 0.05, u - wU / 2 - 0.004, v, v + hPx), o.shutter, darken(o.shutter, 0.4), 0.5);
    poly(ctx, facePoly(b, face, u + wU / 2 + 0.004, u + wU / 2 + 0.05, v, v + hPx), o.shutter, darken(o.shutter, 0.4), 0.5);
  }
}

export function doorOn(
  ctx: Ctx,
  b: BoxGeom,
  face: 'L' | 'R',
  u: number,
  wU: number,
  hPx: number,
  o: { color?: string; arch?: boolean; frame?: string; step?: boolean; double?: boolean } = {}
) {
  const color = o.color ?? '#4a2f19';
  const frame = o.frame ?? '#cfc5b0';
  const v0 = b.elev;
  const arch = o.arch ?? false;
  const archPx = arch ? wU * 0 + 5 : 0;
  const pts = (grow: number): Pt[] => {
    const out: Pt[] = [facePt(b, face, u - wU / 2 - grow, v0), facePt(b, face, u + wU / 2 + grow, v0)];
    if (arch) {
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const th = (i / steps) * Math.PI;
        const uu = u + (wU / 2 + grow) * Math.cos(th);
        const vv = v0 + hPx - archPx + (archPx + grow * 20) * Math.sin(th);
        out.push(facePt(b, face, uu, vv));
      }
    } else {
      out.push(facePt(b, face, u + wU / 2 + grow, v0 + hPx + grow * 20));
      out.push(facePt(b, face, u - wU / 2 - grow, v0 + hPx + grow * 20));
    }
    return out;
  };
  poly(ctx, pts(0.018), frame);
  const door = pts(0);
  const ys = door.map((p) => p.y);
  const g = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  g.addColorStop(0, lighten(color, 0.08));
  g.addColorStop(1, darken(color, 0.25));
  poly(ctx, door, g);
  // planks + iron straps
  ctx.strokeStyle = 'rgba(15,8,0,0.45)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  const planks = o.double ? 6 : 4;
  for (let i = 1; i < planks; i++) {
    const uu = u - wU / 2 + (wU * i) / planks;
    const a = facePt(b, face, uu, v0);
    const c = facePt(b, face, uu, v0 + hPx - (arch ? archPx * 0.6 : 0));
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.stroke();
  ctx.strokeStyle = '#1f2933';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (const t of [0.28, 0.66]) {
    const a = facePt(b, face, u - wU / 2, v0 + hPx * t);
    const c = facePt(b, face, u + wU / 2, v0 + hPx * t);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.stroke();
  const knob = facePt(b, face, u + wU * 0.28, v0 + hPx * 0.46);
  ctx.fillStyle = '#e0a526';
  ctx.beginPath();
  ctx.arc(knob.x, knob.y, 0.9, 0, Math.PI * 2);
  ctx.fill();
  if (o.step) {
    poly(ctx, facePoly(b, face, u - wU / 2 - 0.05, u + wU / 2 + 0.05, v0 - 2, v0), '#b5ad9b');
  }
}

// ---------------------------------------------------------------- roofs
export type RoofKind = 'tile' | 'slate' | 'shingle' | 'thatch' | 'plank';
export interface RoofMat {
  kind: RoofKind;
  color: string;
  trim?: string;
}

/** Textured quad. A,B along the eave (t=0), D,C along the ridge (t=1); A-D and B-C are the slope edges. */
function roofQuad(ctx: Ctx, A: Pt, B: Pt, C: Pt, D: Pt, mat: RoofMat, seed: number) {
  const g = ctx.createLinearGradient(0, Math.min(A.y, B.y, C.y, D.y), 0, Math.max(A.y, B.y, C.y, D.y));
  g.addColorStop(0, lighten(mat.color, 0.1));
  g.addColorStop(1, darken(mat.color, 0.08));
  poly(ctx, [A, B, C, D], g);
  const slopeLen = Math.hypot((A.x + B.x) / 2 - (C.x + D.x) / 2, (A.y + B.y) / 2 - (C.y + D.y) / 2);
  const eaveLen = Math.hypot(B.x - A.x, B.y - A.y);
  const q = (s: number, t: number): Pt => lerpP(lerpP(A, B, s), lerpP(D, C, s), t);
  const rowH = mat.kind === 'thatch' ? 5 : mat.kind === 'slate' ? 3.4 : mat.kind === 'plank' ? 3 : 3.8;
  const rows = Math.max(3, Math.round(slopeLen / rowH));
  const tileW = mat.kind === 'tile' ? 5 : mat.kind === 'slate' ? 4.4 : mat.kind === 'plank' ? 6 : 4;
  const cols = Math.max(3, Math.round(eaveLen / tileW));

  if (mat.kind === 'thatch') {
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows;
      const t1 = (r + 1) / rows;
      const h = hash(seed, r);
      poly(ctx, [q(0, t0), q(1, t0), q(1, t1), q(0, t1)], h > 0.5 ? `rgba(255,235,160,${0.1 + (h - 0.5) * 0.16})` : `rgba(60,35,5,${0.08 + (0.5 - h) * 0.2})`);
    }
    ctx.lineWidth = 0.6;
    for (let i = 0; i < cols * 3; i++) {
      const s = hash(seed, i, 2);
      const t = hash(seed, i, 3);
      const a = q(s, t);
      const c = q(Math.min(1, s + 0.01), Math.min(1, t + 0.16));
      ctx.strokeStyle = hash(seed, i, 4) > 0.5 ? 'rgba(255,240,170,0.35)' : 'rgba(70,45,10,0.35)';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
    // ragged, thick eave
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    for (let i = 0; i <= cols * 2; i++) {
      const p = lerpP(A, B, i / (cols * 2));
      ctx.lineTo(p.x, p.y + 1 + hash(seed, i, 9) * 2.2);
    }
    ctx.lineTo(B.x, B.y);
    ctx.closePath();
    ctx.fillStyle = darken(mat.color, 0.28);
    ctx.fill();
  } else {
    ctx.beginPath();
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows;
      const t1 = (r + 1) / rows;
      const off = r % 2 === 0 ? 0 : 0.5 / cols;
      for (let c = -1; c < cols; c++) {
        const s0 = Math.max(0, c / cols + off);
        const s1 = Math.min(1, (c + 1) / cols + off);
        if (s1 - s0 < 0.01) continue;
        const h = hash(seed, r, c + 11);
        poly(ctx, [q(s0, t0), q(s1, t0), q(s1, t1), q(s0, t1)], h > 0.5 ? `rgba(255,240,215,${(h - 0.5) * 0.2})` : `rgba(15,8,0,${(0.5 - h) * 0.26})`);
        // joint to the right and shadow line under each course
        ctx.moveTo(q(s1, t0).x, q(s1, t0).y);
        ctx.lineTo(q(s1, t1).x, q(s1, t1).y);
      }
      ctx.moveTo(q(0, t0).x, q(0, t0).y);
      ctx.lineTo(q(1, t0).x, q(1, t0).y);
    }
    ctx.strokeStyle = 'rgba(15,8,0,0.30)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  // eave shadow line + lit rim
  ctx.strokeStyle = 'rgba(15,8,0,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(A.x, A.y);
  ctx.lineTo(B.x, B.y);
  ctx.stroke();
  ctx.strokeStyle = mat.trim ?? lighten(mat.color, 0.28);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(D.x, D.y);
  ctx.lineTo(C.x, C.y);
  ctx.stroke();
}

export interface GableOpts {
  overhang?: number;
  axis?: 'x' | 'y';
  gableTex?: Tex;
  gableColor?: string;
  seed?: number;
  /** Optional round vent / window in the gable end */
  vent?: boolean;
}

/**
 * True gable roof. axis 'x': ridge runs along gx (visible slope = +gy, visible gable end = +gx).
 * axis 'y': ridge runs along gy (visible slope = +gx, visible gable end = +gy).
 */
export function gableRoof(
  ctx: Ctx,
  gx: number,
  gy: number,
  sx: number,
  sy: number,
  baseH: number,
  rise: number,
  mat: RoofMat,
  o: GableOpts = {}
) {
  const ov = o.overhang ?? 0.07;
  const axis = o.axis ?? 'x';
  const seed = o.seed ?? 3;
  const hx = sx / 2 + ov;
  const hy = sy / 2 + ov;
  const top = baseH + rise;
  const wallC = o.gableColor ?? '#d8cdb4';
  if (axis === 'x') {
    // gable end at +gx
    const g0 = gp(gx + sx / 2, gy + sy / 2, baseH);
    const g1 = gp(gx + sx / 2, gy - sy / 2, baseH);
    const g2 = gp(gx + sx / 2, gy, top);
    poly(ctx, [g0, g1, g2], darken(wallC, 0.26));
    if (o.gableTex === 'plank' || o.gableTex === 'timber') {
      ctx.strokeStyle = 'rgba(40,24,10,0.5)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const t of [0.25, 0.5, 0.75]) {
        const a = lerpP(g0, g1, t);
        const c = gp(gx + sx / 2, gy + sy / 2 - sy * t, baseH + rise * (1 - Math.abs(t - 0.5) * 2));
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
      }
      ctx.stroke();
    }
    if (o.vent) {
      const v = gp(gx + sx / 2, gy, baseH + rise * 0.38);
      ctx.fillStyle = '#2a1d12';
      ctx.beginPath();
      ctx.ellipse(v.x, v.y, 2.2, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // south slope (faces +gy)
    const A = gp(gx - hx, gy + hy, baseH - rise * (ov / (sy / 2)) * 0.9);
    const B = gp(gx + hx, gy + hy, baseH - rise * (ov / (sy / 2)) * 0.9);
    const C = gp(gx + hx, gy, top);
    const D = gp(gx - hx, gy, top);
    roofQuad(ctx, A, B, C, D, mat, seed);
    // ridge cap
    ctx.strokeStyle = darken(mat.color, 0.35);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(D.x, D.y);
    ctx.lineTo(C.x, C.y);
    ctx.stroke();
    ctx.strokeStyle = lighten(mat.color, 0.3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(D.x, D.y - 0.8);
    ctx.lineTo(C.x, C.y - 0.8);
    ctx.stroke();
  } else {
    // gable end at +gy (left face)
    const g0 = gp(gx - sx / 2, gy + sy / 2, baseH);
    const g1 = gp(gx + sx / 2, gy + sy / 2, baseH);
    const g2 = gp(gx, gy + sy / 2, top);
    poly(ctx, [g0, g1, g2], wallC);
    if (o.gableTex === 'plank' || o.gableTex === 'timber') {
      ctx.strokeStyle = 'rgba(40,24,10,0.5)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const t of [0.25, 0.5, 0.75]) {
        const a = lerpP(g0, g1, t);
        const c = gp(gx - sx / 2 + sx * t, gy + sy / 2, baseH + rise * (1 - Math.abs(t - 0.5) * 2));
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
      }
      ctx.stroke();
    }
    if (o.vent) {
      const v = gp(gx, gy + sy / 2, baseH + rise * 0.38);
      ctx.fillStyle = '#2a1d12';
      ctx.beginPath();
      ctx.ellipse(v.x, v.y, 2.2, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // +gx slope
    const drop = rise * (ov / (sx / 2)) * 0.9;
    const A = gp(gx + hx, gy + hy, baseH - drop);
    const B = gp(gx + hx, gy - hy, baseH - drop);
    const C = gp(gx, gy - hy, top);
    const D = gp(gx, gy + hy, top);
    roofQuad(ctx, A, B, C, D, mat, seed);
    ctx.strokeStyle = darken(mat.color, 0.35);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(D.x, D.y);
    ctx.lineTo(C.x, C.y);
    ctx.stroke();
    ctx.strokeStyle = lighten(mat.color, 0.3);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(D.x, D.y - 0.8);
    ctx.lineTo(C.x, C.y - 0.8);
    ctx.stroke();
  }
}

/** Pyramid / hip roof (square towers, pavilions). */
export function hipRoof(
  ctx: Ctx,
  gx: number,
  gy: number,
  sx: number,
  sy: number,
  baseH: number,
  rise: number,
  mat: RoofMat,
  seed = 5
) {
  const hx = sx / 2 + 0.06;
  const hy = sy / 2 + 0.06;
  const apex = gp(gx, gy, baseH + rise);
  const W = gp(gx - hx, gy + hy, baseH);
  const S = gp(gx + hx, gy + hy, baseH);
  const E = gp(gx + hx, gy - hy, baseH);
  // left slope (+gy) and right slope (+gx) as degenerate quads (ridge collapsed to the apex)
  roofQuad(ctx, W, S, apex, apex, { ...mat, color: mat.color }, seed);
  roofQuad(ctx, S, E, apex, apex, { ...mat, color: darken(mat.color, 0.22) }, seed + 9);
}

// ---------------------------------------------------------------- small props (screen space)
export function groundPatch(ctx: Ctx, gx: number, gy: number, sx: number, sy: number, color: string, seed = 1, alpha = 1) {
  const pts: Pt[] = [];
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const j = 0.88 + hash(seed, i) * 0.22;
    const lx = Math.cos(a) * (sx / 2) * j;
    const ly = Math.sin(a) * (sy / 2) * j;
    const p = P(gx + lx, gy + ly);
    pts.push(p);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  poly(ctx, pts, color);
  ctx.restore();
}

export function barrel(ctx: Ctx, x: number, y: number, s = 1, color = '#7a4f2a') {
  ctx.fillStyle = 'rgba(15,10,5,0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 1.5 * s, y, 4.6 * s, 1.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(x - 4 * s, 0, x + 4 * s, 0);
  g.addColorStop(0, lighten(color, 0.12));
  g.addColorStop(0.55, color);
  g.addColorStop(1, darken(color, 0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 3.4 * s, y - 0.5 * s);
  ctx.quadraticCurveTo(x - 4.8 * s, y - 5.2 * s, x - 3.4 * s, y - 9.6 * s);
  ctx.lineTo(x + 3.4 * s, y - 9.6 * s);
  ctx.quadraticCurveTo(x + 4.8 * s, y - 5.2 * s, x + 3.4 * s, y - 0.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#27303a';
  ctx.lineWidth = 0.9;
  for (const hy of [2.2, 7.4]) {
    ctx.beginPath();
    ctx.moveTo(x - 4.2 * s, y - hy * s);
    ctx.lineTo(x + 4.2 * s, y - hy * s);
    ctx.stroke();
  }
  ctx.fillStyle = darken(color, 0.2);
  ctx.beginPath();
  ctx.ellipse(x, y - 9.6 * s, 3.4 * s, 1.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function sack(ctx: Ctx, x: number, y: number, color = '#d8c9a2', s = 1) {
  ctx.fillStyle = 'rgba(15,10,5,0.25)';
  ctx.beginPath();
  ctx.ellipse(x + 1, y, 4.2 * s, 1.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(x - 1.5 * s, y - 5 * s, 0.5, x, y - 3 * s, 6 * s);
  g.addColorStop(0, lighten(color, 0.2));
  g.addColorStop(1, darken(color, 0.22));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - 3.6 * s, y);
  ctx.quadraticCurveTo(x - 5.2 * s, y - 5 * s, x - 1.6 * s, y - 7 * s);
  ctx.lineTo(x + 1.6 * s, y - 7 * s);
  ctx.quadraticCurveTo(x + 5.2 * s, y - 5 * s, x + 3.6 * s, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = darken(color, 0.4);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x - 1.8 * s, y - 6.2 * s);
  ctx.lineTo(x + 1.8 * s, y - 6.2 * s);
  ctx.stroke();
}

export function crate(ctx: Ctx, gx: number, gy: number, s = 0.3, h = 7, color = '#9a6c3c') {
  box(ctx, gx, gy, s, s, h, color, { tex: 'plank', noShadow: false });
  // diagonal brace on the right face is implied by plank seams; add a metal corner strap
}

export function plankStack(ctx: Ctx, gx: number, gy: number, sx: number, sy: number, layers: number, color = '#c79a5b') {
  for (let i = 0; i < layers; i++) {
    box(ctx, gx, gy, sx, sy, 2.2 + i * 2.6, i % 2 ? lighten(color, 0.06) : color, { elev: i * 2.6, noShadow: i > 0 });
  }
}

export function hayBale(ctx: Ctx, gx: number, gy: number, s = 0.34) {
  const b = box(ctx, gx, gy, s, s * 0.8, 7, '#d9b24b', { topColor: '#e8c860' });
  ctx.strokeStyle = '#7a5a1f';
  ctx.lineWidth = 0.7;
  for (const face of ['L', 'R'] as const) {
    for (const u of [0.3, 0.7]) {
      const a = facePt(b, face, u, 0);
      const c = facePt(b, face, u, 7);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  }
}

/** Horizontal logs lying along the gx axis, stacked pyramid-wise. */
export function logPile(ctx: Ctx, gx: number, gy: number, len: number, rows: number, dir: 'x' | 'y' = 'x') {
  const r = 2.1;
  for (let row = 0; row < rows; row++) {
    const count = rows - row;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 0.17;
      const cx = dir === 'x' ? gx : gx + off;
      const cy = dir === 'x' ? gy + off : gy;
      const a = gp(dir === 'x' ? cx - len / 2 : cx, dir === 'x' ? cy : cy - len / 2, 2.4 + row * 3.6);
      const c = gp(dir === 'x' ? cx + len / 2 : cx, dir === 'x' ? cy : cy + len / 2, 2.4 + row * 3.6);
      const tone = hash(gx, gy, row * 7 + i);
      ctx.strokeStyle = darken('#8a5a2e', tone * 0.3);
      ctx.lineWidth = r * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,160,0.28)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 0.8);
      ctx.lineTo(c.x, c.y - 0.8);
      ctx.stroke();
      ctx.lineCap = 'butt';
      // end grain facing the viewer
      ctx.fillStyle = '#e1bd84';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 1.7, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,15,0.6)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 0.8, 1.0, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export function fence(ctx: Ctx, g0x: number, g0y: number, g1x: number, g1y: number, posts = 5, h = 6, color = '#7b5430') {
  const a = gp(g0x, g0y);
  const c = gp(g1x, g1y);
  ctx.lineCap = 'round';
  for (const rh of [h * 0.45, h * 0.85]) {
    ctx.strokeStyle = darken(color, 0.1);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - rh);
    ctx.lineTo(c.x, c.y - rh);
    ctx.stroke();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (let i = 0; i < posts; i++) {
    const p = lerpP(a, c, i / (posts - 1));
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - h - 1);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

export function flag(ctx: Ctx, x: number, y: number, poleH: number, color: string, now: number, w = 12) {
  ctx.strokeStyle = '#5a4630';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - poleH);
  ctx.stroke();
  ctx.fillStyle = '#e0a526';
  ctx.beginPath();
  ctx.arc(x, y - poleH - 0.6, 1.4, 0, Math.PI * 2);
  ctx.fill();
  const wave = Math.sin(now * 0.006 + x) * 1.6;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - poleH);
  ctx.quadraticCurveTo(x + w * 0.5, y - poleH + 1 + wave, x + w, y - poleH + 2.5 + wave * 1.3);
  ctx.lineTo(x + w * 0.85, y - poleH + 5 + wave);
  ctx.quadraticCurveTo(x + w * 0.5, y - poleH + 7 + wave * 0.6, x, y - poleH + 7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = darken(color, 0.35);
  ctx.lineWidth = 0.6;
  ctx.stroke();
}

export function smoke(ctx: Ctx, x: number, y: number, now: number, strength = 1, color = '145,138,132') {
  for (let i = 0; i < 5; i++) {
    const cyc = (now * 0.0006 * (0.7 + strength * 0.4) + i * 0.2) % 1;
    ctx.fillStyle = `rgba(${color},${(1 - cyc) * 0.46 * strength})`;
    ctx.beginPath();
    ctx.arc(x + Math.sin(cyc * 5 + i * 1.7) * 3 + cyc * 4, y - cyc * 24, 2 + cyc * 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function chimney(ctx: Ctx, gx: number, gy: number, s: number, fromH: number, toH: number, color = '#8a7d6a') {
  box(ctx, gx, gy, s, s, toH, color, { tex: 'rubble', elev: fromH, noShadow: true, course: 4, block: 0.14 });
  const cap = box(ctx, gx, gy, s + 0.05, s + 0.05, toH + 1.8, darken(color, 0.1), { elev: toH, noShadow: true });
  poly(ctx, [gp(gx - s * 0.3, gy, toH + 1.8), gp(gx, gy - s * 0.3, toH + 1.8), gp(gx + s * 0.3, gy, toH + 1.8), gp(gx, gy + s * 0.3, toH + 1.8)], '#1a130d');
  return cap;
}

/** Dark ground contact shadow + soft ambient halo under a whole building. */
export function contactShadow(ctx: Ctx, gx: number, gy: number, sx: number, sy: number, alpha = 0.22) {
  const c = P(gx, gy);
  ctx.save();
  ctx.fillStyle = `rgba(20,14,8,${alpha})`;
  ctx.translate(c.x + 4, c.y + 2);
  ctx.scale(1, 0.5);
  ctx.beginPath();
  ctx.ellipse(0, 0, (sx + sy) * 0.5 * 32 * 0.8, (sx + sy) * 0.5 * 32 * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
