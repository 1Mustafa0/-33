import type {
  Kingdom,
  ResourceKey,
  WorldBiomeId,
  WorldProductionModifiers,
  WorldResourceId,
  WorldSummary,
} from '../types/game';

export const WORLD_COLS = 64;
export const WORLD_ROWS = 48;
export const CASTLE_INFLUENCE_RADIUS = 9;
/** Player's home + up to 10 rival kingdoms. */
export const MAX_WORLD_CASTLES = 11;

export interface WorldResourceSpec {
  id: WorldResourceId;
  name: string;
  letter: string;
  color: string;
  count: number;
  value: number;
  linkedResource: ResourceKey;
  why: string;
  bonusDesc: string;
  ok: (t: WorldTile) => boolean;
}

export interface WorldTile {
  x: number;
  y: number;
  h: number;
  m: number;
  land: boolean;
  shore: boolean;
  river: boolean;
  dr: number;
  b: WorldBiomeId;
  res: WorldResourceId | null;
  down?: WorldTile;
  f?: number;
}

export interface CastleWealthScore {
  k: Partial<Record<WorldResourceId, number>>;
  total: number;
  water: boolean;
}

export interface WorldCastleSpot {
  t: WorldTile;
  s: CastleWealthScore;
}

export interface GeneratedWorld {
  seed: number;
  tiles: WorldTile[];
  at: (x: number, y: number) => WorldTile | null;
  home: WorldCastleSpot;
  castles: WorldCastleSpot[];
  better: number;
  modifiers: WorldProductionModifiers;
}

export const WORLD_BIOMES: Record<
  WorldBiomeId,
  { name: string; color: string; darkColor: string; lightColor: string }
> = {
  sea: { name: 'بحر أو بحيرة', color: '#2b617d', darkColor: '#1d4961', lightColor: '#3f7f9e' },
  plain: { name: 'سهل', color: '#839f4c', darkColor: '#6f8a3c', lightColor: '#98b45c' },
  forest: { name: 'غابة', color: '#477232', darkColor: '#355923', lightColor: '#5c8c42' },
  hill: { name: 'تلال', color: '#9e8b59', darkColor: '#847245', lightColor: '#b39f6b' },
  mount: { name: 'جبل', color: '#7f7568', darkColor: '#5d554b', lightColor: '#9f9486' },
  desert: { name: 'صحراء', color: '#d0b271', darkColor: '#b99956', lightColor: '#dfc58a' },
};

export const WORLD_RESOURCES: WorldResourceSpec[] = [
  {
    id: 'wheat',
    name: 'قمح',
    letter: 'ق',
    color: '#f2cf4a',
    count: 22,
    value: 3,
    linkedResource: 'food',
    why: 'سهل خصب على بعد مربعين من نهر: مية للري وتربة طميية',
    bonusDesc: '+8% إنتاج مؤن لكل موقع',
    ok: (t) => t.b === 'plain' && t.dr <= 2,
  },
  {
    id: 'fish',
    name: 'سمك',
    letter: 'س',
    color: '#8fe3ff',
    count: 14,
    value: 2,
    linkedResource: 'food',
    why: 'مية ملاصقة للشاطئ: ضحلة وسهلة الصيد',
    bonusDesc: '+7% إنتاج مؤن لكل موقع',
    ok: (t) => t.b === 'sea' && t.shore,
  },
  {
    id: 'wood',
    name: 'خشب',
    letter: 'خ',
    color: '#9be27a',
    count: 28,
    value: 2,
    linkedResource: 'wood',
    why: 'الغابات: بتنمو في الأراضي الرطبة',
    bonusDesc: '+7% إنتاج أخشاب لكل موقع',
    ok: (t) => t.b === 'forest',
  },
  {
    id: 'clay',
    name: 'طين',
    letter: 'ط',
    color: '#e0956a',
    count: 10,
    value: 2,
    linkedResource: 'stone',
    why: 'ضفاف الأنهار: النهر بيرسّب الطين',
    bonusDesc: '+6% أحجار ومواد بناء لكل موقع',
    ok: (t) => t.land && t.b !== 'mount' && t.b !== 'hill' && t.dr === 1,
  },
  {
    id: 'stone',
    name: 'حجر',
    letter: 'ح',
    color: '#d6d0c4',
    count: 16,
    value: 3,
    linkedResource: 'stone',
    why: 'التلال: الصخر قريب من السطح',
    bonusDesc: '+9% قطع أحجار لكل موقع',
    ok: (t) => t.b === 'hill',
  },
  {
    id: 'horse',
    name: 'خيول',
    letter: 'ل',
    color: '#d8a8ff',
    count: 7,
    value: 4,
    linkedResource: 'gold',
    why: 'سهول مفتوحة بعيدة عن الأنهار: مراعي واسعة',
    bonusDesc: 'تخفيض 9% ذهب لتجنيد الفرسان لكل موقع',
    ok: (t) => t.b === 'plain' && t.dr > 3,
  },
  {
    id: 'salt',
    name: 'ملح',
    letter: 'م',
    color: '#ffffff',
    count: 7,
    value: 4,
    linkedResource: 'food',
    why: 'صحراء أو شاطئ جاف: تبخر المية بيسيب الملح',
    bonusDesc: '+5% حفظ مؤن و+8% تجارة ذهب',
    ok: (t) => t.b === 'desert' || (t.land && t.shore && t.m < 0.45),
  },
  {
    id: 'iron',
    name: 'حديد',
    letter: 'د',
    color: '#ff8f7a',
    count: 9,
    value: 5,
    linkedResource: 'iron',
    why: 'الجبال: العروق المعدنية بتظهر في الصخور المرفوعة',
    bonusDesc: 'يتطلب عرق حديد لاستخراج الحديد (+16% لكل موقع، و0 إذا انعدم)',
    ok: (t) => t.b === 'mount',
  },
  {
    id: 'gold',
    name: 'ذهب',
    letter: 'ذ',
    color: '#ffb300',
    count: 3,
    value: 9,
    linkedResource: 'gold',
    why: 'نادر: جبل قريب من مجرى نهر',
    bonusDesc: '+22% عوائد ذهب لكل موقع',
    ok: (t) => t.b === 'mount' && t.dr <= 3,
  },
];

