import React, { useMemo, useState } from 'react';
import {
  Axe,
  Castle,
  Check,
  Coins,
  Crosshair,
  Crown,
  Drum,
  FlaskConical,
  Flame,
  Hammer,
  Landmark,
  Lock,
  Pickaxe,
  Settings,
  Shield,
  Sprout,
  Sword,
  Target,
  Tent,
  Wheat,
  X,
} from 'lucide-react';
import {
  TECH_BRANCHES,
  TECH_EFFECT_LABELS,
  TECH_NODES,
  type TechBranch,
  type TechEffectKey,
  type TechNode,
} from '../data/techTree';
import { getKeepLevel, hasNeededBuilding, getTechBonuses, getTechStatus, type TechStatus } from '../engine/tech';
import type { GameState, ResourceKey } from '../types/game';

const ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  wheat: Wheat, axe: Axe, sprout: Sprout, pickaxe: Pickaxe, coins: Coins, flame: Flame, crown: Crown,
  drum: Drum, sword: Sword, tent: Tent, bow: Crosshair, shield: Shield, target: Target, hammer: Hammer,
  tower: Landmark, gear: Settings, flask: FlaskConical, castle: Castle,
};

const RES_LABEL: Record<ResourceKey, string> = {
  food: 'غذاء', wood: 'خشب', stone: 'حجر', iron: 'حديد', gold: 'ذهب',
};

const BOX_W = 450;
const ROW_H = 150;
const BOX_H = ROW_H * 4;
const nodeCenter = (n: TechNode) => ({ x: n.col * 150 + 75, y: (n.tier - 1) * ROW_H + 62 });

interface Props {
  state: GameState;
  onStartResearch: (id: string) => { ok: boolean; reason?: string };
  onClose: () => void;
}

