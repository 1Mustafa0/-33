import React, { useState } from 'react';
import {
  Hammer,
  Users,
  Brain,
  ArrowLeftRight,
  MessageSquare,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Wrench,
  Plus,
  Minus,
  Swords,
} from 'lucide-react';
import { getStructureBlueprintInfo } from '../config/architecture';
import { GAME_BALANCE } from '../config/balance';
import {
  MILITARY_TECHS,
  RESOURCE_LABELS,
  SOLDIER_SPECS,
} from '../data/gameData';
import { getFacilityCapacity } from '../engine/economy';
import {
  canAfford,
  computeDefenseRating,
  computeSoldierCounts,
  computeWallIntegrityPct,
  getRepairCost,
  getStructureActionCost,
} from '../engine/simulation';
import type {
  AIDoctrine,
  GameState,
  Kingdom,
  ResourceKey,
  Resources,
  SoldierType,
} from '../types/game';

export type DrawerTab = 'structure' | 'barracks' | 'ai' | 'trade';

interface CommandDrawerProps {
  state: GameState;
  activeTab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectStructure: (structureId: string) => void;
  onBuildOrUpgrade: (structureId: string) => void;
  onRepairStructure: (structureId: string) => void;
  onAdjustWorkers: (structureId: string, delta: number) => void;
  onTrainSoldier: (type: SoldierType) => void;
  onToggleSally: () => void;
  onSetDoctrine: (doctrine: AIDoctrine) => void;
  onExecuteStewardAction: (actionType: string) => void;
  onSelectKingdom: (kingdomId: string) => void;
  onOpenDiplomacy: (kingdomId: string) => void;
  onOpenAttackCampaign: (kingdomId?: string) => void;
  onLaunchCaravan: (
    kingdomId: string,
    giveResource: ResourceKey,
    giveAmount: number,
    receiveResource: ResourceKey
  ) => void;
}

interface StewardAdviceResponse {
  summary: string;
  recommendations: Array<{
    title: string;
    reason: string;
    actionType: string;
  }>;
}

function formatCostText(cost: Partial<Resources>): string {
  return (Object.keys(cost) as ResourceKey[])
    .filter((k) => (cost[k] ?? 0) > 0)
    .map((k) => `${cost[k]} ${RESOURCE_LABELS[k]}`)
    .join(' · ');
}