export const WORLD_RESOURCE_BY_ID: Record<WorldResourceId, WorldResourceSpec> =
  Object.fromEntries(WORLD_RESOURCES.map((r) => [r.id, r])) as Record<
    WorldResourceId,
    WorldResourceSpec
  >;

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createValueNoise(rand: () => number, scale = 1): (x: number, y: number) => number {
  const G = Array.from({ length: 4096 }, rand);
  const v = (x: number, y: number) => G[(x & 63) + (y & 63) * 64];
  const f = (t: number) => t * t * (3 - 2 * t);
  const sample = (x: number, y: number) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const a = f(x - i);
    const b = f(y - j);
    return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b;
  };
  return (x: number, y: number) =>
    sample(x / (13 * scale), y / (13 * scale)) * 0.62 +
    sample(x / (6 * scale) + 20, y / (6 * scale) + 9) * 0.27 +
    sample(x / (3 * scale) + 7, y / (3 * scale) + 31) * 0.11;
}

export function computeWorldProductionModifiers(
  k: Partial<Record<WorldResourceId, number>>
): WorldProductionModifiers {
  const wheat = k.wheat ?? 0;
  const fish = k.fish ?? 0;
  const wood = k.wood ?? 0;
  const clay = k.clay ?? 0;
  const stone = k.stone ?? 0;
  const horse = k.horse ?? 0;
  const salt = k.salt ?? 0;
  const iron = k.iron ?? 0;
  const gold = k.gold ?? 0;

  const hasFoodSource = wheat > 0 || fish > 0;
  const hasWoodSource = wood > 0;
  const hasStoneSource = stone > 0 || clay > 0;
  const hasIronSource = iron > 0;

  return {
    food: Number(
      (hasFoodSource ? 1 + Math.min(0.6, wheat * 0.08 + fish * 0.07 + salt * 0.05) : 0).toFixed(2)
    ),
    // Far-off scavenged timber/stone keeps the keep alive; real wealth needs local deposits.
    wood: Number((hasWoodSource ? 1 + Math.min(0.6, wood * 0.07) : 0.25).toFixed(2)),
    stone: Number(
      (hasStoneSource ? 1 + Math.min(0.6, stone * 0.09 + clay * 0.06) : 0.25).toFixed(2)
    ),
    iron: Number((hasIronSource ? 1 + Math.min(0.65, iron * 0.16) : 0).toFixed(2)),
    gold: Number((1 + Math.min(0.75, gold * 0.22 + salt * 0.08)).toFixed(2)),
    cavalryGoldDiscount: Number(Math.min(0.25, horse * 0.09).toFixed(2)),
  };
}