export function TechTreeModal({ state, onStartResearch, onClose }: Props) {
  const [selectedId, setSelectedId] = useState<string>('eco_plow');
  const [message, setMessage] = useState<string>('');
  const keepLevel = getKeepLevel(state);
  const research = state.research ?? { done: [], active: null };
  const bonuses = getTechBonuses(state);
  const selected = TECH_NODES.find((n) => n.id === selectedId) ?? TECH_NODES[0];
  const selectedStatus = getTechStatus(state, selected);
  const activeNode = research.active ? TECH_NODES.find((n) => n.id === research.active!.id) : null;

  const byBranch = useMemo(() => {
    const m: Record<TechBranch, TechNode[]> = { economy: [], military: [], defense: [] };
    for (const n of TECH_NODES) m[n.branch].push(n);
    return m;
  }, []);

  const activeBonusRows = (Object.keys(bonuses) as TechEffectKey[]).filter((k) => bonuses[k] > 0);

  const statusStyle = (status: TechStatus, color: string): React.CSSProperties => {
    switch (status) {
      case 'done':
        return { borderColor: color, background: `${color}26`, boxShadow: `0 0 14px ${color}55` };
      case 'active':
        return { borderColor: '#FBBF24', background: 'rgba(251,191,36,0.14)', boxShadow: '0 0 16px rgba(251,191,36,0.5)' };
      case 'available':
        return { borderColor: `${color}cc`, background: 'rgba(28,22,16,0.92)' };
      case 'unaffordable':
        return { borderColor: `${color}66`, background: 'rgba(28,22,16,0.92)' };
      default:
        return { borderColor: 'rgba(120,108,90,0.4)', background: 'rgba(20,16,12,0.85)', opacity: 0.62 };
    }
  };

  const start = () => {
    const r = onStartResearch(selected.id);
    setMessage(r.ok ? `بدأ البحث في «${selected.name}»` : r.reason ?? 'تعذر بدء البحث');
  };

  const reasonText: Record<TechStatus, string> = {
    done: 'تم البحث',
    active: 'جارٍ البحث…',
    available: 'ابدأ البحث',
    unaffordable: 'الموارد غير كافية',
    locked_prereq: 'أنهِ التقنيات السابقة أولاً',
    locked_tier: `تتطلب الحصن مستوى ${selected.tier}`,
    locked_building: `ابنِ ${selected.needs?.label ?? 'المبنى المطلوب'} أولاً`,
  };

  return (
    <div
      className="absolute inset-0 z-50 flex items-stretch justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
      dir="rtl"
      role="dialog"
      aria-label="شجرة التكنولوجيا"
    >
      <div className="relative flex flex-col w-full max-w-6xl rounded-2xl border border-[#D4A359]/40 bg-[#14100c] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-[#D4A359]/25 bg-gradient-to-l from-[#2a2015] to-[#1a140d]">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#E2B46C]" />
            <h2 className="text-lg font-bold text-[#F3D28C]">شجرة التكنولوجيا</h2>
          </div>
          <span className="text-xs text-[#C8BCA8]">
            مستوى الحصن <strong className="font-num text-[#F3D28C]">{keepLevel}</strong> · مكتمل{' '}
            <strong className="font-num text-[#F3D28C]">
              {research.done.length}/{TECH_NODES.length}
            </strong>
          </span>
          <div className="flex-1 min-w-[180px]">
            {activeNode && research.active ? (
              <div>
                <div className="flex justify-between text-[11px] text-[#E8DCC6] mb-1">
                  <span>يُبحث الآن: {activeNode.name}</span>
                  <span className="font-num">{Math.ceil(research.active.remainingSec)}ث</span>
                </div>
                <div className="h-2 rounded-full bg-black/50 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-[#FBBF24] to-[#F59E0B] transition-all"
                    style={{
                      width: `${Math.min(100, (1 - research.active.remainingSec / research.active.totalSec) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <span className="text-[11px] text-[#9A8F7C]">لا يوجد بحث جارٍ — اختر تقنية وابدأ</span>
            )}
          </div>
          <button type="button" onClick={onClose} className="ctl command-btn-dark px-2 py-1.5 rounded-lg" aria-label="إغلاق">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          {/* Tree */}
          <div className="flex-1 min-h-0 overflow-auto p-3 grid grid-cols-1 md:grid-cols-3 gap-3 content-start">
            {(Object.keys(TECH_BRANCHES) as TechBranch[]).map((b) => {
              const br = TECH_BRANCHES[b];
              const nodes = byBranch[b];
              return (
                <section key={b} className="rounded-xl border border-white/10 bg-black/25 p-2">
                  <header className="flex items-baseline justify-between px-1 pb-1">
                    <h3 className="font-bold" style={{ color: br.color }}>{br.name}</h3>
                    <span className="text-[10px] text-[#9A8F7C]">{br.blurb}</span>
                  </header>
                  <div className="relative w-full" style={{ aspectRatio: `${BOX_W} / ${BOX_H}` }}>
                    {/* tier bands */}
                    {[1, 2, 3, 4].map((t) => (
                      <div
                        key={t}
                        className="absolute inset-x-0 border-t border-dashed border-white/10 text-[9px] text-white/30 px-1"
                        style={{ top: `${((t - 1) * ROW_H) / BOX_H * 100}%` }}
                      >
                        المستوى {t}
                      </div>
                    ))}
                    <svg viewBox={`0 0 ${BOX_W} ${BOX_H}`} className="absolute inset-0 w-full h-full pointer-events-none">
                      {nodes.flatMap((n) =>
                        n.requires
                          .map((q) => nodes.find((x) => x.id === q))
                          .filter((p): p is TechNode => Boolean(p))
                          .map((p) => {
                            const a = nodeCenter(p);
                            const c = nodeCenter(n);
                            const done = research.done.includes(p.id);
                            const midY = (a.y + c.y) / 2;
                            return (
                              <path
                                key={`${p.id}-${n.id}`}
                                d={`M ${a.x} ${a.y + 40} C ${a.x} ${midY + 20}, ${c.x} ${midY - 20}, ${c.x} ${c.y - 40}`}
                                fill="none"
                                stroke={done ? br.color : 'rgba(150,138,118,0.35)'}
                                strokeWidth={done ? 3 : 2}
                                strokeDasharray={done ? undefined : '5 5'}
                              />
                            );
                          })
                      )}
                    </svg>
                    {nodes.map((n) => {
                      const c = nodeCenter(n);
                      const status = getTechStatus(state, n);
                      const Icon = ICONS[n.icon] ?? Settings;
                      const isSel = n.id === selectedId;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => { setSelectedId(n.id); setMessage(''); }}
                          className="absolute flex flex-col items-center justify-center gap-1 rounded-xl border-2 px-1 text-center transition-transform hover:scale-[1.04]"
                          style={{
                            left: `${((c.x - 64) / BOX_W) * 100}%`,
                            top: `${((c.y - 44) / BOX_H) * 100}%`,
                            width: `${(128 / BOX_W) * 100}%`,
                            height: `${(88 / BOX_H) * 100}%`,
                            outline: isSel ? '2px solid #FFF8EB' : 'none',
                            outlineOffset: 2,
                            ...statusStyle(status, br.color),
                          }}
                        >
                          <span className="relative">
                            <Icon className="w-6 h-6" style={{ color: status === 'done' ? br.color : '#E8DCC6' }} />
                            {status === 'done' && <Check className="absolute -top-1 -left-2 w-3.5 h-3.5 text-emerald-300" />}
                            {(status === 'locked_prereq' || status === 'locked_tier' || status === 'locked_building') && (
                              <Lock className="absolute -top-1 -left-2 w-3 h-3 text-white/60" />
                            )}
                          </span>
                          <span className="text-[11px] leading-tight font-semibold text-[#F2E8D5]">{n.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Details */}
          <aside className="lg:w-[300px] shrink-0 border-t lg:border-t-0 lg:border-r border-[#D4A359]/25 bg-black/30 p-4 flex flex-col gap-3 overflow-auto">
            <div>
              <div className="text-[11px]" style={{ color: TECH_BRANCHES[selected.branch].color }}>
                {TECH_BRANCHES[selected.branch].name} · المستوى {selected.tier}
              </div>
              <h3 className="text-lg font-bold text-[#F3D28C]">{selected.name}</h3>
              <p className="text-sm text-[#D8CEBE] mt-1">{selected.desc}</p>
            </div>
            <div className="rounded-lg bg-white/5 p-2.5 text-sm">
              <div className="text-[11px] text-[#9A8F7C] mb-1">التأثير</div>
              {(Object.entries(selected.effects) as Array<[TechEffectKey, number]>).map(([k, v]) => (
                <div key={k} className="flex justify-between text-[#B7F0CF]">
                  <span>{TECH_EFFECT_LABELS[k]}</span>
                  <strong className="font-num">+{Math.round(v * 100)}%</strong>
                </div>
              ))}
            </div>
            {selected.needs && (
              <div className="rounded-lg bg-white/5 p-2.5 text-sm">
                <div className="text-[11px] text-[#9A8F7C] mb-1">يتطلب مبنى</div>
                <span className={hasNeededBuilding(state, selected) ? 'text-emerald-300' : 'text-amber-300'}>
                  {selected.needs.label} {hasNeededBuilding(state, selected) ? '✓' : '(غير مبني)'}
                </span>
              </div>
            )}
            <div className="rounded-lg bg-white/5 p-2.5 text-sm">
              <div className="text-[11px] text-[#9A8F7C] mb-1">
                التكلفة · المدة <span className="font-num">{selected.researchSec}</span>ث
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {(Object.entries(selected.cost) as Array<[ResourceKey, number]>).map(([k, v]) => (
                  <span key={k} className={state.resources[k] >= v ? 'text-[#E8DCC6]' : 'text-red-300'}>
                    {RES_LABEL[k]} <strong className="font-num">{v}</strong>
                  </span>
                ))}
              </div>
              {selected.requires.length > 0 && (
                <div className="mt-2 text-[11px] text-[#9A8F7C]">
                  يتطلب: {selected.requires.map((q) => TECH_NODES.find((n) => n.id === q)?.name).join('، ')}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={selectedStatus !== 'available'}
              onClick={start}
              className="ctl ctl-block command-btn-crimson disabled:opacity-50"
            >
              {reasonText[selectedStatus]}
            </button>
            {message && <div className="text-xs text-[#E2B46C]">{message}</div>}

            <div className="mt-auto rounded-lg border border-[#D4A359]/20 p-2.5">
              <div className="text-[11px] text-[#9A8F7C] mb-1">مجموع المكاسب الحالية</div>
              {activeBonusRows.length === 0 ? (
                <div className="text-xs text-[#9A8F7C]">لم تُبحث أي تقنية بعد</div>
              ) : (
                activeBonusRows.map((k) => (
                  <div key={k} className="flex justify-between text-xs text-[#E8DCC6]">
                    <span>{TECH_EFFECT_LABELS[k]}</span>
                    <strong className="font-num text-emerald-300">+{Math.round(bonuses[k] * 100)}%</strong>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
