import React, { useMemo, useState } from 'react';
import { X, Hammer } from 'lucide-react';
import type { GameState, ResourceKey, CastleStructure } from '../types/game';
import { getStructureActionCost, canAfford } from '../engine/simulation';
import { BUILDING_SPECS } from '../data/gameData';
import { GAME_BALANCE } from '../config/balance';
import { CIVIC_SPECS, CIVIC_IDS, getCivicStatus, type CivicId } from '../engine/civic';
import { DEFENSE_IDS, DEFENSE_SPECS, getDefenseStatus, type DefenseId } from '../engine/defenses';
import ArtIcon from './ArtIcon';
import { getBuildRequirement, housesAllowedForKeep } from '../engine/castleLevels';

const RES_LABEL: Record<ResourceKey, string> = { food: 'مؤن', wood: 'خشب', stone: 'حجر', iron: 'حديد', gold: 'ذهب' };
const costText = (c: Partial<Record<ResourceKey, number>>) =>
  (Object.keys(c) as ResourceKey[])
    .filter((k) => (c[k] ?? 0) > 0)
    .map((k) => `${c[k]} ${RES_LABEL[k]}`)
    .join(' · ');
const hasRes = (state: GameState, c: Partial<Record<ResourceKey, number>>) =>
  (Object.keys(c) as ResourceKey[]).every((k) => (state.resources[k] ?? 0) >= (c[k] ?? 0));

type Category = 'defense' | 'economy' | 'army' | 'people' | 'defenses';

const CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: 'defense', label: 'التحصين' },
  { id: 'economy', label: 'الاقتصاد' },
  { id: 'army', label: 'الجند والسلاح' },
  { id: 'people', label: 'الرعية' },
  { id: 'defenses', label: 'دفاعات متقدمة' },
];

const ARMY_CIVIC: CivicId[] = ['fletcher', 'poleturner', 'mercenary_camp'];
const PEOPLE_CIVIC = CIVIC_IDS.filter((id) => !ARMY_CIVIC.includes(id));
const ECON_TYPES = ['farm', 'quarry', 'lumber', 'forge', 'market'];

interface Props {
  state: GameState;
  onClose: () => void;
  onBuildStructure: (id: string) => void;
  onBuildHouse: () => void;
  onBuildCivic: (id: CivicId) => { ok: boolean; reason?: string };
  onBuildDefense: (id: DefenseId) => { ok: boolean; reason?: string };
}

interface Card {
  key: string;
  art: string;
  title: string;
  cost: Partial<Record<ResourceKey, number>>;
  status: string;
  tone: 'ok' | 'warn' | 'done' | 'locked';
  disabled: boolean;
  action: () => void;
  actionLabel: string;
}