export function generateWorld(seed: number): GeneratedWorld | null {
  const r = mulberry32(seed);
  const nh = createValueNoise(r);
  const nm = createValueNoise(r);
  const nr = createValueNoise(r, 1.5); // ridge lines -> long mountain chains
  const nRange = createValueNoise(r, 2.2); // where mountain ranges are allowed
  const T: WorldTile[] = [];
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const at = (x: number, y: number): WorldTile | null =>
    x >= 0 && y >= 0 && x < WORLD_COLS && y < WORLD_ROWS ? T[y * WORLD_COLS + x] : null;
  const near = (t: WorldTile): WorldTile[] =>
    (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const
    )
      .map(([dx, dy]) => at(t.x + dx, t.y + dy))
      .filter((n): n is WorldTile => n !== null);

  // 1. Elevation: West rises, East slopes down to sea
  for (let y = 0; y < WORLD_ROWS; y++) {
    for (let x = 0; x < WORLD_COLS; x++) {
      const east = x / WORLD_COLS;
      // Mountain chains: thin ridge crests (|2n-1| near 0) inside broad range zones, with soft foothills
      const ridge = 1 - Math.abs(2 * nr(x + 17, y + 53) - 1);
      const rangeMask = smooth(0.46, 0.7, nRange(x + 90, y + 90)) * (1 - east * 0.55);
      const chain = Math.pow(ridge, 7) * rangeMask;
      const foothill = Math.pow(ridge, 2.6) * rangeMask * 0.14;
      T.push({
        x,
        y,
        h: nh(x, y) * 0.78 + chain * 0.75 + foothill + (1 - east) * 0.12 - Math.max(0, east - 0.72) * 1.35,
        m: 0,
        land: true,
        shore: false,
        river: false,
        dr: 99,
        b: 'plain',
        res: null,
      });
    }
  }

  const hs = T.map((t) => t.h).sort((a, b) => a - b);
  const q = (p: number) => hs[Math.floor(p * (hs.length - 1))];
  const sea = q(0.17);
  const hill = q(0.78);
  const mount = q(0.925);

  for (const t of T) t.land = t.h > sea;
  for (const t of T) t.shore = near(t).some((n) => n.land !== t.land);

  // 2. Rivers: priority drainage downhill from mountains to sea
  const open = T.filter((t) => !t.land);
  const seen = new Set<WorldTile>(open);
  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      const fi = open[i].f ?? open[i].h;
      const fk = open[bestIdx].f ?? open[bestIdx].h;
      if (fi < fk) bestIdx = i;
    }
    const c = open.splice(bestIdx, 1)[0];
    for (const n of near(c)) {
      if (!seen.has(n)) {
        seen.add(n);
        n.down = c;
        n.f = Math.max(n.h + r() * 0.015, (c.f ?? c.h) + 0.0001);
        open.push(n);
      }
    }
  }

  const sources = T.filter((t) => t.h > mount && t.x < WORLD_COLS * 0.65)
    .map((t) => [r(), t] as const)
    .sort((a, b) => a[0] - b[0])
    .map((a) => a[1]);

  const usedSources: WorldTile[] = [];
  for (const s of sources) {
    if (usedSources.length >= 6) break;
    if (usedSources.some((u) => Math.hypot(u.x - s.x, u.y - s.y) < 10)) continue;
    usedSources.push(s);
    for (let c: WorldTile | undefined = s; c && c.land; c = c.down) {
      c.river = true;
    }
  }

  // 3. Distance from river BFS -> moisture -> biome
  let wave = T.filter((t) => t.river);
  wave.forEach((t) => {
    t.dr = 0;
  });
  for (let d = 1; d <= 8; d++) {
    const nx: WorldTile[] = [];
    for (const c of wave) {
      for (const n of near(c)) {
        if (n.land && n.dr > d) {
          n.dr = d;
          nx.push(n);
        }
      }
    }
    wave = nx;
  }

  for (const t of T) {
    t.m = nm(t.x + 40, t.y + 40) + Math.max(0, 4 - t.dr) * 0.035;
    t.b = !t.land
      ? 'sea'
      : t.h > mount
      ? 'mount'
      : t.h > hill
      ? 'hill'
      : t.m > 0.57
      ? 'forest'
      : t.m < 0.4 && t.dr > 3
      ? 'desert'
      : 'plain';
  }

  // 4. Resource placement strictly per matching biome
  [...WORLD_RESOURCES].reverse().forEach((R) => {
    const candidates = T.filter((t) => !t.res && !t.river && R.ok(t))
      .map((t) => [r(), t] as const)
      .sort((a, b) => a[0] - b[0]);
    let count = 0;
    const picked: WorldTile[] = [];
    const minDist = R.id === 'wheat' ? 2.5 : 4;
    for (const [, t] of candidates) {
      if (count >= R.count) break;
      if (picked.some((g) => Math.hypot(g.x - t.x, g.y - t.y) < minDist)) continue;
      t.res = R.id;
      picked.push(t);
      count++;
    }
  });

  // 5. Kingdom spots. Only water + food are guaranteed: timber, stone, iron must be found, traded or conquered.
  const around = (c: WorldTile, radius: number) =>
    T.filter((t) => Math.hypot(t.x - c.x, t.y - c.y) <= radius);

  const scoreSpot = (c: WorldTile): CastleWealthScore => {
    const area = around(c, CASTLE_INFLUENCE_RADIUS);
    const k: Partial<Record<WorldResourceId, number>> = {};
    for (const t of area) {
      if (t.res) {
        k[t.res] = (k[t.res] ?? 0) + 1;
      }
    }
    return {
      k,
      total: WORLD_RESOURCES.reduce((sum, spec) => sum + (k[spec.id] ?? 0) * spec.value, 0),
      water: area.some((t) => t.river),
    };
  };

  const spots = T.filter(
    (t) =>
      t.b === 'plain' &&
      !t.res &&
      !t.river &&
      t.x > 3 &&
      t.y > 3 &&
      t.x < WORLD_COLS - 4 &&
      t.y < WORLD_ROWS - 4 &&
      around(t, 2.2).every((n) => n.land && n.b !== 'mount' && !n.river)
  );

  const viable: WorldCastleSpot[] = spots
    .map((t) => ({ t, s: scoreSpot(t) }))
    .filter(({ s }) => s.water && Boolean(s.k.wheat || s.k.fish));

  if (viable.length < 5) return null;

  // Prefer flat, spacious plains for the player's home castle so no river/sea/mountain cuts through the citadel grounds
  const flatHomePool = viable.filter((v) =>
    around(v.t, 3.2).every((n) => n.land && n.b !== 'mount' && !n.river)
  );
  const homePool = flatHomePool.length > 0 ? flatHomePool : viable;
  const home = homePool[Math.floor(r() * homePool.length)];
  const castles: WorldCastleSpot[] = [home];

  const shuffledViable = viable
    .map((v) => [r(), v] as const)
    .sort((a, b) => a[0] - b[0])
    .map((a) => a[1]);

  for (const c of shuffledViable) {
    if (castles.length >= 5) break;
    if (castles.every((o) => Math.hypot(o.t.x - c.t.x, o.t.y - c.t.y) >= 13)) {
      castles.push(c);
    }
  }

  const shuffledSpots = spots
    .map((t) => [r(), t] as const)
    .sort((a, b) => a[0] - b[0])
    .map((a) => a[1]);

  // Core rivals first (wide spacing), then fill the realm with extra kingdoms (tighter spacing)
  for (const c of shuffledSpots) {
    if (castles.length >= 5) break;
    if (castles.every((o) => Math.hypot(o.t.x - c.x, o.t.y - c.y) >= 11)) {
      castles.push({ t: c, s: scoreSpot(c) });
    }
  }
  if (castles.length < 5) return null;

  for (const c of shuffledSpots) {
    if (castles.length >= MAX_WORLD_CASTLES) break;
    if (castles.every((o) => Math.hypot(o.t.x - c.x, o.t.y - c.y) >= 8.5)) {
      castles.push({ t: c, s: scoreSpot(c) });
    }
  }

  const better = homePool.filter((v) => v.s.total < home.s.total).length / homePool.length;
  const modifiers = computeWorldProductionModifiers(home.s.k);

  return {
    seed,
    tiles: T,
    at,
    home,
    castles,
    better,
    modifiers,
  };
}

