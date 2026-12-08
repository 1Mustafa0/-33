import React, { useState } from 'react';
import { Coins, Swords } from 'lucide-react';
import {
  MERC_IDS,
  MERC_SPECS,
  MERC_UPKEEP_GOLD_PER_DAY,
  canHireMercenary,
  countMercenaries,
  mercenaryCap,
  type MercId,
} from '../engine/mercenaries';
import { isCivicBuilt } from '../engine/civic';
import type { GameState, ResourceKey } from '../types/game';

const RES: Record<ResourceKey, string> = { food: 'غذاء', wood: 'خشب', stone: 'حجر', iron: 'حديد', gold: 'ذهب' };

interface Props {
  state: GameState;
  onHire: (id: MercId) => { ok: boolean; reason?: string };
}

export const MercenaryPanel: React.FC<Props> = ({ state, onHire }) => {
  const [msg, setMsg] = useState('');
  const built = isCivicBuilt(state, 'mercenary_camp');
  const count = countMercenaries(state);
  const cap = mercenaryCap(state);

  return (
    <div className="rounded-lg border border-[#D4A359]/25 bg-[#14110E] p-3 text-right" dir="rtl">
      <div className="flex items-center justify-between mb-1">
        <span className="flex items-center gap-1.5 text-sm font-bold text-[#F3D28C]">
          <Swords className="w-4 h-4" /> مرتزقة عرب
        </span>
        <span className="text-[11px] text-[#D8CEBE]">
          <strong className="font-num">{count}</strong>/{cap} · أجرة {MERC_UPKEEP_GOLD_PER_DAY} ذهب/يوم لكل مقاتل
        </span>
      </div>
      {!built ? (
        <div className="text-[11px] text-[#9A8F7C]">
          ابنِ «معسكر المرتزقة» من تبويب الرعية (يتطلب الحصن مستوى 2) لتجنّد جنوداً بالذهب فوراً.
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {MERC_IDS.map((id) => {
            const spec = MERC_SPECS[id];
            const check = canHireMercenary(state, id);
            return (
              <div key={id} className="flex items-center justify-between gap-2 rounded-md bg-black/25 px-2 py-1.5">
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-[#F2E8D5]">
                    {spec.name} <span className="text-[10px] text-[#9A8F7C]">· {spec.role}</span>
                  </div>
                  <div className="text-[10px] text-[#B7F0CF]">
                    صحة {spec.hp} · ضرر {spec.damage} · سرعة {spec.speed}
                  </div>
                  <div className="flex gap-x-2 text-[10px] text-[#C8BCA8]">
                    {(Object.entries(spec.cost) as Array<[ResourceKey, number]>).map(([k, n]) => (
                      <span key={k} className={state.resources[k] >= n ? '' : 'text-red-300'}>
                        {RES[k]} <strong className="font-num">{n}</strong>
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!check.ok}
                  title={check.reason}
                  onClick={() => {
                    const r = onHire(id);
                    setMsg(r.ok ? `تم تجنيد ${spec.name}` : r.reason ?? '');
                  }}
                  className="ctl ctl-sm command-btn-crimson disabled:opacity-45 shrink-0"
                >
                  <Coins className="w-3 h-3" /> جنّد
                </button>
              </div>
            );
          })}
          {msg && <div className="text-xs text-[#E2B46C]">{msg}</div>}
        </div>
      )}
    </div>
  );
};
