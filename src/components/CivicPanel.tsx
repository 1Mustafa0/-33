import React, { useState } from 'react';
import { Heart, Hammer, Lock } from 'lucide-react';
import {
  CIVIC_IDS,
  CIVIC_SPECS,
  TAX_LEVELS,
  ensurePopularity,
  getCivicStatus,
  type CivicId,
} from '../engine/civic';
import type { GameState, ResourceKey } from '../types/game';

const RES: Record<ResourceKey, string> = { food: 'غذاء', wood: 'خشب', stone: 'حجر', iron: 'حديد', gold: 'ذهب' };

interface Props {
  state: GameState;
  onBuildCivic: (id: CivicId) => { ok: boolean; reason?: string };
  onSetTax: (level: number) => void;
}

const STATUS_TEXT: Record<string, string> = {
  built: 'مبني',
  available: 'ابنِ',
  locked_prereq: 'يتطلب مبنى سابق',
  locked_keep: 'يتطلب ترقية الحصن',
  locked_farm: 'ابنِ المزرعة أولاً',
  unaffordable: 'الموارد غير كافية',
};

export const CivicPanel: React.FC<Props> = ({ state, onBuildCivic, onSetTax }) => {
  const [msg, setMsg] = useState('');
  const pop = ensurePopularity(state);
  const v = Math.round(pop.value);
  const mood = v >= 70 ? { t: 'سعيدة', c: '#34D399' } : v >= 40 ? { t: 'راضية', c: '#FBBF24' } : v >= 25 ? { t: 'متذمّرة', c: '#F97316' } : { t: 'غاضبة', c: '#EF4444' };
  const tax = TAX_LEVELS.find((t) => t.level === pop.taxLevel) ?? TAX_LEVELS[2];
  const citizens = state.civilianPopulation ?? 0;
  const goldPerDay = citizens * tax.goldPerCitizen;

  return (
    <div className="flex flex-col gap-3 text-right" dir="rtl">
      {/* Popularity meter */}
      <div className="rounded-lg border border-[#D4A359]/25 bg-[#14110E] p-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="flex items-center gap-1.5 text-sm font-bold text-[#F3D28C]">
            <Heart className="w-4 h-4" style={{ color: mood.c }} /> شعبية الحاكم
          </span>
          <span className="font-num text-lg font-bold" style={{ color: mood.c }}>
            {v} <span className="text-xs">({mood.t})</span>
          </span>
        </div>
        <div className="relative h-2.5 rounded-full bg-black/50 overflow-hidden">
          <div className="h-full transition-all" style={{ width: `${v}%`, background: mood.c }} />
          <div className="absolute top-0 bottom-0 w-px bg-white/50" style={{ left: `${pop.target}%` }} title="الهدف" />
        </div>
        <div className="mt-2 flex flex-col gap-0.5">
          {pop.breakdown.map((r) => (
            <div key={r.label} className="flex justify-between text-[11px] text-[#D8CEBE]">
              <span>{r.label}</span>
              <strong className={`font-num ${r.value >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                {r.value > 0 ? '+' : ''}
                {r.value}
              </strong>
            </div>
          ))}
        </div>
        <div className="mt-2 text-[10px] text-[#9A8F7C]">
          {v >= 70 && 'مواليد أكثر وإنتاج أعلى.'}
          {v < 40 && v >= 25 && 'إنتاج أضعف ومواليد أقل.'}
          {v < 25 && 'الرعية بدأت تهاجر! الإنتاج متراجع.'}
        </div>
      </div>

      {/* Taxes */}
      <div className="rounded-lg border border-[#D4A359]/25 bg-[#14110E] p-3">
        <div className="flex items-center justify-between mb-2 text-sm">
          <span className="font-bold text-[#F3D28C]">الضرائب</span>
          <span className="text-[11px] text-[#D8CEBE]">
            {tax.name} ·{' '}
            <strong className={`font-num ${goldPerDay >= 0 ? 'text-amber-300' : 'text-red-300'}`}>
              {goldPerDay >= 0 ? '+' : ''}
              {goldPerDay.toFixed(1)} ذهب/يوم
            </strong>
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1">
          {TAX_LEVELS.map((t) => (
            <button
              key={t.level}
              type="button"
              onClick={() => onSetTax(t.level)}
              aria-pressed={pop.taxLevel === t.level}
              title={`${t.name}: شعبية ${t.popularity > 0 ? '+' : ''}${t.popularity}`}
              className={`rounded-md px-1 py-1.5 text-[10px] leading-tight border ${
                pop.taxLevel === t.level
                  ? 'border-[#FBBF24] bg-[#FBBF24]/20 text-[#FDE68A]'
                  : 'border-white/10 bg-black/30 text-[#C8BCA8]'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>
      </div>

      {/* Food */}
      <div className="rounded-lg border border-[#D4A359]/25 bg-[#14110E] p-3">
        <div className="text-sm font-bold text-[#F3D28C] mb-1.5">طعام الرعية ({pop.foodTypes.length}/4)</div>
        <div className="flex flex-wrap gap-1.5">
          {['القمح', 'الخبز', 'الفاكهة', 'الألبان'].map((f) => (
            <span
              key={f}
              className={`rounded-full px-2.5 py-0.5 text-[11px] border ${
                pop.foodTypes.includes(f)
                  ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-200'
                  : 'border-white/10 text-white/35'
              }`}
            >
              {f}
            </span>
          ))}
        </div>
        <div className="mt-1.5 text-[10px] text-[#9A8F7C]">كل صنف إضافي يرفع الشعبية +8.</div>
      </div>

      {/* Buildings */}
      <div className="flex flex-col gap-2">
        <div className="text-sm font-bold text-[#F3D28C]">مرافق الرعية</div>
        {CIVIC_IDS.map((id) => {
          const spec = CIVIC_SPECS[id];
          const status = getCivicStatus(state, id);
          return (
            <div key={id} className="rounded-lg border border-white/10 bg-black/25 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[13px] font-semibold text-[#F2E8D5]">
                    {spec.name} <span className="text-[10px] text-[#9A8F7C]">· {spec.chain}</span>
                  </div>
                  <div className="text-[11px] text-[#B7F0CF]">{spec.effectText}</div>
                </div>
                <button
                  type="button"
                  disabled={status !== 'available'}
                  onClick={() => {
                    const r = onBuildCivic(id);
                    setMsg(r.ok ? `تم تشييد ${spec.name}` : r.reason ?? '');
                  }}
                  className="ctl ctl-sm command-btn-crimson disabled:opacity-45 shrink-0"
                >
                  {status === 'built' ? '✓ مبني' : status === 'available' ? <><Hammer className="w-3 h-3" /> ابنِ</> : <><Lock className="w-3 h-3" /> {STATUS_TEXT[status]}</>}
                </button>
              </div>
              {status !== 'built' && (
                <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-[#C8BCA8]">
                  {(Object.entries(spec.cost) as Array<[ResourceKey, number]>).map(([k, n]) => (
                    <span key={k} className={state.resources[k] >= n ? '' : 'text-red-300'}>
                      {RES[k]} <strong className="font-num">{n}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {msg && <div className="text-xs text-[#E2B46C]">{msg}</div>}
      </div>
    </div>
  );
};