const WORLD_CACHE = new Map<number, GeneratedWorld>();

export function newWorld(seedInput: number): GeneratedWorld {
  let seed = (Number.isFinite(seedInput) ? Math.floor(seedInput) : 12345) | 0;
  if (seed <= 0) seed = Math.abs(seed) + 101;
  const cached = WORLD_CACHE.get(seed);
  if (cached) return cached;

  let attempt = seed;
  let w: GeneratedWorld | null = null;
  while (!(w = generateWorld(attempt))) {
    attempt = (attempt + 1) | 0;
  }
  if (WORLD_CACHE.size >= 6) {
    const firstKey = WORLD_CACHE.keys().next().value;
    if (firstKey !== undefined) WORLD_CACHE.delete(firstKey);
  }
  WORLD_CACHE.set(w.seed, w);
  WORLD_CACHE.set(seed, w);
  return w;
}

export function createWorldSummary(world: GeneratedWorld): WorldSummary {
  const betterPct = Math.round(world.better * 100);
  const luckGrade =
    world.better > 0.8
      ? 'حظ ممتاز'
      : world.better > 0.55
      ? 'حظ جيد'
      : world.better > 0.25
      ? 'حظ متوسط'
      : 'بداية صعبة';

  const missingKeys = WORLD_RESOURCES.filter((r) => !(world.home.s.k[r.id] ?? 0)).map(
    (r) => r.id
  );

  return {
    seed: world.seed,
    luckGrade,
    betterPct,
    homeCol: world.home.t.x,
    homeRow: world.home.t.y,
    nearbyCounts: { ...world.home.s.k },
    missingKeys,
    wealthScore: world.home.s.total,
    modifiers: world.modifiers,
  };
}

