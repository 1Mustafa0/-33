import React, { useState } from 'react';
import { Waves, Hammer } from 'lucide-react';
import { DEFENSE_IDS, DEFENSE_SPECS, getDefenseStatus, type DefenseId } from '../engine/defenses';
import type { GameState, ResourceKey } from '../types/game';

const RES: Record<ResourceKey, string> = { food: 'غذاء', wood: 'خشب', stone: 'حجر', iron: 'حديد', gold: 'ذهب' };

interface Props {
  state: GameState;
  onBuild: (id: DefenseId) => { ok: boolean; reason?: string };
}

export const DefensePanel: React.FC<Props> = ({ state, onBuild }) => {
  const [msg, setMsg] = useState('');
  return (
    <div className="rounded-lg border border-[#60A5FA]/25 bg-[#14110E] p-3 text-right" dir="rtl">
      <div className="flex items-center gap-1.5 text-sm font-bold text-[#9CC7FF] mb-1.5">
        <Waves className="w-4 h-4" /> أعمال دفاعية خارج الأسوار
      </div>
      <div className="flex flex-col gap-1.5">
        {DEFENSE_IDS.map((id) => {
          const spec = DEFENSE_SPECS[id];
          const st = getDefenseStatus(state, id);
          return (
            <div key={id} className="flex items-center justify-between gap-2 rounded-md bg-black/25 px-2 py-1.5">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-[#F2E8D5]">{spec.name}</div>
                <div className="text-[10px] text-[#B7D6F0]">{spec.effectText}</div>
                {st !== 'built' && (
                  <div className="flex gap-x-2 text-[10px] text-[#C8BCA8]">
                    {(Object.entries(spec.cost) as Array<[ResourceKey, number]>).map(([k, n]) => (
                      <span key={k} className={state.resources[k] >= n ? '' : 'text-red-300'}>
                        {RES[k]} <strong className="font-num">{n}</strong>
                      </span>
                    ))}
                    {spec.keepLevel > 1 && <span>الحصن {spec.keepLevel}</span>}
                  </div>
                )}
              </div>
              {st === 'built' ? (
                <span className="text-[11px] text-emerald-300 shrink-0">مبنية ✓</span>
              ) : (
                <button
                  type="button"
                  disabled={st !== 'available'}
                  onClick={() => {
                    const r = onBuild(id);
                    setMsg(r.ok ? `تم بناء ${spec.name}` : r.reason ?? '');
                  }}
                  className="ctl ctl-sm command-btn-dark disabled:opacity-45 shrink-0"
                >
                  <Hammer className="w-3 h-3" /> ابنِ
                </button>
              )}
            </div>
          );
        })}
        {msg && <div className="text-xs text-[#9CC7FF]">{msg}</div>}
      </div>
    </div>
  );
};
