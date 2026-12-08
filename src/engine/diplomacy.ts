import type { GameState, Kingdom, Resources } from '../types/game';
import { computeDefenseRating, stanceFromRelation } from './simulation';

export type Trait = 'greedy' | 'honorable' | 'treacherous' | 'proud' | 'pious' | 'merchant';
export type TreatyKind = 'peace' | 'trade' | 'alliance' | 'military_exchange';

export const TRAIT_INFO: Record<Trait, { name: string; desc: string }> = {
  greedy: { name: 'طمّاع', desc: 'يطلب مقابلاً أكبر لكل اتفاق ويحب الذهب.' },
  honorable: { name: 'شريف', desc: 'يحفظ العهود ويُكرم من يفي بوعده.' },
  treacherous: { name: 'غدّار', desc: 'يقبل التحالف بسهولة وقد ينقضه إن رآك ضعيفاً.' },
  proud: { name: 'متكبّر', desc: 'لا يحترم إلا الأقوياء ويغضب سريعاً من الرفض.' },
  pious: { name: 'تقيّ', desc: 'يقدّر العطاء والإغاثة ويفضّل الغذاء مقابلاً.' },
  merchant: { name: 'تاجر', desc: 'يرحّب بالتجارة ويقدّر المنفعة المتبادلة.' },
};

const TRAITS: Trait[] = ['greedy', 'honorable', 'treacherous', 'proud', 'pious', 'merchant'];

export interface DiploMemory {
  day: number;
  kind: 'gift' | 'treaty' | 'aid' | 'refused_aid' | 'betrayal' | 'tribute_paid' | 'tribute_refused' | 'war_help';
  text: string;
  trust: number;
}

export interface DiploState {
  trait: Trait;
  /** 0..100: how much the king trusts the player. */
  trust: number;
  memory: DiploMemory[];
  lastEventDay: number;
}

export interface DiploOption {
  id: string;
  label: string;
  cost?: Partial<Resources>;
}

export interface DiploEvent {
  id: string;
  day: number;
  expiresDay: number;
  kingdomId: string;
  kind: 'aid_request' | 'tribute_demand' | 'alliance_call' | 'gift' | 'war_news' | 'betrayal' | 'war_end';
  title: string;
  text: string;
  options: DiploOption[];
  /** Info-only events are dismissed with a single "ok". */
  info?: boolean;
  resolved?: boolean;
}

export interface WorldWar {
  a: string;
  b: string;
  startDay: number;
  endDay: number;
}

function hash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function ensureDiplo(k: Kingdom): DiploState {
  if (!k.diplo) {
    k.diplo = { trait: TRAITS[hash(k.id) % TRAITS.length], trust: 50, memory: [], lastEventDay: 0 };
  }
  return k.diplo;
}