/**
 * Matches the 4 procedural rival castles cleanly to our 4 Kingdoms by terrain affinity
 * and synchronizes their world-map positions onto the 64x48 & 1000x680 coordinate spaces.
 */
export function assignWorldCastlesToKingdoms(
  world: GeneratedWorld,
  kingdoms: Kingdom[]
): Kingdom[] {
  const rivals = world.castles.slice(1);
  if (rivals.length < 4) return kingdoms;

  const remaining = [...rivals];
  const takeBest = (scoreFn: (spot: WorldCastleSpot) => number): WorldCastleSpot => {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const val = scoreFn(remaining[i]);
      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }
    return remaining.splice(bestIdx, 1)[0];
  };

  // Core four rulers pick the castle that matches their terrain (coast, iron hills, farmland, wasteland)
  const spotByKingdomId: Record<string, WorldCastleSpot> = {};
  spotByKingdomId['coral_port'] = takeBest(
    (c) => c.t.x * 0.4 + (c.s.k.fish ?? 0) * 6 + (c.s.k.salt ?? 0) * 3
  );
  spotByKingdomId['iron_valley'] = takeBest(
    (c) => (c.s.k.iron ?? 0) * 8 + (c.s.k.stone ?? 0) * 4 + (c.s.k.gold ?? 0) * 4
  );
  spotByKingdomId['green_plains'] = takeBest(
    (c) => (c.s.k.wheat ?? 0) * 6 + (c.s.k.wood ?? 0) * 4 + (c.s.k.horse ?? 0) * 4
  );
  spotByKingdomId['ash_citadel'] = takeBest(() => 0);

  // Extra kingdoms: match each one's specialty to the richest remaining castle
  const specialtyWeight: Record<string, (c: WorldCastleSpot) => number> = {
    gold: (c) => (c.s.k.gold ?? 0) * 6 + (c.s.k.salt ?? 0) * 3 + (c.s.k.horse ?? 0),
    stone: (c) => (c.s.k.stone ?? 0) * 5 + (c.s.k.clay ?? 0) * 2,
    food: (c) => (c.s.k.wheat ?? 0) * 5 + (c.s.k.fish ?? 0) * 4,
    iron: (c) => (c.s.k.iron ?? 0) * 8,
    wood: (c) => (c.s.k.wood ?? 0) * 5,
  };
  for (const k of kingdoms) {
    if (spotByKingdomId[k.id] || remaining.length === 0) continue;
    spotByKingdomId[k.id] = takeBest(specialtyWeight[k.specialtyKey] ?? (() => 0));
  }

  const padX = 56;
  const padY = 48;
  const innerW = 1000 - padX * 2;
  const innerH = 680 - padY * 2;

  return kingdoms
    .filter((k) => Boolean(spotByKingdomId[k.id]))
    .map((k) => {
      const spot = spotByKingdomId[k.id];
      return {
        ...k,
        worldCol: spot.t.x,
        worldRow: spot.t.y,
        worldNearby: { ...spot.s.k },
        mapX: Math.round(padX + ((spot.t.x + 0.5) / WORLD_COLS) * innerW),
        mapY: Math.round(padY + ((spot.t.y + 0.5) / WORLD_ROWS) * innerH),
      };
    });
}