export const BuildMenu: React.FC<Props> = ({
  state,
  onClose,
  onBuildStructure,
  onBuildHouse,
  onBuildCivic,
  onBuildDefense,
}) => {
  const [cat, setCat] = useState<Category>('defense');
  const [msg, setMsg] = useState('');

  const cards: Card[] = useMemo(() => {
    const out: Card[] = [];
    const structCard = (s: CastleStructure): Card => {
      const cost = getStructureActionCost(s);
      const maxed = s.built && s.level >= s.maxLevel;
      const affordable = canAfford(state.resources, cost);
      const name = BUILDING_SPECS[s.type]?.name ?? s.name;
      const req = getBuildRequirement(state, s);
      return {
        key: s.id,
        art: s.type,
        title: s.built ? `${s.name} · م${s.level}` : s.name,
        cost,
        status: maxed
          ? 'بلغت أقصى مستوى'
          : req
          ? req
          : s.built
          ? `ترقية إلى المستوى ${s.level + 1}`
          : 'لم تُشيَّد بعد',
        tone: maxed ? 'done' : req ? 'locked' : affordable ? 'ok' : 'warn',
        disabled: maxed || !!req || !affordable,
        action: () => {
          onBuildStructure(s.id);
          setMsg(`${name}: تم التنفيذ`);
        },
        actionLabel: maxed ? 'مكتمل' : s.built ? 'ترقية' : 'تشييد',
      };
    };

    if (cat === 'defense') {
      for (const s of state.structures.filter((x) => ['keep', 'wall', 'gate', 'archer_tower', 'mangonel', 'oil_trap'].includes(x.type))) {
        out.push(structCard(s));
      }
    } else if (cat === 'economy') {
      for (const s of state.structures.filter((x) => ECON_TYPES.includes(x.type))) out.push(structCard(s));
    } else if (cat === 'army') {
      for (const s of state.structures.filter((x) => x.type === 'barracks')) out.push(structCard(s));
      for (const id of ARMY_CIVIC) out.push(civicCard(id));
    } else if (cat === 'people') {
      const cost = GAME_BALANCE.demographics.houseBuildCost;
      const houseFull = (state.builtHouses ?? 0) >= (state.maxHouses ?? housesAllowedForKeep(1));
      out.push({
        key: 'house',
        art: 'house',
        title: 'بيت سكني',
        cost,
        status: `${state.builtHouses ?? 0} / ${state.maxHouses ?? housesAllowedForKeep(1)} بيوت`,
        tone: houseFull ? 'locked' : hasRes(state, cost) ? 'ok' : 'warn',
        disabled: houseFull || !hasRes(state, cost),
        action: () => {
          onBuildHouse();
          setMsg('تم طلب بناء بيت جديد');
        },
        actionLabel: 'تشييد',
      });
      for (const id of PEOPLE_CIVIC) out.push(civicCard(id));
    } else {
      for (const id of DEFENSE_IDS) out.push(defenseCard(id));
    }
    return out;

    function civicCard(id: CivicId): Card {
      const spec = CIVIC_SPECS[id];
      const st = getCivicStatus(state, id);
      const labels: Record<string, string> = {
        built: 'مبنٍ ✓',
        available: 'متاح',
        locked_prereq: 'يتطلب مبنى سابقاً',
        locked_keep: `يتطلب الحصن ${spec.keepLevel}`,
        locked_farm: 'يتطلب حقلاً',
        unaffordable: 'الموارد غير كافية',
      };
      return {
        key: `civic_${id}`,
        art: id,
        title: spec.name,
        cost: spec.cost,
        status: labels[st] ?? st,
        tone: st === 'built' ? 'done' : st === 'available' ? 'ok' : st === 'unaffordable' ? 'warn' : 'locked',
        disabled: st !== 'available',
        action: () => {
          const r = onBuildCivic(id);
          setMsg(r.ok ? `تم تشييد ${spec.name}` : r.reason ?? '');
        },
        actionLabel: st === 'built' ? 'مبنى' : 'تشييد',
      };
    }

    function defenseCard(id: DefenseId): Card {
      const spec = DEFENSE_SPECS[id];
      const st = getDefenseStatus(state, id);
      const labels: Record<string, string> = {
        built: 'مبنٍ ✓',
        available: 'متاح',
        locked_prereq: 'يتطلب دفاعاً سابقاً',
        locked_keep: `يتطلب الحصن ${spec.keepLevel}`,
        unaffordable: 'الموارد غير كافية',
      };
      return {
        key: `def_${id}`,
        art: id,
        title: spec.name,
        cost: spec.cost,
        status: labels[st] ?? st,
        tone: st === 'built' ? 'done' : st === 'available' ? 'ok' : st === 'unaffordable' ? 'warn' : 'locked',
        disabled: st !== 'available',
        action: () => {
          const r = onBuildDefense(id);
          setMsg(r.ok ? `تم بناء ${spec.name}` : r.reason ?? '');
        },
        actionLabel: st === 'built' ? 'مبنى' : 'بناء',
      };
    }
  }, [state, cat, onBuildStructure, onBuildHouse, onBuildCivic, onBuildDefense]);

  const toneClass = (t: Card['tone']) =>
    t === 'done' ? 'text-emerald-300' : t === 'ok' ? 'text-[#F3D28C]' : t === 'warn' ? 'text-red-300' : 'text-[#9D907B]';

  return (
    <div
      dir="rtl"
      className="fixed inset-x-0 bottom-0 z-40 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 md:bottom-16 md:w-[min(820px,calc(100%-2rem))] flex flex-col bg-[#14110E]/98 border-t md:border border-[#D4A359]/35 rounded-t-2xl md:rounded-xl shadow-2xl max-h-[62vh] md:max-h-[46vh]"
    >
      <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-[#D4A359]/20">
        <div className="flex items-center gap-2 text-[#FFF8EB] font-display text-base font-bold">
          <Hammer className="w-4 h-4 text-[#E2B46C]" /> قائمة البناء
        </div>
        <button type="button" onClick={onClose} aria-label="إغلاق قائمة البناء" className="p-1.5 text-[#C8BCA8] hover:text-[#FFF8EB]">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="shrink-0 px-3 pt-2 pb-1.5 flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer ${
              cat === c.id
                ? 'bg-[#D4A359] text-[#12100E] border-[#D4A359]'
                : 'bg-[#27221D] text-[#D8CEBE] border-[#D4A359]/25'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="px-3 pb-3 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {cards.filter((c) => !state.structures.some((st) => st.id === c.key && st.built)).map((c) => (
          <div key={c.key} className="min-w-0 rounded-lg border border-[#D4A359]/20 bg-[#1A1612] p-2.5 flex flex-col gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <ArtIcon kind={c.art} size={52} muted={c.tone === 'locked'} className="shrink-0" />
              <div className="min-w-0 flex flex-col gap-1">
                <span className="text-sm font-semibold text-[#FFF8EB] leading-tight break-words">{c.title}</span>
                <span className={`self-start text-[11px] leading-snug px-1.5 py-0.5 rounded bg-black/30 ${toneClass(c.tone)}`}>
                  {c.status}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-[#B6A993] font-num">{costText(c.cost) || 'مجاني'}</div>
            <button
              type="button"
              disabled={c.disabled}
              onClick={c.action}
              className="w-full py-1.5 rounded bg-[#D4A359] hover:bg-[#E2B46C] disabled:opacity-40 text-[#12100E] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
            >
              {c.actionLabel}
            </button>
          </div>
        ))}
        {cards.filter((c) => !state.structures.some((st) => st.id === c.key && st.built)).length === 0 && <div className="text-xs text-[#9D907B] py-4 text-center col-span-full">لا يوجد ما يُبنى هنا.</div>}
      </div>
      {msg && <div className="px-4 pb-2 text-[11px] text-[#9CC7FF]">{msg}</div>}
    </div>
  );
};