export const CommandDrawer: React.FC<CommandDrawerProps> = ({
  state,
  activeTab,
  onChangeTab,
  collapsed,
  onToggleCollapsed,
  onSelectStructure,
  onBuildOrUpgrade,
  onRepairStructure,
  onAdjustWorkers,
  onTrainSoldier,
  onToggleSally,
  onSetDoctrine,
  onExecuteStewardAction,
  onSelectKingdom,
  onOpenDiplomacy,
  onOpenAttackCampaign,
  onLaunchCaravan,
}) => {
  const [stewardLoading, setStewardLoading] = useState(false);
  const [stewardError, setStewardError] = useState<string | null>(null);
  const [stewardAdvice, setStewardAdvice] = useState<StewardAdviceResponse | null>(null);

  const [tradeGive, setTradeGive] = useState<ResourceKey>('stone');
  const [tradeReceive, setTradeReceive] = useState<ResourceKey>('gold');
  const [tradeAmount, setTradeAmount] = useState<number>(60);

  const selectedStruct =
    state.structures.find((s) => s.id === state.selectedStructureId) ?? null;
  const selectedKingdom: Kingdom =
    state.kingdoms.find((k) => k.id === state.selectedKingdomId) ?? state.kingdoms[0];
  const soldierCounts = computeSoldierCounts(state.units);
  const wallPct = computeWallIntegrityPct(state.structures);
  const defenseRating = computeDefenseRating(state);

  const requestGeminiSteward = async () => {
    if (stewardLoading) return;
    setStewardLoading(true);
    setStewardError(null);
    try {
      const incomingRaids = state.expeditions.filter((e) => e.kind === 'enemy_raid');
      const nextEnemyPower = incomingRaids.reduce(
        (max, e) => Math.max(max, e.payload?.armyStrength ?? 0),
        0
      );
      const res = await fetch('/api/steward/advise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          day: state.day,
          doctrine: state.aiDoctrine,
          resources: state.resources,
          ratesPerMin: state.ratesPerMin,
          wallIntegrityPct: wallPct,
          defenseRating,
          soldiers: soldierCounts,
          morale: Math.round(state.morale),
          incomingSiegesCount: incomingRaids.length,
          nextEnemyPower,
          kingdoms: state.kingdoms.map((k) => ({
            name: k.name,
            stance: k.stance,
            relation: k.relation,
            militaryPower: k.militaryPower,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر الحصول على تحليل المستشار.');
      }
      setStewardAdvice(data);
    } catch (err) {
      setStewardError(err instanceof Error ? err.message : 'خطأ في الاتصال بالمستشار الذكي.');
    } finally {
      setStewardLoading(false);
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-auto fixed bottom-3 left-3 md:top-20 md:bottom-auto md:left-4 z-20">
        <button
          type="button"
          onClick={onToggleCollapsed}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A1613]/95 border border-[#D4A359]/30 text-xs font-semibold text-[#FFF8EB] hover:border-[#D4A359] shadow-lg cursor-pointer whitespace-nowrap"
        >
          <ChevronRight className="w-4 h-4 text-[#D4A359]" />
          <span>لوحة القيادة</span>
        </button>
      </div>
    );
  }

  // Dynamic trade rate based on treaty & kingdom specialty/scarcity
  const calculateTradeReceive = (k: Kingdom, give: ResourceKey, receive: ResourceKey, amt: number) => {
    if (give === receive) return amt;
    let mult = 0.85;
    if (k.treaties.trade) mult += 0.25;
    if (k.treaties.alliance) mult += 0.15;
    if (give === k.scarcityKey) mult += 0.25;
    if (receive === k.specialtyKey) mult += 0.2;
    return Math.round(amt * mult);
  };

  const tradeExpectedOut = calculateTradeReceive(
    selectedKingdom,
    tradeGive,
    tradeReceive,
    tradeAmount
  );
  const canTradeWithSelected =
    selectedKingdom.stance !== 'war' &&
    selectedKingdom.stance !== 'hostile' &&
    tradeGive !== tradeReceive &&
    state.resources[tradeGive] >= tradeAmount;

  return (
    <aside className="pointer-events-auto fixed inset-x-3 bottom-14 max-h-[54vh] md:inset-x-auto md:top-[72px] md:left-3 md:bottom-3 md:w-[340px] md:max-h-none z-20 rounded-xl bg-[#181411]/96 border border-[#D4A359]/25 shadow-2xl flex flex-col overflow-hidden">
      {/* Drawer Header & Segmented Tabs */}
      <div className="p-2 border-b border-[#D4A359]/15 flex items-center justify-between gap-1.5 bg-[#14110E]">
        <div className="grid grid-cols-4 gap-1 flex-1 bg-[#1D1916] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeTab('structure')}
            className={`py-1.5 px-1 sm:px-2 rounded text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'structure'
                ? 'bg-[#D4A359] text-[#12100E] font-semibold'
                : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
            }`}
          >
            <Hammer className="w-3.5 h-3.5 shrink-0" />
            <span>التحصين</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('barracks')}
            className={`py-1.5 px-1 sm:px-2 rounded text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'barracks'
                ? 'bg-[#D4A359] text-[#12100E] font-semibold'
                : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>الجند</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('ai')}
            className={`py-1.5 px-1 sm:px-2 rounded text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'ai'
                ? 'bg-[#D4A359] text-[#12100E] font-semibold'
                : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
            }`}
          >
            <Brain className="w-3.5 h-3.5 shrink-0" />
            <span>الذكاء</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('trade')}
            className={`py-1.5 px-1 sm:px-2 rounded text-[11px] sm:text-xs font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'trade'
                ? 'bg-[#D4A359] text-[#12100E] font-semibold'
                : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span>التجارة</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="طي لوحة القيادة"
          className="p-1.5 rounded-lg text-[#B6A993] hover:text-[#FFF8EB] hover:bg-[#26201B] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {activeTab === 'structure' && (
          <>
            {selectedStruct ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#FFF8EB]">
                      {selectedStruct.name}
                    </h3>
                    <p className="text-xs text-[#A89B86] mt-0.5 leading-relaxed">
                      {selectedStruct.description}
                    </p>
                    {(() => {
                      const info = getStructureBlueprintInfo(selectedStruct.id);
                      if (!info) return null;
                      return (
                        <div className="mt-1.5 text-[11px] text-[#C8BCA8] font-num">
                          {info.footprintText} · {info.areaSqM} م² · ارتفاع {info.heightMeters} م ·{' '}
                          <span className="text-[#D4A359]">{info.tierLabel}</span>
                        </div>
                      );
                    })()}
                  </div>
                  <span className="text-xs font-num text-[#D4A359] shrink-0">
                    {selectedStruct.built ? `م ${selectedStruct.level}/${selectedStruct.maxLevel}` : 'غير مبني'}
                  </span>
                </div>

                {selectedStruct.built && (
                  <div className="flex flex-col gap-1.5 py-2 border-y border-[#D4A359]/15">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#B6A993]">المتانة الهيكلية</span>
                      <span className="font-num text-[#FFF8EB]">
                        {Math.round(selectedStruct.hp)} / {selectedStruct.maxHp}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded bg-[#27221D] overflow-hidden">
                      <div
                        className={`h-full ${
                          selectedStruct.hp / selectedStruct.maxHp > 0.55
                            ? 'bg-[#2D9D6A]'
                            : selectedStruct.hp / selectedStruct.maxHp > 0.25
                            ? 'bg-[#D97706]'
                            : 'bg-[#DC2626]'
                        }`}
                        style={{
                          width: `${Math.max(0, (selectedStruct.hp / selectedStruct.maxHp) * 100)}%`,
                        }}
                      />
                    </div>
                    {selectedStruct.damage && (
                      <div className="text-xs text-[#C8BCA8] mt-1">
                        الضرر الدفاعي: <span className="font-num text-[#FFF8EB]">{Math.round(selectedStruct.damage * (1 + (selectedStruct.level - 1) * 0.35))}</span>
                        {selectedStruct.range ? ` · المدى ${selectedStruct.range}` : ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Worker Assignment for Economic Buildings */}
                {selectedStruct.built &&
                  ['farm', 'quarry', 'lumber', 'forge', 'market'].includes(selectedStruct.type) && (() => {
                    const capacity = getFacilityCapacity(selectedStruct.level);
                    const totalAssigned = state.structures.reduce(
                      (sum, item) => sum + item.workersAssigned,
                      0
                    );
                    const freeWorkers = Math.max(0, GAME_BALANCE.totalWorkers - totalAssigned);
                    return (
                      <div className="flex items-center justify-between py-2 border-b border-[#D4A359]/15">
                        <div className="text-xs text-[#D8CEBE]">
                          العمال: <span className="font-num font-bold text-[#FFF8EB]">{selectedStruct.workersAssigned}/{capacity}</span>
                          <span className="text-[11px] text-[#9D907B] mr-2">· متاح {freeWorkers}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAdjustWorkers(selectedStruct.id, -1)}
                            disabled={selectedStruct.workersAssigned <= 0}
                            className="p-1.5 rounded bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAdjustWorkers(selectedStruct.id, 1)}
                            disabled={
                              selectedStruct.workersAssigned >= capacity || freeWorkers <= 0
                            }
                            className="p-1.5 rounded bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 text-[#EDE6D8] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                {/* Build / Upgrade Action */}
                {(!selectedStruct.built || selectedStruct.level < selectedStruct.maxLevel) && (() => {
                  const cost = getStructureActionCost(selectedStruct);
                  const affordable = canAfford(state.resources, cost);
                  return (
                    <button
                      type="button"
                      onClick={() => onBuildOrUpgrade(selectedStruct.id)}
                      disabled={!affordable}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] disabled:opacity-45 text-[#12100E] font-bold text-xs flex flex-col items-center gap-0.5 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span>{selectedStruct.built ? `ترقية إلى المستوى ${selectedStruct.level + 1}` : 'تشييد المنشأة'}</span>
                      <span className="text-[11px] font-medium opacity-85">{formatCostText(cost)}</span>
                    </button>
                  );
                })()}

                {/* Repair Action */}
                {selectedStruct.built && selectedStruct.hp < selectedStruct.maxHp && (() => {
                  const rCost = getRepairCost(selectedStruct);
                  const affordable = canAfford(state.resources, rCost);
                  return (
                    <button
                      type="button"
                      onClick={() => onRepairStructure(selectedStruct.id)}
                      disabled={!affordable}
                      className="w-full py-2 px-4 rounded-lg bg-[#27221D] hover:bg-[#332B24] border border-[#D4A359]/30 disabled:opacity-45 text-[#EDE6D8] font-medium text-xs flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Wrench className="w-3.5 h-3.5 text-[#D4A359]" />
                      <span>ترميم فوري ({formatCostText(rCost)})</span>
                    </button>
                  );
                })()}
              </div>
            ) : (
              <p className="text-xs text-[#A89B86]">
                انقر على أي سور أو برج أو مبنى داخل القلعة لمعاينة تفاصيله أو ترقيته.
              </p>
            )}

            {/* Stage 1 Unlocked Fortification & Economy Slots */}
            <div className="pt-2 border-t border-[#D4A359]/15 flex flex-col gap-2">
              <div className="text-xs font-semibold text-[#D4A359]">منشآت القلعة المفتوحة (المرحلة الأولى)</div>
              <div className="flex flex-col gap-1.5">
                {state.structures
                  .filter((s) =>
                    [
                      'keep_main',
                      'gate_south',
                      'wall_south_west',
                      'barracks_1',
                      'quarry_1',
                      'lumber_1',
                      'farm_1',
                      'forge_1',
                      'market_1',
                    ].includes(s.id)
                  )
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onSelectStructure(s.id)}
                      className={`w-full text-right px-3 py-2 rounded-lg border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                        state.selectedStructureId === s.id
                          ? 'bg-[#2B241E] border-[#D4A359]/50 text-[#FFF8EB]'
                          : 'bg-[#1D1916] border-[#D4A359]/15 text-[#D8CEBE] hover:border-[#D4A359]/35'
                      }`}
                    >
                      <span className="truncate">{s.name}</span>
                      <span className="font-num text-[11px] text-[#D4A359] shrink-0">
                        {s.built ? `م${s.level}` : 'تشييد'}
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}

        {activeTab === 'barracks' && (
          <div className="flex flex-col gap-3">
            {/* Offensive Campaign Launch CTA */}
            <button
              type="button"
              onClick={() => onOpenAttackCampaign()}
              className="w-full py-2.5 px-3 rounded-lg bg-[#9E2A2B] hover:bg-[#B83234] border border-[#EF4444]/60 text-[#FFF8EB] text-xs font-bold flex items-center justify-center gap-2 shadow cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>
                {state.activeCampaign
                  ? 'متابعة الحملة العسكرية الجارية'
                  : 'شن هجوم بالجيش على القلاع المجاورة'}
              </span>
            </button>

            {/* Sally Forth Cavalry Tactical Command */}
            <button
              type="button"
              onClick={onToggleSally}
              className={`w-full py-2.5 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                state.sallyActive
                  ? 'bg-[#9E2A2B] border-[#EF4444] text-[#FFF8EB]'
                  : 'bg-[#27221D] border-[#D4A359]/30 text-[#EDE6D8] hover:border-[#D4A359]'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>
                {state.sallyActive
                  ? 'أمر التراجع: إعادة الفرسان لداخل البوابة'
                  : 'هجوم مضاد: خروج الفرسان لتحطيم الكباش'}
              </span>
            </button>

            {/* Training Queue */}
            {state.trainingQueue.length > 0 && (
              <div className="p-2.5 rounded-lg bg-[#14110E] border border-[#D4A359]/20 flex flex-col gap-1.5">
                <div className="text-[11px] text-[#D4A359]">قيد التدريب في الثكنات</div>
                {state.trainingQueue.map((order) => (
                  <div key={order.id} className="flex items-center justify-between text-xs">
                    <span className="text-[#EDE6D8]">{SOLDIER_SPECS[order.soldierType].name}</span>
                    <span className="font-num text-[#B6A993]">{Math.ceil(order.remainingSec)}ث</span>
                  </div>
                ))}
              </div>
            )}

            {/* Soldier Recruitment Cards */}
            {(Object.keys(SOLDIER_SPECS) as SoldierType[]).map((type) => {
              const spec = SOLDIER_SPECS[type];
              const affordable = canAfford(state.resources, spec.cost);
              return (
                <div
                  key={type}
                  className="p-3 rounded-lg bg-[#1D1916] border border-[#D4A359]/15 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#FFF8EB]">{spec.name}</span>
                    <span className="text-xs font-num text-[#D4A359]">
                      الحالي: {soldierCounts[type]}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A89B86] leading-relaxed">{spec.role}</p>
                  <div className="text-[11px] text-[#B6A993]">
                    الإعاشة: {spec.foodUpkeepPerMin} مؤن/د · {spec.goldUpkeepPerMin} ذهب/د
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrainSoldier(type)}
                    disabled={!affordable}
                    className="w-full py-1.5 px-3 rounded bg-[#D4A359] hover:bg-[#E2B46C] disabled:opacity-45 text-[#12100E] font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    تدريب ({formatCostText(spec.cost)})
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[#D4A359]">عقيدة المستشار التلقائي (AI)</div>
              <p className="text-[11px] text-[#A89B86]">
                يدير الذكاء الاصطناعي توزيع العمال، وترميم الأسوار، وتدريب الجنود تلقائياً وفق العقيدة المختارة:
              </p>
              <div className="grid grid-cols-1 gap-1.5 mt-1">
                {(
                  [
                    ['balanced_defense', 'توازن دفاعي (تأمين المؤن والأسوار)'],
                    ['adaptive', 'تكيفي ذكي (يرصد التهديدات ويرد تلقائياً)'],
                    ['total_war', 'تعبئة عسكرية قصوى (تركيز الرماة والفرسان)'],
                    ['economic_boom', 'ازدهار اقتصادي (توسيع الحقول والأسواق)'],
                    ['off', 'إيقاف التدخل التلقائي (تحكم يدوي كامل)'],
                  ] as Array<[AIDoctrine, string]>
                ).map(([doc, label]) => (
                  <button
                    key={doc}
                    type="button"
                    onClick={() => onSetDoctrine(doc)}
                    className={`w-full text-right px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      state.aiDoctrine === doc
                        ? 'bg-[#D4A359] border-[#D4A359] text-[#12100E] font-bold'
                        : 'bg-[#1D1916] border-[#D4A359]/20 text-[#D8CEBE] hover:border-[#D4A359]/45'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* On-demand Gemini Tactical Audit */}
            <div className="pt-3 border-t border-[#D4A359]/15 flex flex-col gap-2">
              <button
                type="button"
                onClick={requestGeminiSteward}
                disabled={stewardLoading}
                className="w-full py-2.5 px-3 rounded-lg bg-[#27221D] hover:bg-[#332B24] border border-[#D4A359]/40 text-xs font-semibold text-[#FFF8EB] cursor-pointer disabled:opacity-50"
              >
                {stewardLoading ? 'جاري تحليل القلعة بالذكاء الاصطناعي...' : 'تحليل استراتيجي فوري للقلعة'}
              </button>

              {stewardError && (
                <div className="p-2.5 rounded bg-[#9E2A2B]/25 border border-[#EF4444]/40 text-xs text-[#FCA5A5]">
                  {stewardError}
                </div>
              )}

              {stewardAdvice && (
                <div className="p-3 rounded-lg bg-[#14110E] border border-[#D4A359]/25 flex flex-col gap-2.5">
                  <p className="text-xs text-[#EDE6D8] leading-relaxed">{stewardAdvice.summary}</p>
                  {stewardAdvice.recommendations.map((rec, i) => (
                    <div key={i} className="pt-2 border-t border-[#D4A359]/15 flex flex-col gap-1.5">
                      <div className="text-xs font-semibold text-[#F3D28C]">{rec.title}</div>
                      <div className="text-[11px] text-[#A89B86]">{rec.reason}</div>
                      <button
                        type="button"
                        onClick={() => onExecuteStewardAction(rec.actionType)}
                        className="self-start px-3 py-1 rounded bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] text-[11px] font-bold cursor-pointer"
                      >
                        تنفيذ التوصية
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Military Techs Acquired */}
            <div className="pt-3 border-t border-[#D4A359]/15 flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[#D4A359]">الخبرات العسكرية المكتسبة</div>
              {state.unlockedTechs.length === 0 ? (
                <p className="text-[11px] text-[#847764]">
                  تحالف مع الممالك المجاورة واطلب تبادل الخبرات في قاعة العرش لاكتساب تقنيات عسكرية متقدمة.
                </p>
              ) : (
                state.unlockedTechs.map((tid) => (
                  <div key={tid} className="p-2 rounded bg-[#14110E] border border-[#2D9D6A]/35 text-xs">
                    <div className="font-semibold text-[#6EE7B7]">{MILITARY_TECHS[tid].name}</div>
                    <div className="text-[11px] text-[#B6A993]">{MILITARY_TECHS[tid].desc}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'trade' && (
          <div className="flex flex-col gap-3.5">
            {/* Kingdom Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[#D4A359]">الممالك والمدن المجاورة</div>
              <div className="grid grid-cols-1 gap-1.5">
                {state.kingdoms.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => onSelectKingdom(k.id)}
                    className={`w-full text-right px-3 py-2 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      selectedKingdom.id === k.id
                        ? 'bg-[#2B241E] border-[#D4A359]/60 text-[#FFF8EB]'
                        : 'bg-[#1D1916] border-[#D4A359]/15 text-[#D8CEBE] hover:border-[#D4A359]/35'
                    }`}
                  >
                    <span className="font-semibold truncate">{k.name}</span>
                    <span
                      className={`font-num text-[11px] shrink-0 ${
                        k.occupied ? 'text-[#93C5FD]' : 'text-[#D4A359]'
                      }`}
                    >
                      {k.occupied
                        ? 'محتلة (تابعة لك)'
                        : k.treaties.alliance
                        ? `حليف (${k.relation})`
                        : k.treaties.peace
                        ? `سلام (${k.relation})`
                        : k.stance === 'hostile' || k.stance === 'war'
                        ? `عدائي (${k.relation})`
                        : `محايد (${k.relation})`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Selected Kingdom Diplomacy & Military Campaign CTAs */}
            <div className="p-3 rounded-lg bg-[#14110E] border border-[#D4A359]/20 flex flex-col gap-2">
              <div className="text-sm font-bold font-display text-[#FFF8EB]">
                {selectedKingdom.occupied
                  ? `ولاية ${selectedKingdom.name} (تحت رايتك)`
                  : selectedKingdom.rulerName}
              </div>
              <div className="text-[11px] text-[#B6A993]">
                الوفرة: {selectedKingdom.specialty} · الاحتياج: {selectedKingdom.scarcity}
              </div>
              {selectedKingdom.occupied ? (
                <div className="p-2.5 rounded-lg bg-[#172554]/55 border border-[#3B82F6]/40 text-[11px] text-[#DBEAFE]">
                  تخضع هذه القلعة لحاميتك ({selectedKingdom.garrisonAssigned ?? 0} جندياً) وتدفع خراجاً يومياً (
                  {selectedKingdom.specialtyKey === 'gold'
                    ? '+30 ذهب'
                    : `+18 ذهب و+12 ${RESOURCE_LABELS[selectedKingdom.specialtyKey]}`}
                  ).
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenDiplomacy(selectedKingdom.id)}
                    className="py-2 px-2 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>مفاوضة الملك</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAttackCampaign(selectedKingdom.id)}
                    className="py-2 px-2 rounded-lg bg-[#9E2A2B] hover:bg-[#B83234] text-[#FFF8EB] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>مهاجمة القلعة</span>
                  </button>
                </div>
              )}
            </div>

            {/* Regional Trade Caravan Form */}
            <div className="p-3 rounded-lg bg-[#1D1916] border border-[#D4A359]/20 flex flex-col gap-2.5">
              <div className="text-xs font-semibold text-[#D4A359]">تسيير قافلة تجارية إقليمية</div>
              {!selectedKingdom.occupied && (selectedKingdom.stance === 'hostile' || selectedKingdom.stance === 'war') ? (
                <p className="text-xs text-[#FCA5A5]">
                  الطرق التجارية مغلقة مع {selectedKingdom.name} بسبب العداء. افتح قاعة العرش لعقد معاهدة سلام أولاً.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-[#A89B86]">ترسل القافلة</span>
                      <select
                        value={tradeGive}
                        onChange={(e) => setTradeGive(e.target.value as ResourceKey)}
                        className="bg-[#14110E] border border-[#D4A359]/25 rounded px-2 py-1.5 text-[#FFF8EB]"
                      >
                        {(Object.keys(RESOURCE_LABELS) as ResourceKey[]).map((rk) => (
                          <option key={rk} value={rk}>
                            {RESOURCE_LABELS[rk]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[#A89B86]">تستورد</span>
                      <select
                        value={tradeReceive}
                        onChange={(e) => setTradeReceive(e.target.value as ResourceKey)}
                        className="bg-[#14110E] border border-[#D4A359]/25 rounded px-2 py-1.5 text-[#FFF8EB]"
                      >
                        {(Object.keys(RESOURCE_LABELS) as ResourceKey[]).map((rk) => (
                          <option key={rk} value={rk}>
                            {RESOURCE_LABELS[rk]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A89B86]">الكمية المرسلة</span>
                    <div className="flex items-center gap-1">
                      {[40, 60, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTradeAmount(amt)}
                          className={`px-2 py-1 rounded font-num cursor-pointer ${
                            tradeAmount === amt
                              ? 'bg-[#D4A359] text-[#12100E] font-bold'
                              : 'bg-[#14110E] text-[#C8BCA8]'
                          }`}
                        >
                          {amt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="text-xs text-[#D8CEBE]">
                    العائد المتوقع عند الوصول:{' '}
                    <span className="font-num font-bold text-[#6EE7B7]">
                      {tradeExpectedOut} {RESOURCE_LABELS[tradeReceive]}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!canTradeWithSelected}
                    onClick={() =>
                      onLaunchCaravan(selectedKingdom.id, tradeGive, tradeAmount, tradeReceive)
                    }
                    className="w-full py-2 px-3 rounded-lg bg-[#2D6A4F] hover:bg-[#388161] disabled:opacity-45 text-[#FFF8EB] font-semibold text-xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    إرسال القافلة ({tradeAmount} {RESOURCE_LABELS[tradeGive]})
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