export function remember(k: Kingdom, day: number, kind: DiploMemory['kind'], text: string, trust: number): void {
  const d = ensureDiplo(k);
  d.trust = Math.max(0, Math.min(100, d.trust + trust));
  d.memory.unshift({ day, kind, text, trust });
  if (d.memory.length > 8) d.memory.length = 8;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ───────── Offline treaty negotiation ─────────

export type ChanceLabel = 'مرجّح' | 'ممكن' | 'بمقابل' | 'صعب';

export interface ProposalEval {
  score: number;
  decision: 'accepted' | 'rejected' | 'counter_offer';
  label: ChanceLabel;
  demandGold: number;
  demandFood: number;
  relationDelta: number;
  reasons: string[];
}

export function scoreProposal(state: GameState, k: Kingdom, type: TreatyKind): { score: number; reasons: string[] } {
  const d = ensureDiplo(k);
  const reasons: string[] = [];
  const defense = computeDefenseRating(state);
  const strengthGap = clamp((defense - k.militaryPower * 0.6) / 20, -10, 10);
  let score = 0;

  if (type === 'peace') score = k.relation + 25;
  else if (type === 'trade') score = k.relation + 10;
  else if (type === 'alliance') score = k.relation - 45 + (k.treaties.peace ? 10 : -15);
  else score = k.relation - 55 + (k.treaties.alliance ? 15 : 0);

  const trustAdj = (d.trust - 50) * 0.3;
  if (Math.abs(trustAdj) >= 1) reasons.push(`${trustAdj > 0 ? 'ثقة' : 'عدم ثقة'} من الماضي (${trustAdj > 0 ? '+' : ''}${Math.round(trustAdj)})`);
  score += trustAdj;

  if (type === 'peace' || type === 'alliance') {
    score += strengthGap * 0.6;
    if (Math.abs(strengthGap) >= 3) reasons.push(strengthGap > 0 ? 'قوتك الدفاعية تُحترم' : 'يراك ضعيفاً');
  }

  switch (d.trait) {
    case 'honorable': if (type !== 'trade') { score += 5; reasons.push('شريف يقدّر العهود'); } break;
    case 'treacherous': if (type === 'alliance') { score += 8; reasons.push('متحمّس للتحالف (احذر الغدر)'); } break;
    case 'proud': if (strengthGap < 0) { score -= 6; reasons.push('متكبّر لا يحترم الضعفاء'); } break;
    case 'merchant': if (type === 'trade') { score += 10; reasons.push('تاجر يحب الصفقات'); } break;
    case 'pious': if (type === 'peace') { score += 4; reasons.push('تقيّ يميل إلى السلم'); } break;
    default: break;
  }
  if (k.stance === 'war' && type !== 'peace') score -= 20;
  const inWar = (state.worldWars ?? []).some((w) => w.a === k.id || w.b === k.id);
  if (inWar && type === 'alliance') { score -= 10; reasons.push('مشغول بحربه الآن'); }
  if (inWar && type === 'peace') { score += 4; reasons.push('يريد جبهة هادئة لحربه'); }
  if (type === 'trade' && k.treaties.trade) score = -99;
  return { score, reasons };
}

export function evaluateProposal(state: GameState, k: Kingdom, type: TreatyKind): ProposalEval {
  const d = ensureDiplo(k);
  const { score, reasons } = scoreProposal(state, k, type);
  let decision: ProposalEval['decision'];
  if (score >= 0) decision = 'accepted';
  else if (score >= -18) decision = 'counter_offer';
  else decision = 'rejected';
  const label: ChanceLabel = score >= 8 ? 'مرجّح' : score >= 0 ? 'ممكن' : score >= -18 ? 'بمقابل' : 'صعب';

  let demandGold = 0;
  let demandFood = 0;
  if (decision === 'counter_offer') {
    const base = 40 + Math.round(-score * 9) + Math.min(80, state.day * 2);
    const mult = d.trait === 'greedy' ? 1.5 : 1;
    if (d.trait === 'pious') demandFood = Math.round(base * 0.9 * mult);
    else demandGold = Math.round(base * mult);
    if (d.trait !== 'pious' && d.trait !== 'greedy' && k.scarcityKey === 'food') {
      demandFood = Math.round(base * 0.5);
      demandGold = Math.round(base * 0.5);
    }
  }
  const relationDelta = decision === 'accepted' ? 8 : decision === 'counter_offer' ? 2 : d.trait === 'proud' ? -6 : -3;
  return { score, decision, label, demandGold, demandFood, relationDelta, reasons };
}

const TREATY_NAME: Record<TreatyKind, string> = {
  peace: 'معاهدة السلام',
  trade: 'اتفاقية التجارة',
  alliance: 'التحالف',
  military_exchange: 'تبادل الخبرات العسكرية',
};

export function offlineReply(k: Kingdom, type: TreatyKind, ev: ProposalEval): string {
  const t = ensureDiplo(k).trait;
  const n = TREATY_NAME[type];
  if (ev.decision === 'accepted') {
    const m: Record<Trait, string> = {
      greedy: `قبلنا ${n}، فلتكن صفقة رابحة لنا ولكم، وسنراقب الوفاء بها.`,
      honorable: `يشرّفنا أن نبرم ${n}. عهدٌ بيننا لا يُنقض ما دمتم أوفياء.`,
      treacherous: `${n}؟ حسناً... لنوقّع، ولتكن بداية خير بيننا.`,
      proud: `أنتم أهلٌ لهذا. نقبل ${n}، فلا تخيّبوا ظننا.`,
      pious: `بارك الله هذا العهد. نقبل ${n} ونسأل الخير لشعبينا.`,
      merchant: `صفقة طيبة! نقبل ${n}، وتجارتنا ستزدهر بها.`,
    };
    return m[t];
  }
  if (ev.decision === 'counter_offer') {
    const ask = [ev.demandGold ? `${ev.demandGold} ذهب` : '', ev.demandFood ? `${ev.demandFood} مؤن` : ''].filter(Boolean).join(' و');
    const m: Record<Trait, string> = {
      greedy: `${n} لها ثمن يا هذا: ${ask}، ولا تساومني.`,
      honorable: `لا نمانع في ${n}، لكن نحتاج إلى ${ask} دليلاً على جدّيتكم.`,
      treacherous: `قد نقبل ${n}... مقابل ${ask}، وسنرى بعدها.`,
      proud: `${n} لا تُمنح لمن لم يثبت قدره. ${ask}، ثم نتحدث.`,
      pious: `نقبل ${n} إن أعنتم رعيتنا بـ ${ask}.`,
      merchant: `لكل صفقة سعرها: ${ask} وتُختَم ${n}.`,
    };
    return m[t];
  }
  const m: Record<Trait, string> = {
    greedy: `لا نرى في ${n} ربحاً لنا الآن. عودوا حين تكون خزائنكم أغنى.`,
    honorable: `لا يزال بيننا ما يمنع ${n}. أثبتوا حسن نيّتكم أولاً.`,
    treacherous: `${n}؟ ليس الآن. لا أثق بوعودٍ لم أرها تُنفَّذ.`,
    proud: `أتطلبون ${n} وأنتم على هذا الحال؟ اغرُبوا عن وجهي.`,
    pious: `نصلّي أن تلين القلوب، لكن ${n} مرفوضة في الوقت الراهن.`,
    merchant: `لا أرى منفعة كافية في ${n} حالياً. حسّنوا العرض.`,
  };
  return m[t];
}

/** Build the same shape the AI endpoint returns, so the same UI path applies it. */
export function buildOfflineResult(state: GameState, k: Kingdom, type: TreatyKind) {
  const ev = evaluateProposal(state, k, type);
  return {
    reply: offlineReply(k, type, ev),
    relationDelta: ev.relationDelta,
    mood: ev.decision === 'accepted' ? 'cordial' : ev.decision === 'counter_offer' ? 'neutral' : 'suspicious',
    treatyDecision: ev.decision,
    treatyType: type,
    counterDemandGold: ev.demandGold,
    counterDemandFood: ev.demandFood,
    stewardNote: ev.reasons.slice(0, 2).join(' · ') || 'قرار مبني على علاقتكم وقوتكم الحالية.',
  };
}

// ───────── Gifts ─────────

export function giftRelationBoost(k: Kingdom, gold: number, food: number): number {
  const t = ensureDiplo(k).trait;
  let v = gold / 12 + food / 15;
  if (t === 'greedy') v = gold / 8 + food / 25;
  if (t === 'pious') v = gold / 18 + food / 8;
  return Math.max(1, Math.round(v));
}

// ───────── Autonomous events ─────────

export function pendingEvents(state: GameState): DiploEvent[] {
  return (state.diploInbox ?? []).filter((e) => !e.resolved);
}

let evCounter = 0;
const evId = () => `dev_${Date.now().toString(36)}_${evCounter++}`;

function push(state: GameState, ev: Omit<DiploEvent, 'id' | 'day' | 'resolved'>): DiploEvent {
  const full: DiploEvent = { ...ev, id: evId(), day: state.day };
  state.diploInbox = [full, ...(state.diploInbox ?? [])].slice(0, 30);
  return full;
}

function openKingdoms(state: GameState): Kingdom[] {
  return state.kingdoms.filter((k) => !k.occupied);
}

export function stepWorldWars(state: GameState, rng: () => number, log: (t: string) => void): void {
  state.worldWars = state.worldWars ?? [];
  const day = state.day;
  // Finish wars
  for (const w of [...state.worldWars]) {
    if (day < w.endDay) continue;
    state.worldWars = state.worldWars.filter((x) => x !== w);
    const a = state.kingdoms.find((k) => k.id === w.a);
    const b = state.kingdoms.find((k) => k.id === w.b);
    if (!a || !b) continue;
    const [win, lose] = a.militaryPower >= b.militaryPower ? [a, b] : [b, a];
    win.militaryPower = Math.round(win.militaryPower * 1.06);
    lose.militaryPower = Math.max(20, Math.round(lose.militaryPower * 0.88));
    log(`انتهت الحرب بين ${a.name} و${b.name}: انتصر ${win.name} وخسرت ${lose.name} من قوتها.`);
    push(state, {
      expiresDay: day + 4, kingdomId: win.id, kind: 'war_end', info: true,
      title: 'نهاية حرب الممالك', text: `انتصر ${win.name} على ${lose.name}. ازدادت قوة المنتصر وضعفت المهزومة.`,
      options: [{ id: 'ok', label: 'علم' }],
    });
  }
  if (state.worldWars.length >= 2 || rng() > 0.07) return;
  const pool = openKingdoms(state).filter((k) => !state.worldWars!.some((w) => w.a === k.id || w.b === k.id));
  if (pool.length < 2) return;
  const a = pool[Math.floor(rng() * pool.length)];
  const b = pool.filter((k) => k.id !== a.id)[Math.floor(rng() * (pool.length - 1))];
  if (!b) return;
  const dur = 8 + Math.floor(rng() * 7);
  state.worldWars.push({ a: a.id, b: b.id, startDay: day, endDay: day + dur });
  log(`اندلعت حرب بين ${a.name} و${b.name}.`);
  const ally = [a, b].find((k) => k.treaties.alliance);
  if (ally) {
    const foe = ally === a ? b : a;
    push(state, {
      expiresDay: day + 4, kingdomId: ally.id, kind: 'alliance_call',
      title: `${ally.name} تستنجد بك`,
      text: `${ally.rulerName}: «نحارب ${foe.name} ونطلب عون حليفنا بالذهب والمؤن».`,
      options: [
        { id: 'help', label: 'أرسل العون', cost: { gold: 70, food: 40 } },
        { id: 'refuse', label: 'اعتذر' },
      ],
    });
  } else {
    push(state, {
      expiresDay: day + 5, kingdomId: a.id, kind: 'war_news', info: true,
      title: 'أخبار الحرب', text: `اشتعلت الحرب بين ${a.name} و${b.name}. قد يكون ذلك فرصة أو خطراً.`,
      options: [{ id: 'ok', label: 'علم' }],
    });
  }
}

export function stepDiplomacyEvents(state: GameState, rng: () => number, log: (t: string) => void): void {
  for (const k of state.kingdoms) ensureDiplo(k);
  // expire old events
  for (const e of state.diploInbox ?? []) {
    if (!e.resolved && state.day > e.expiresDay) {
      e.resolved = true;
      if (!e.info) {
        const k = state.kingdoms.find((x) => x.id === e.kingdomId);
        if (k) {
          k.relation = clamp(k.relation - 5, -100, 100);
          remember(k, state.day, 'refused_aid', 'تجاهلتم رسالته', -3);
        }
      }
    }
  }
  stepWorldWars(state, rng, log);

  const pending = pendingEvents(state).filter((e) => !e.info).length;
  if (pending >= 3 || rng() > 0.22) return;
  const cands = openKingdoms(state).filter((k) => state.day - ensureDiplo(k).lastEventDay >= 6);
  if (cands.length === 0) return;
  const k = cands[Math.floor(rng() * cands.length)];
  const d = ensureDiplo(k);
  d.lastEventDay = state.day;
  const defense = computeDefenseRating(state);
  const scale = 1 + Math.floor(state.day / 10) * 0.25;

  // Betrayal by a treacherous ally who sees weakness
  if (d.trait === 'treacherous' && k.treaties.alliance && defense < k.militaryPower * 0.5 && rng() < 0.6) {
    k.treaties.alliance = false;
    k.relation = clamp(k.relation - 30, -100, 100);
    k.stance = stanceFromRelation(k.relation, k.stance);
    remember(k, state.day, 'betrayal', 'نقض التحالف لضعفكم', -25);
    log(`غدر ${k.rulerName} (${k.name}) ونقض التحالف لضعف دفاعاتكم!`);
    push(state, {
      expiresDay: state.day + 5, kingdomId: k.id, kind: 'betrayal', info: true,
      title: 'غدر!', text: `${k.name} نقضت التحالف بعد أن رأت ضعف دفاعاتك. قوّ جيشك وأسوارك.`,
      options: [{ id: 'ok', label: 'علم' }],
    });
    return;
  }

  // Free gift from friendly kings
  if (k.relation >= 55 && rng() < 0.5) {
    const gold = Math.round(40 * scale);
    state.resources.gold += gold;
    remember(k, state.day, 'gift', 'أهداكم مالاً', 2);
    log(`أهداك ${k.rulerName} (${k.name}) ${gold} ذهب تعبيراً عن الود.`);
    push(state, {
      expiresDay: state.day + 5, kingdomId: k.id, kind: 'gift', info: true,
      title: 'هدية ملكية', text: `${k.rulerName} أرسل لك ${gold} ذهب تقديراً لصداقتكم.`,
      options: [{ id: 'ok', label: 'شكراً' }],
    });
    return;
  }

  // Tribute demand from stronger hostile kingdoms
  if (!k.treaties.peace && k.militaryPower > defense * 0.9 && k.relation < 5) {
    const gold = Math.round(90 * scale);
    push(state, {
      expiresDay: state.day + 4, kingdomId: k.id, kind: 'tribute_demand',
      title: `${k.name} تطلب جزية`,
      text: `${k.rulerName}: «ادفعوا ${gold} ذهب وإلا جئناكم بجيوشنا».`,
      options: [
        { id: 'pay', label: `ادفع ${gold}`, cost: { gold } },
        { id: 'refuse', label: 'ارفض' },
      ],
    });
    return;
  }

  // Aid request from friendly or neutral kingdoms
  if (k.relation >= -10) {
    const wantsFood = k.scarcityKey === 'food' || d.trait === 'pious';
    const cost: Partial<Resources> = wantsFood ? { food: Math.round(60 * scale) } : { gold: Math.round(60 * scale) };
    push(state, {
      expiresDay: state.day + 5, kingdomId: k.id, kind: 'aid_request',
      title: `${k.name} تطلب عوناً`,
      text: `${k.rulerName}: «نمرّ بضائقة، فهل تمدّون لنا يد العون؟ سنذكر لكم ذلك».`,
      options: [
        { id: 'help', label: 'ساعدهم', cost },
        { id: 'refuse', label: 'اعتذر' },
      ],
    });
  }
}

function canPay(state: GameState, cost?: Partial<Resources>): boolean {
  if (!cost) return true;
  return (Object.entries(cost) as Array<[keyof Resources, number]>).every(([r, n]) => (state.resources[r] ?? 0) >= n);
}

export function resolveDiploEvent(
  state: GameState,
  eventId: string,
  optionId: string,
  log: (t: string) => void,
): { ok: boolean; reason?: string } {
  const e = (state.diploInbox ?? []).find((x) => x.id === eventId);
  if (!e || e.resolved) return { ok: false, reason: 'الرسالة لم تعد قائمة' };
  const k = state.kingdoms.find((x) => x.id === e.kingdomId);
  if (!k) return { ok: false, reason: 'مملكة غير معروفة' };
  const opt = e.options.find((o) => o.id === optionId);
  if (!opt) return { ok: false, reason: 'خيار غير معروف' };
  if (!canPay(state, opt.cost)) return { ok: false, reason: 'الموارد غير كافية' };
  const d = ensureDiplo(k);

  if (e.info || optionId === 'ok') {
    e.resolved = true;
    return { ok: true };
  }
  if (opt.cost) {
    for (const [r, n] of Object.entries(opt.cost) as Array<[keyof Resources, number]>) state.resources[r] -= n;
  }
  e.resolved = true;
  const touchy = d.trait === 'proud' || d.trait === 'honorable';

  if (e.kind === 'aid_request') {
    if (optionId === 'help') {
      const bonus = d.trait === 'pious' ? 4 : 0;
      k.relation = clamp(k.relation + 12 + bonus, -100, 100);
      remember(k, state.day, 'aid', 'أعنتموه في ضائقته', 10);
      log(`أمددتم ${k.name} بالعون وتحسنت العلاقات.`);
    } else {
      k.relation = clamp(k.relation - (touchy ? 10 : 6), -100, 100);
      remember(k, state.day, 'refused_aid', 'رفضتم عونه', -8);
    }
  } else if (e.kind === 'alliance_call') {
    if (optionId === 'help') {
      k.relation = clamp(k.relation + 15, -100, 100);
      remember(k, state.day, 'war_help', 'نصرتموه في حربه', 12);
      log(`نصرتم حليفكم ${k.name} في حربه.`);
    } else {
      k.relation = clamp(k.relation - 12, -100, 100);
      remember(k, state.day, 'refused_aid', 'خذلتموه في الحرب', -12);
      if (d.trait === 'treacherous' || d.trust < 25) k.treaties.alliance = false;
    }
  } else if (e.kind === 'tribute_demand') {
    if (optionId === 'pay') {
      k.relation = clamp(k.relation + 6, -100, 100);
      remember(k, state.day, 'tribute_paid', 'دفعتم الجزية', 2);
      k.raidTimer += 90;
      log(`دفعتم جزية إلى ${k.name} وتأجّل الخطر.`);
    } else {
      k.relation = clamp(k.relation - 12, -100, 100);
      remember(k, state.day, 'tribute_refused', 'رفضتم دفع الجزية', -6);
      k.raidTimer = Math.max(15, Math.round(k.raidTimer * 0.55));
      log(`رفضتم جزية ${k.name}؛ توقعوا هجوماً قريباً.`);
    }
  }
  k.stance = stanceFromRelation(k.relation, k.stance);
  return { ok: true };
}
