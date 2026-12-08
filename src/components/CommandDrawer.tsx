import React, { useEffect, useRef, useState } from 'react';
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
  Home,
  Crown,
  HeartPulse,
  Heart,
  AlertTriangle,
  Shield,
  Package,
  Flag,
} from 'lucide-react';
import ArtIcon from './ArtIcon';
import { computeCaravanReturn } from '../engine/trade';
import { CivicPanel } from './CivicPanel';
import { MercenaryPanel } from './MercenaryPanel';
import { DefensePanel } from './DefensePanel';
import type { DefenseId } from '../engine/defenses';
import type { MercId } from '../engine/mercenaries';
import type { CivicId } from '../engine/civic';
import { getStructureBlueprintInfo, STAGE1_BLUEPRINTS } from '../config/architecture';
import { GAME_BALANCE, type EconomicBuildingType } from '../config/balance';
import {
  MILITARY_TECHS,
  RESOURCE_LABELS,
  SOLDIER_SPECS,
} from '../data/gameData';
import {
  computeHousingSummary,
  computePopulationDynamics,
} from '../engine/demographics';
import { getFacilityCapacity, getFacilitySourceStatus } from '../engine/economy';
import { getWarehouseInventorySummary } from '../engine/logistics';
import {
  canAfford,
  checkRecruitmentEligibility,
  computeDefenseRating,
  computeSoldierCounts,
  computeWallIntegrityPct,
  getCivilianEvacuationSummary,
  getEffectiveSoldierCost,
  getRecruitmentSummary,
  getRepairCost,
  getStructureActionCost,
} from '../engine/simulation';
import type {
  AIDoctrine,
  GameState,
  GateEmergencyMode,
  Kingdom,
  ResourceKey,
  Resources,
  SoldierType,
} from '../types/game';

export type DrawerTab = 'structure' | 'barracks' | 'folk' | 'ai' | 'trade';

interface CommandDrawerProps {
  state: GameState;
  activeTab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectStructure: (structureId: string) => void;
  onBuildOrUpgrade: (structureId: string) => void;
  onBuildHouse: () => void;
  onRepairStructure: (structureId: string) => void;
  onAdjustWorkers: (structureId: string, delta: number) => void;
  onTrainSoldier: (type: SoldierType) => void;
  onToggleSally: () => void;
  rallyMode?: boolean;
  onToggleRallyMode?: () => void;
  onBuildCivic: (id: CivicId) => { ok: boolean; reason?: string };
  onHireMercenary: (id: MercId) => { ok: boolean; reason?: string };
  onBuildDefense: (id: DefenseId) => { ok: boolean; reason?: string };
  onSetTax: (level: number) => void;
  onOrderEvacuation: () => void;
  onSetGateMode: (mode: GateEmergencyMode) => void;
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
  onBuildHouse,
  onRepairStructure,
  onAdjustWorkers,
  onTrainSoldier,
  onToggleSally,
  rallyMode,
  onToggleRallyMode,
  onBuildCivic,
  onHireMercenary,
  onBuildDefense,
  onSetTax,
  onOrderEvacuation,
  onSetGateMode,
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
  const [structureSubView, setStructureSubView] = useState<'buildings' | 'families'>('buildings');
  const [familyViewFilter, setFamilyViewFilter] = useState<'all' | 'royal' | 'citizens'>('all');
  const drawerBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'structure' && drawerBodyRef.current) {
      drawerBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [state.selectedStructureId, activeTab]);

  const selectedStruct =
    state.structures.find((s) => s.id === state.selectedStructureId) ?? null;
  const isStorageYardSelected = state.selectedStructureId === 'storage_yard';
  const selectedHouseMatch =
    typeof state.selectedStructureId === 'string' &&
    state.selectedStructureId.startsWith('house_')
      ? state.selectedStructureId
      : null;
  const selectedHouseIndex = selectedHouseMatch ? Number(selectedHouseMatch.slice(6)) : null;

  const housingSummary = computeHousingSummary(state);
  const popDynamics = computePopulationDynamics(state);
  const houseCost = GAME_BALANCE.demographics.houseBuildCost;
  const canAffordHouse = canAfford(state.resources, houseCost);
  const canBuildMoreHouses = housingSummary.builtHouses < housingSummary.maxHouses;
  const warehouseSummary = getWarehouseInventorySummary(state);
  const evacSummary = getCivilianEvacuationSummary(state);
  const popSummary = getRecruitmentSummary(state);
  const selectedKingdom: Kingdom =
    state.kingdoms.find((k) => k.id === state.selectedKingdomId) ?? state.kingdoms[0];
  const soldierCounts = computeSoldierCounts(state.units);
  const wallPct = computeWallIntegrityPct(state.structures);
  const defenseRating = computeDefenseRating(state);
  const totalAssignedWorkers = state.structures.reduce(
    (sum, item) => sum + item.workersAssigned,
    0
  );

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
      const rawBody = await res.text();
      let data: { error?: string } & Partial<StewardAdviceResponse> = {};
      try {
        data = rawBody
          ? (JSON.parse(rawBody) as { error?: string } & Partial<StewardAdviceResponse>)
          : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 504) {
          throw new Error(
            data.error || 'تأخر رد المستشار بسبب ضغط مؤقت على الخادم (504). حاول مرة أخرى.'
          );
        }
        throw new Error(data.error || 'تعذر الحصول على تحليل المستشار.');
      }
      if (!data.summary || !Array.isArray(data.recommendations)) {
        throw new Error('تعذر قراءة توصيات المستشار. حاول مرة أخرى.');
      }
      setStewardAdvice({
        summary: data.summary,
        recommendations: data.recommendations,
      });
    } catch (err) {
      setStewardError(err instanceof Error ? err.message : 'خطأ في الاتصال بالمستشار الذكي.');
    } finally {
      setStewardLoading(false);
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-auto absolute bottom-3 left-3 md:top-3 md:bottom-auto md:left-3 z-20">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="فتح ديوان القيادة"
          className="ctl command-panel-surface border border-[#D4A359]/35 text-[#FFF8EB] hover:border-[#D4A359]/70"
        >
          <Crown className="w-4 h-4 text-[#E2B46C]" />
          <span className="font-display text-sm">ديوان القيادة</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#C8BCA8]" />
        </button>
      </div>
    );
  }

  // Dynamic trade rate based on treaty & kingdom specialty/scarcity
  const tradeExpectedOut = computeCaravanReturn(
    selectedKingdom,
    tradeGive,
    tradeAmount,
    tradeReceive
  );
  const canTradeWithSelected =
    selectedKingdom.stance !== 'war' &&
    selectedKingdom.stance !== 'hostile' &&
    tradeGive !== tradeReceive &&
    tradeExpectedOut >= 1 &&
    state.resources[tradeGive] >= tradeAmount;

  return (
    <aside className="command-panel-surface pointer-events-auto absolute inset-x-2 bottom-2 max-h-[60%] md:inset-auto md:static md:w-[332px] xl:w-[360px] md:h-full md:max-h-none md:shrink-0 z-30 md:z-10 rounded-xl md:rounded-none border border-[#D4A359]/30 md:border-0 md:border-r md:border-[#D4A359]/22 flex flex-col overflow-hidden">
      {/* Royal Command Title Strip */}
      <div className="px-3.5 pt-2.5 pb-2 bg-[#120F0C]/95 border-b border-[#D4A359]/15 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Crown className="w-4 h-4 text-[#E2B46C] shrink-0" />
          <span className="font-display text-base font-bold text-[#FFF8EB] truncate">
            ديوان القيادة
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-num text-[#B6A993]">
            اليوم {state.day} · المعنويات{' '}
            <strong
              className={
                state.morale < 40
                  ? 'text-[#FCA5A5]'
                  : state.morale < 55
                  ? 'text-[#FCD34D]'
                  : 'text-[#6EE7B7]'
              }
            >
              {Math.round(state.morale)}%
            </strong>
          </span>
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label="طي لوحة القيادة"
            title="طي ديوان القيادة"
            className="ctl ctl-sm ctl-icon ctl-ghost"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Tactile 4-Tab Segmented Navigation */}
      <div className="px-2.5 py-2 bg-[#14110E] border-b border-[#D4A359]/18">
        <div className="ctl-seg ctl-seg-fill" role="tablist" aria-label="أقسام ديوان القيادة">
          {(
            [
              ['structure', 'التحصين', Hammer],
              ['barracks', 'الجند', Users],
              ['folk', 'الرعية', Heart],
              ['ai', 'الذكاء', Brain],
              ['trade', 'التجارة', ArrowLeftRight],
            ] as const
          ).map(([tabKey, label, Icon]) => {
            const isActive = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChangeTab(tabKey)}
                className={`ctl-seg-item ${isActive ? 'is-active' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div ref={drawerBodyRef} className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3.5">
        {activeTab === 'structure' && (
          <>
            {/* Focused Building / Depot / House / Overview Card */}
            <div className="command-card-surface rounded-xl border border-[#D4A359]/22 p-3.5">
              {selectedStruct ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <ArtIcon
                      kind={selectedStruct.type}
                      size={64}
                      active
                      muted={!selectedStruct.built}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-lg font-bold text-[#FFF8EB] leading-snug">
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
                            <span className="text-[#E2B46C]">{info.tierLabel}</span>
                          </div>
                        );
                      })()}
                    </div>
                    <span className="text-xs font-num font-bold text-[#E2B46C] shrink-0">
                      {selectedStruct.built
                        ? `م ${selectedStruct.level}/${selectedStruct.maxLevel}`
                        : 'غير مبني'}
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
                      <div className="w-full h-1.5 rounded-full bg-[#27221D] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            selectedStruct.hp / selectedStruct.maxHp > 0.55
                              ? 'bg-[#2D9D6A]'
                              : selectedStruct.hp / selectedStruct.maxHp > 0.25
                              ? 'bg-[#D97706]'
                              : 'bg-[#DC2626]'
                          }`}
                          style={{
                            width: `${Math.max(
                              0,
                              (selectedStruct.hp / selectedStruct.maxHp) * 100
                            )}%`,
                          }}
                        />
                      </div>
                      {selectedStruct.damage && (
                        <div className="text-xs text-[#C8BCA8] mt-0.5">
                          الضرر الدفاعي:{' '}
                          <span className="font-num font-semibold text-[#FFF8EB]">
                            {Math.round(
                              selectedStruct.damage * (1 + (selectedStruct.level - 1) * 0.35)
                            )}
                          </span>
                          {selectedStruct.range ? ` · المدى ${selectedStruct.range}` : ''}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Gate Lockdown & Keep Sanctuary Civilian Evacuation Controls */}
                  {(selectedStruct.id === 'gate_south' || selectedStruct.id === 'keep_main') && (
                    <div className="flex flex-col gap-2 pb-2.5 border-b border-[#D4A359]/15">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#E2B46C]">
                          إخلاء السكان وحالة البوابة
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            evacSummary.gateOpen ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                          }`}
                        >
                          {evacSummary.gateOpen ? 'البوابة مفتوحة' : 'البوابة مغلقة'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center py-1.5 border-y border-[#D4A359]/12">
                        <div>
                          <div className="text-[10px] text-[#A89B86]">داخل القصبة</div>
                          <div className="font-num text-sm font-bold text-[#6EE7B7]">
                            {evacSummary.shelteredCount}
                          </div>
                        </div>
                        <div className="border-x border-[#D4A359]/12">
                          <div className="text-[10px] text-[#A89B86]">خارج الأسوار</div>
                          <div
                            className={`font-num text-sm font-bold ${
                              evacSummary.outsideAtRiskCount > 0
                                ? 'text-[#FCD34D]'
                                : 'text-[#EDE6D8]'
                            }`}
                          >
                            {evacSummary.outsideAtRiskCount}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#A89B86]">ضحايا الرعية</div>
                          <div
                            className={`font-num text-sm font-bold ${
                              evacSummary.casualtiesCount > 0
                                ? 'text-[#FCA5A5]'
                                : 'text-[#C8BCA8]'
                            }`}
                          >
                            {evacSummary.casualtiesCount}
                          </div>
                        </div>
                      </div>

                      <div className="ctl-seg ctl-seg-fill" role="group" aria-label="وضع البوابة">
                        {(
                          [
                            ['auto', 'تلقائي'],
                            ['open_for_evac', 'فتح للفارين'],
                            ['sealed', 'إغلاق محكم'],
                          ] as Array<[GateEmergencyMode, string]>
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onSetGateMode(mode)}
                            aria-pressed={state.gateEmergencyMode === mode}
                            className={`ctl-seg-item ${
                              state.gateEmergencyMode === mode
                                ? `is-active ${mode === 'sealed' ? 'is-danger' : ''}`
                                : ''
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={onOrderEvacuation}
                        aria-pressed={state.evacuationOrdered}
                        className={`ctl ctl-block ctl-amber ${state.evacuationOrdered ? 'is-on' : ''}`}
                      >
                        {state.evacuationOrdered
                          ? state.units.some((u) => u.faction === 'enemy' && u.hp > 0)
                            ? 'تجديد نفير الإخلاء للقصبة'
                            : 'إلغاء النفير وعودة السكان للعمل'
                          : 'إعلان نفير الإخلاء إلى داخل القصبة'}
                      </button>
                    </div>
                  )}

                  {selectedStruct.id === 'keep_main' && (
                    <div className="flex flex-col gap-2 pb-2 border-b border-[#D4A359]/15">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#B6A993]">سعة السكان والرعية</span>
                        <span className="font-num text-[#FFF8EB]">
                          {popSummary.totalCitizens}/{popSummary.maxPopulation}{' '}
                          <span className="text-[#6EE7B7]">· متاح {popSummary.availableRecruits}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#B6A993]">سكان القلعة (الحاكمة + الرعية)</span>
                        <span className="font-num text-[#F3D28C] font-semibold">
                          {housingSummary.royalFamilyCount} + {housingSummary.commonerPopulation} ={' '}
                          {housingSummary.totalPopulationWithRoyals}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Worker Assignment & Extraction Source for Economic Buildings */}
                  {selectedStruct.built &&
                    ['farm', 'quarry', 'lumber', 'forge', 'market'].includes(selectedStruct.type) &&
                    (() => {
                      const ecoType = selectedStruct.type as EconomicBuildingType;
                      const srcStatus = getFacilitySourceStatus(
                        ecoType,
                        state.worldSummary,
                        state.resources
                      );
                      const capacity = getFacilityCapacity(selectedStruct.level);
                      const freeWorkers = Math.max(
                        0,
                        popSummary.totalCitizens - totalAssignedWorkers
                      );
                      const plusDisabled =
                        selectedStruct.workersAssigned >= capacity ||
                        freeWorkers <= 0 ||
                        (ecoType !== 'forge' && !srcStatus.canExtractRaw);
                      return (
                        <div className="flex flex-col gap-2.5 pb-2.5 border-b border-[#D4A359]/15">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-[#A89B86] font-medium">مصدر الاستخراج</span>
                              <span
                                className={`font-num font-semibold ${
                                  srcStatus.mode === 'no_source'
                                    ? 'text-[#FCA5A5]'
                                    : srcStatus.mode === 'imported_smithing'
                                    ? 'text-[#FDE68A]'
                                    : 'text-[#6EE7B7]'
                                }`}
                              >
                                {srcStatus.mode === 'no_source'
                                  ? 'متوقف 0×'
                                  : srcStatus.mode === 'imported_smithing'
                                  ? 'حدادة من المستورد'
                                  : `نشط ×${Number(srcStatus.multiplier.toFixed(2))}`}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#EDE6D8] leading-relaxed">
                              {srcStatus.sourceSummaryAr}
                            </div>
                            {srcStatus.warningAr && (
                              <div className="text-[11px] text-[#FCD34D] bg-[#78350F]/30 border border-[#F59E0B]/25 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                {srcStatus.warningAr}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <div className="text-xs text-[#D8CEBE]">
                              العمال
                              <span className="block text-[11px] text-[#9D907B] mt-0.5">
                                متاح <span className="font-num">{freeWorkers}</span>
                              </span>
                            </div>
                            <div className="ctl-stepper" role="group" aria-label="تعيين العمال">
                              <button
                                type="button"
                                onClick={() => onAdjustWorkers(selectedStruct.id, -1)}
                                disabled={selectedStruct.workersAssigned <= 0}
                                aria-label="سحب عامل"
                                title="سحب عامل"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <output aria-live="polite">
                                {selectedStruct.workersAssigned}/{capacity}
                              </output>
                              <button
                                type="button"
                                onClick={() => onAdjustWorkers(selectedStruct.id, 1)}
                                disabled={plusDisabled}
                                aria-label="تعيين عامل"
                                title="تعيين عامل"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                  {/* Forge Tool Warehouse, Weapons & Carts Stockpile Readout */}
                  {selectedStruct.id === 'forge_1' && (
                    <div className="flex flex-col gap-2 pb-2.5 border-b border-[#D4A359]/15">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#E2B46C]">
                          مخزون الأدوات والأسلحة وعربات النقل
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectStructure('storage_yard')}
                          className="ctl-focus text-[11px] text-[#C8BCA8] hover:text-[#FFF8EB] underline underline-offset-4 cursor-pointer whitespace-nowrap rounded"
                        >
                          خزن الموارد
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center py-1.5 border-y border-[#D4A359]/12">
                        <div>
                          <div className="text-[10px] text-[#A89B86]">الأدوات</div>
                          <div className="font-num text-sm font-bold text-[#FFF8EB]">
                            {warehouseSummary.craftedTools}
                          </div>
                        </div>
                        <div className="border-x border-[#D4A359]/12">
                          <div className="text-[10px] text-[#A89B86]">الأسلحة</div>
                          <div className="font-num text-sm font-bold text-[#E2E8F0]">
                            {warehouseSummary.forgedWeapons}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[#A89B86]">السبائك</div>
                          <div className="font-num text-sm font-bold text-[#CBD5E1]">
                            {warehouseSummary.ironIngots}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#C8BCA8] font-num">
                        <span>عربات النقل</span>
                        <span>
                          عاملة {warehouseSummary.activeCartsCount} · احتياطية{' '}
                          {warehouseSummary.reserveCartsCount}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        {warehouseSummary.cartRoster.map((cart) => (
                          <div
                            key={cart.id}
                            className="flex items-center justify-between text-[11px] text-[#B6A993]"
                          >
                            <span className="truncate">
                              {cart.label} · {cart.cargoLabel}
                            </span>
                            <span
                              className={`shrink-0 mr-2 ${
                                cart.blocked
                                  ? 'text-[#FCA5A5]'
                                  : cart.active
                                  ? 'text-[#6EE7B7]'
                                  : 'text-[#9D907B]'
                              }`}
                            >
                              {cart.blocked
                                ? 'متوقفة'
                                : cart.active
                                ? 'تعمل'
                                : 'بالمخزن'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Build / Upgrade Action */}
                  {(!selectedStruct.built || selectedStruct.level < selectedStruct.maxLevel) &&
                    (() => {
                      const cost = getStructureActionCost(selectedStruct);
                      const affordable = canAfford(state.resources, cost);
                      return (
                        <button
                          type="button"
                          onClick={() => onBuildOrUpgrade(selectedStruct.id)}
                          disabled={!affordable}
                          className="ctl ctl-block ctl-wrap command-btn-gold flex-col"
                        >
                          <span>
                            {selectedStruct.built
                              ? `ترقية إلى المستوى ${selectedStruct.level + 1}`
                              : 'تشييد المنشأة'}
                          </span>
                          <span className="text-[11px] font-medium opacity-85">
                            {formatCostText(cost)}
                          </span>
                        </button>
                      );
                    })()}

                  {/* Repair Action */}
                  {selectedStruct.built &&
                    selectedStruct.hp < selectedStruct.maxHp &&
                    (() => {
                      const rCost = getRepairCost(selectedStruct);
                      const affordable = canAfford(state.resources, rCost);
                      return (
                        <button
                          type="button"
                          onClick={() => onRepairStructure(selectedStruct.id)}
                          disabled={!affordable}
                          className="ctl ctl-block ctl-wrap command-btn-dark"
                        >
                          <Wrench className="w-3.5 h-3.5 text-[#E2B46C]" />
                          <span>ترميم فوري ({formatCostText(rCost)})</span>
                        </button>
                      );
                    })()}
                </div>
              ) : isStorageYardSelected ? (
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <ArtIcon kind="storage" size={64} active />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-display text-lg font-bold text-[#FFF8EB]">
                        خزن الموارد والعتاد المركزي
                      </h3>
                      <p className="text-xs text-[#A89B86] mt-0.5 leading-relaxed">
                        منصة حجرية مقسمة لخمسة أجنحة وفق شروط حفظ كل مادة، ترتبط مباشرة بمسارات التوريد.
                      </p>
                      {(() => {
                        const info = getStructureBlueprintInfo('storage_yard');
                        if (!info) return null;
                        return (
                          <div className="mt-1.5 text-[11px] text-[#C8BCA8] font-num">
                            {info.footprintText} · {info.areaSqM} م² · مخزن المستوى{' '}
                            {warehouseSummary.keepLevel} ·{' '}
                            <span className="text-[#E2B46C]">{info.tierLabel}</span>
                          </div>
                        );
                      })()}
                    </div>
                    <span
                      className={`text-[11px] font-num shrink-0 ${
                        state.gateEmergencyMode === 'sealed' ? 'text-[#FCA5A5]' : 'text-[#6EE7B7]'
                      }`}
                    >
                      {state.gateEmergencyMode === 'sealed' ? 'حالة حصار' : 'أمين المخزن نشط'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center py-2 border-y border-[#D4A359]/15">
                    <div>
                      <div className="text-[10px] text-[#A89B86]">أدوات حرفية</div>
                      <div className="font-num text-sm font-bold text-[#FFF8EB]">
                        {warehouseSummary.craftedTools}
                      </div>
                    </div>
                    <div className="border-x border-[#D4A359]/15">
                      <div className="text-[10px] text-[#A89B86]">أسلحة وعتاد</div>
                      <div className="font-num text-sm font-bold text-[#E2E8F0]">
                        {warehouseSummary.forgedWeapons}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A89B86]">سبائك حديد</div>
                      <div className="font-num text-sm font-bold text-[#CBD5E1]">
                        {warehouseSummary.ironIngots}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#E2B46C]">
                      <span>أجنحة التخزين والمخزون الفعلي</span>
                      <span className="font-num text-[11px] text-[#A89B86]">
                        سعة القلعة م{warehouseSummary.keepLevel}
                      </span>
                    </div>
                    <div className="flex flex-col divide-y divide-[#D4A359]/10">
                      {warehouseSummary.storageBays.map((bay) => {
                        const barColor =
                          bay.inDepot < 1
                            ? 'bg-[#EF4444]/50'
                            : bay.fillPct >= 60
                            ? 'bg-[#6EE7B7]'
                            : bay.fillPct >= 25
                            ? 'bg-[#D4A359]'
                            : 'bg-[#F59E0B]';
                        const statusColor =
                          bay.inDepot < 1
                            ? 'text-[#FCA5A5]'
                            : bay.fillPct >= 60
                            ? 'text-[#6EE7B7]'
                            : bay.fillPct >= 25
                            ? 'text-[#E2B46C]'
                            : 'text-[#FBBF24]';
                        return (
                          <div key={bay.resourceKey} className="py-1.5 first:pt-0 last:pb-0">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => onSelectStructure(bay.sourceBuildingId)}
                                className="ctl-focus font-medium text-[#EDE6D8] hover:text-[#FBBF24] transition-colors text-right cursor-pointer rounded"
                              >
                                {bay.bayNameAr}
                              </button>
                              <div className="flex items-center gap-2 font-num shrink-0">
                                {bay.inTransit > 0 && (
                                  <span className="text-[10px] text-[#93C5FD]">
                                    +{bay.inTransit} بالطريق
                                  </span>
                                )}
                                <span className="text-[11px] text-[#FFF8EB]">
                                  {bay.inDepot} / {bay.capacity}
                                </span>
                                <span className={`text-[10px] ${statusColor}`}>
                                  {bay.statusLabelAr}
                                </span>
                              </div>
                            </div>
                            <div className="text-[10px] text-[#9D907B] mt-0.5">
                              {bay.storageMethodAr}
                            </div>
                            <div className="w-full h-1 bg-[#2A231D] rounded-full overflow-hidden mt-1">
                              <div
                                className={`h-full ${barColor} transition-all duration-300`}
                                style={{
                                  width: `${bay.inDepot < 1 ? 0 : Math.max(4, bay.fillPct)}%`,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 py-2 border-y border-[#D4A359]/15">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#E2B46C]">
                      <span>حركة قوافل وعربات التوريد</span>
                      <span className="font-num text-[11px] text-[#C8BCA8]">
                        نشطة {warehouseSummary.detailedRoutes.filter((r) => r.active).length} ·
                        احتياطية {warehouseSummary.reserveCartsCount}
                      </span>
                    </div>
                    {warehouseSummary.detailedRoutes.map((route) => (
                      <div
                        key={route.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-[#D8CEBE]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectStructure(route.facilityId)}
                          className="ctl-focus truncate text-right hover:text-[#FBBF24] cursor-pointer rounded"
                        >
                          {route.routeNameAr} ·{' '}
                          <span className="text-[#9D907B]">{route.unitLabelAr}</span>
                        </button>
                        <span
                          className={`font-num shrink-0 ${
                            route.blocked
                              ? 'text-[#FCA5A5]'
                              : route.active
                              ? 'text-[#6EE7B7]'
                              : 'text-[#9D907B]'
                          }`}
                        >
                          {route.phaseLabelAr}
                          {route.cargoAmount > 0 ? ` (${route.cargoAmount})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>

                  {(() => {
                    const lowestBay = [...warehouseSummary.storageBays].sort(
                      (a, b) => a.fillPct - b.fillPct
                    )[0];
                    return (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectStructure('forge_1')}
                          className="ctl ctl-block command-btn-dark"
                        >
                          <Hammer className="w-4 h-4 text-[#E2B46C]" />
                          <span>فتح المسبك</span>
                        </button>
                        {lowestBay && (
                          <button
                            type="button"
                            onClick={() => onSelectStructure(lowestBay.sourceBuildingId)}
                            className="ctl ctl-block command-btn-dark"
                          >
                            <ArrowLeftRight className="w-4 h-4 text-[#E2B46C]" />
                            <span>تفقد {RESOURCE_LABELS[lowestBay.resourceKey]}</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : selectedHouseMatch && selectedHouseIndex !== null ? (
                <div className="flex flex-col gap-3">
                  {(() => {
                    const bp = STAGE1_BLUEPRINTS[selectedHouseMatch];
                    const info = getStructureBlueprintInfo(selectedHouseMatch);
                    const residents = (state.citizenFamilies ?? []).filter(
                      (f) => f.assignedHouseIndex === selectedHouseIndex
                    );
                    const occupiedSeats = residents.reduce((sum, f) => sum + f.members, 0);
                    return (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <ArtIcon kind="house" size={64} active />
                          <div className="flex-1 min-w-0">
                            <h3 className="font-display text-lg font-bold text-[#FFF8EB]">
                              {bp?.labelAr ?? `بيت الرعية #${selectedHouseIndex}`}
                            </h3>
                            <p className="text-xs text-[#A89B86] mt-0.5 leading-relaxed">
                              مسكن خاص لعائلات الرعية يتسع لـ{' '}
                              <span className="font-num text-[#FFF8EB]">
                                {housingSummary.membersPerHouse}
                              </span>{' '}
                              أفراد وفق معادلة البناء.
                            </p>
                            {info && (
                              <div className="mt-1.5 text-[11px] text-[#C8BCA8] font-num">
                                {info.footprintText} · {info.areaSqM} م² · ارتفاع {info.heightMeters}{' '}
                                م
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-num font-bold text-[#6EE7B7] shrink-0">
                            {occupiedSeats}/{housingSummary.membersPerHouse} أفراد
                          </span>
                        </div>

                        <div className="pt-2 border-t border-[#D4A359]/15 flex flex-col gap-1.5">
                          <div className="text-xs font-semibold text-[#E2B46C]">
                            العائلات المقيمة بهذا البيت
                          </div>
                          {residents.length > 0 ? (
                            residents.map((fam) => (
                              <div
                                key={fam.id}
                                className="flex items-center justify-between text-xs text-[#EDE6D8] py-0.5"
                              >
                                <div>
                                  <span className="font-semibold text-[#FFF8EB]">{fam.surname}</span>
                                  <span className="text-[11px] text-[#A89B86] mr-1.5">
                                    · {fam.trade}
                                  </span>
                                </div>
                                <span className="font-num text-[#6EE7B7]">
                                  {fam.members} ({fam.adults}ب · {fam.children}ط · {fam.elders}ك)
                                </span>
                              </div>
                            ))
                          ) : (
                            <div className="text-[11px] text-[#A89B86]">
                              مسكن جاهز لاستقبال عائلة جديدة فور نمو السكان.
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#FFF8EB]">
                        نظرة عامة على القلعة
                      </h3>
                      <p className="text-[11px] text-[#A89B86] mt-0.5">
                        انقر على أي مبنى بالخريطة أو اختره من الدليل أدناه للمعاينة والترقية.
                      </p>
                    </div>
                    <Shield className="w-4 h-4 text-[#E2B46C] shrink-0" />
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 py-2 border-y border-[#D4A359]/15 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#A89B86]">قوة الدفاع</span>
                      <span className="font-num font-bold text-[#F3D28C]">{defenseRating}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#A89B86]">سلامة الأسوار</span>
                      <span className="font-num font-bold text-[#6EE7B7]">{wallPct}%</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#A89B86]">القوى العاملة</span>
                      <span className="font-num font-bold text-[#FFF8EB]">
                        {totalAssignedWorkers}/{popSummary.totalCitizens}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#A89B86]">البيوت</span>
                      <span
                        className={`font-num font-bold ${
                          housingSummary.needsNewHouse ? 'text-[#FCD34D]' : 'text-[#6EE7B7]'
                        }`}
                      >
                        {housingSummary.builtHouses}/{housingSummary.housesRequired}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['keep_main', 'القصبة'],
                        ['gate_south', 'البوابة'],
                        ['storage_yard', 'المخزن'],
                        ['forge_1', 'المسبك'],
                      ] as const
                    ).map(([sid, label]) => (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => onSelectStructure(sid)}
                        className="ctl ctl-sm command-btn-dark"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Clean Sub-View Switcher inside Structure Tab to Avoid Long Cluttered Scrolls */}
            <div className="ctl-seg ctl-seg-fill" role="group" aria-label="عرض الدرج">
              <button
                type="button"
                onClick={() => setStructureSubView('buildings')}
                aria-pressed={structureSubView === 'buildings'}
                className={`ctl-seg-item ${
                  structureSubView === 'buildings' ? 'is-active is-soft' : ''
                }`}
              >
                منشآت القلعة والتحصين
              </button>
              <button
                type="button"
                onClick={() => setStructureSubView('families')}
                aria-pressed={structureSubView === 'families'}
                className={`ctl-seg-item ${
                  structureSubView === 'families'
                    ? 'is-active is-soft'
                    : housingSummary.needsNewHouse
                    ? 'is-warn'
                    : ''
                }`}
              >
                الرعية والبيوت
                {housingSummary.needsNewHouse ? ` (عجز ${housingSummary.housingDeficit})` : ''}
              </button>
            </div>

            {structureSubView === 'buildings' ? (
              <div className="flex flex-col gap-3.5">
                {/* Economy & Command 2-Column Directory */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#E2B46C]">
                    <span>القصبة والمنشآت الاقتصادية</span>
                    <span className="font-num text-[11px] text-[#9D907B]">
                      العمال {totalAssignedWorkers}/{popSummary.totalCitizens}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {state.structures
                      .filter((s) =>
                        [
                          'keep_main',
                          'barracks_1',
                          'quarry_1',
                          'lumber_1',
                          'farm_1',
                          'forge_1',
                          'market_1',
                        ].includes(s.id)
                      )
                      .map((s) => {
                        const isEco = ['farm', 'quarry', 'lumber', 'forge', 'market'].includes(
                          s.type
                        );
                        const ecoStatus = isEco
                          ? getFacilitySourceStatus(
                              s.type as EconomicBuildingType,
                              state.worldSummary,
                              state.resources
                            )
                          : null;
                        const active = state.selectedStructureId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onSelectStructure(s.id)}
                            className={`ctl-focus text-right px-2.5 py-2 rounded-xl border text-xs flex flex-col gap-1 transition-all cursor-pointer ${
                              active
                                ? 'bg-[#2C231A] border-[#D4A359]/65 text-[#FFF8EB]'
                                : 'bg-[#1A1612] border-[#D4A359]/16 text-[#D8CEBE] hover:border-[#D4A359]/40'
                            }`}
                          >
                            <ArtIcon
                              kind={s.type}
                              size={52}
                              active={active}
                              muted={!s.built}
                              className="self-center"
                            />
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span className="font-medium truncate">{s.name}</span>
                              <span className="font-num text-[10px] font-bold text-[#E2B46C] shrink-0">
                                {s.built ? `م${s.level}` : 'بناء'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-[#9D907B] font-num">
                              {isEco ? (
                                <>
                                  <span>عمال {s.workersAssigned}</span>
                                  {ecoStatus?.mode === 'no_source' ? (
                                    <span className="text-[#FCA5A5]">
                                      {s.type === 'forge' ? 'بلا منجم' : 'بلا مصدر'}
                                    </span>
                                  ) : ecoStatus?.mode === 'imported_smithing' ? (
                                    <span className="text-[#FDE68A]">مستورد</span>
                                  ) : (
                                    <span className="text-[#6EE7B7]">نشط</span>
                                  )}
                                </>
                              ) : (
                                <span>
                                  {Math.round((s.hp / Math.max(1, s.maxHp)) * 100)}% متانة
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    <button
                      type="button"
                      onClick={() => onSelectStructure('storage_yard')}
                      className={`ctl-focus text-right px-2.5 py-2 rounded-xl border text-xs flex flex-col gap-1 transition-all cursor-pointer ${
                        isStorageYardSelected
                          ? 'bg-[#2C231A] border-[#D4A359]/65 text-[#FFF8EB]'
                          : 'bg-[#1A1612] border-[#D4A359]/16 text-[#D8CEBE] hover:border-[#D4A359]/40'
                      }`}
                    >
                      <ArtIcon kind="storage" size={52} active={isStorageYardSelected} className="self-center" />
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span className="font-medium truncate flex items-center gap-1">
                          <Package className="w-3 h-3 text-[#E2B46C] shrink-0" />
                          <span>خزن الموارد</span>
                        </span>
                        <span className="font-num text-[10px] font-bold text-[#6EE7B7] shrink-0">
                          5 أجنحة
                        </span>
                      </div>
                      <div className="text-[10px] text-[#9D907B] font-num">
                        {warehouseSummary.craftedTools} أداة · {warehouseSummary.forgedWeapons} سلاح
                      </div>
                    </button>
                  </div>
                </div>

                {/* Fortifications 2-Column Directory */}
                <div className="pt-2.5 border-t border-[#D4A359]/15 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#E2B46C]">
                    <span>التحصينات والأبراج وآلات الحصار</span>
                    <span className="font-num text-[11px] text-[#9D907B]">
                      الأسوار {wallPct}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {state.structures
                      .filter((s) =>
                        [
                          'gate_south',
                          'wall_south_west',
                          'wall_south_east',
                          'tower_sw',
                          'tower_se',
                          'mangonel_west',
                          'mangonel_east',
                          'oil_gate',
                        ].includes(s.id)
                      )
                      .map((s) => {
                        const hpPct = s.built
                          ? Math.round((s.hp / Math.max(1, s.maxHp)) * 100)
                          : 0;
                        const active = state.selectedStructureId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onSelectStructure(s.id)}
                            className={`ctl-focus text-right px-2.5 py-2 rounded-xl border text-xs flex flex-col gap-1 transition-all cursor-pointer ${
                              active
                                ? 'bg-[#2C231A] border-[#D4A359]/65 text-[#FFF8EB]'
                                : 'bg-[#1A1612] border-[#D4A359]/16 text-[#D8CEBE] hover:border-[#D4A359]/40'
                            }`}
                          >
                            <ArtIcon
                              kind={s.type}
                              size={52}
                              active={active}
                              muted={!s.built}
                              className="self-center"
                            />
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span className="font-medium truncate">{s.name}</span>
                              <span
                                className={`font-num text-[10px] font-bold shrink-0 ${
                                  s.built ? 'text-[#E2B46C]' : 'text-[#6EE7B7]'
                                }`}
                              >
                                {s.built ? `م${s.level}` : 'بناء'}
                              </span>
                            </div>
                            <div className="text-[10px] font-num text-[#9D907B]">
                              {s.built ? `متانة ${hpPct}%` : 'متاح للتشييد'}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            ) : (
              /* Families Split, Housing Equation & Population Growth/Mortality Ledger */
              <div className="flex flex-col gap-3">
                {/* Housing Equation Card */}
                <div
                  className={`p-3 rounded-xl border flex flex-col gap-2 ${
                    housingSummary.needsNewHouse
                      ? 'bg-[#3B1907]/70 border-[#F59E0B]/50'
                      : 'command-card-surface border-[#D4A359]/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E2B46C]">
                      <Home className="w-3.5 h-3.5" />
                      <span>معادلة البيوت والإيواء</span>
                    </div>
                    <span className="font-num text-[11px] text-[#C8BCA8]">
                      {housingSummary.builtHouses}/{housingSummary.housesRequired} بيت
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-num">
                    <span className="text-[#D8CEBE]">
                      ⌈{housingSummary.commonerPopulation} ÷ {housingSummary.membersPerHouse}⌉ ={' '}
                      <strong className="text-[#FFF8EB]">{housingSummary.housesRequired}</strong>{' '}
                      بيتاً
                    </span>
                    <span
                      className={`font-bold ${
                        housingSummary.needsNewHouse ? 'text-[#FCD34D]' : 'text-[#6EE7B7]'
                      }`}
                    >
                      سعة {housingSummary.housingCapacity} فرد
                    </span>
                  </div>

                  {housingSummary.needsNewHouse ? (
                    <div className="flex items-start gap-1.5 text-[11px] text-[#FDE68A] leading-relaxed">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                      <span>
                        احتياج لبناء{' '}
                        <strong className="font-num text-[#FFF8EB]">
                          {housingSummary.housingDeficit}
                        </strong>{' '}
                        {housingSummary.housingDeficit === 1 ? 'بيت' : 'بيوت'} لإيواء{' '}
                        <strong className="font-num text-[#FFF8EB]">
                          {housingSummary.unhousedCitizens}
                        </strong>{' '}
                        من الرعية بلا مأوى.
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6EE7B7]">
                      جميع عائلات الرعية مأواة ({housingSummary.occupancyPct}% إشغال · حد البيت التالي{' '}
                      {housingSummary.nextHouseThresholdPop} فرداً).
                    </div>
                  )}

                  {canBuildMoreHouses && (
                    <button
                      type="button"
                      onClick={onBuildHouse}
                      disabled={!canAffordHouse}
                      className={`ctl ctl-block ctl-between ctl-wrap ${
                        housingSummary.needsNewHouse ? 'command-btn-gold' : 'command-btn-dark'
                      }`}
                    >
                      <span>
                        تشييد بيت رعية #{housingSummary.builtHouses + 1} (+
                        {housingSummary.membersPerHouse} سعة)
                      </span>
                      <span className="font-num text-[10px] opacity-90">
                        {formatCostText(houseCost)}
                      </span>
                    </button>
                  )}
                </div>

                {/* Growth & Mortality Equations */}
                <div className="py-2.5 border-y border-[#D4A359]/15 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-[#E2B46C]">
                      <HeartPulse className="w-3.5 h-3.5" />
                      <span>معادلة النمو والوفيات اليومية</span>
                    </span>
                    <span
                      dir="ltr"
                      className={`font-num text-[11px] font-bold ${
                        popDynamics.netDailyChange >= 0 ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                      }`}
                    >
                      {popDynamics.netDailyChange >= 0
                        ? `+${popDynamics.netDailyChange}`
                        : popDynamics.netDailyChange}
                      /يوم
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-num">
                    <div className="p-2 rounded-lg bg-[#191511] border border-[#2D9D6A]/30">
                      <div className="text-[#A89B86]">النمو السكاني</div>
                      <div dir="ltr" className="text-right font-bold text-[#6EE7B7]">
                        +{popDynamics.dailyBirthRate} / يوم
                      </div>
                      <div className="text-[10px] text-[#9D907B] mt-0.5 leading-tight">
                        غذاء ×{popDynamics.growthFactors.nutritionFactor} · سكن ×
                        {popDynamics.growthFactors.housingFactor} · معنويات ×
                        {popDynamics.growthFactors.moraleFactor}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#191511] border border-[#EF4444]/30">
                      <div className="text-[#A89B86]">الوفيات اليومية</div>
                      <div dir="ltr" className="text-right font-bold text-[#FCA5A5]">
                        -{popDynamics.dailyDeathRate} / يوم
                      </div>
                      <div className="text-[10px] text-[#9D907B] mt-0.5 leading-tight">
                        طبيعي {popDynamics.mortalityFactors.naturalDeaths} · عراء{' '}
                        {popDynamics.mortalityFactors.exposureDeaths}
                        {popDynamics.mortalityFactors.famineDeaths > 0
                          ? ` · مجاعة ${popDynamics.mortalityFactors.famineDeaths}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-num text-[#B6A993]">
                    <span>
                      المواليد <strong className="text-[#6EE7B7]">{popDynamics.totalBirths}</strong>{' '}
                      (أمس +{popDynamics.lastDayBirths})
                    </span>
                    <span>
                      الوفيات <strong className="text-[#FCA5A5]">{popDynamics.totalDeaths}</strong>{' '}
                      (أمس -{popDynamics.lastDayDeaths})
                    </span>
                  </div>
                </div>

                {/* Families Split List */}
                <div className="flex flex-col gap-2">
                  <div className="ctl-seg ctl-seg-fill" role="group" aria-label="تصفية العائلات">
                    <button
                      type="button"
                      onClick={() => setFamilyViewFilter('all')}
                      aria-pressed={familyViewFilter === 'all'}
                      className={`ctl-seg-item ${familyViewFilter === 'all' ? 'is-active' : ''}`}
                    >
                      الكل ({housingSummary.totalPopulationWithRoyals})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFamilyViewFilter('royal')}
                      aria-pressed={familyViewFilter === 'royal'}
                      className={`ctl-seg-item ${familyViewFilter === 'royal' ? 'is-active' : ''}`}
                    >
                      الحاكمة ({housingSummary.royalFamilyCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFamilyViewFilter('citizens')}
                      aria-pressed={familyViewFilter === 'citizens'}
                      className={`ctl-seg-item ${familyViewFilter === 'citizens' ? 'is-active' : ''}`}
                    >
                      الرعية ({(state.citizenFamilies ?? []).length})
                    </button>
                  </div>

                  {(familyViewFilter === 'all' || familyViewFilter === 'royal') && (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F3D28C]">
                        <Crown className="w-3 h-3" />
                        <span>العائلة الحاكمة (القصبة الملكية)</span>
                      </div>
                      <div className="divide-y divide-[#D4A359]/10">
                        {(state.royalFamily ?? []).map((member) => (
                          <div
                            key={member.id}
                            className="flex items-center justify-between text-[11px] py-1"
                          >
                            <div className="min-w-0">
                              <span className="text-[#FFF8EB] font-medium">{member.name}</span>
                              <span className="text-[10px] text-[#A89B86] mr-1.5">
                                · {member.title}
                              </span>
                            </div>
                            <span className="font-num text-[10px] text-[#E2B46C] shrink-0">
                              {member.age} عاماً
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(familyViewFilter === 'all' || familyViewFilter === 'citizens') && (
                    <div className="flex flex-col gap-1 max-h-52 overflow-y-auto pl-1">
                      <div className="text-[11px] font-semibold text-[#E2B46C]">
                        عائلات الرعية ({housingSummary.commonerPopulation} فرداً)
                      </div>
                      <div className="flex flex-col divide-y divide-[#D4A359]/10">
                        {(state.citizenFamilies ?? []).map((fam) => (
                          <button
                            key={fam.id}
                            type="button"
                            onClick={() => {
                              if (fam.assignedHouseIndex) {
                                onSelectStructure(`house_${fam.assignedHouseIndex}`);
                              }
                            }}
                            className="ctl-focus w-full text-right flex items-center justify-between text-[11px] py-1.5 px-1.5 hover:bg-[#241D17] rounded-lg cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-[#FFF8EB] font-medium truncate">
                                {fam.surname}{' '}
                                <span className="text-[10px] text-[#9D907B]">· {fam.trade}</span>
                              </div>
                              <div className="text-[10px] font-num text-[#A89B86]">
                                {fam.members} أفراد ({fam.adults} بالغ · {fam.children} طفل ·{' '}
                                {fam.elders} كبير)
                              </div>
                            </div>
                            <span
                              className={`font-num text-[10px] shrink-0 mr-2 ${
                                fam.assignedHouseIndex ? 'text-[#6EE7B7]' : 'text-[#FCD34D]'
                              }`}
                            >
                              {fam.assignedHouseIndex ? `بيت #${fam.assignedHouseIndex}` : 'بلا مأوى'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'barracks' && (
          <div className="flex flex-col gap-3">
            {/* Tactical Command Buttons */}
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => onOpenAttackCampaign()}
                className="ctl ctl-block ctl-wrap command-btn-crimson"
              >
                <Swords className="w-4 h-4" />
                <span>
                  {state.activeCampaign
                    ? 'متابعة الحملة العسكرية الجارية'
                    : 'شن هجوم بالجيش على القلاع المجاورة'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleSally}
                aria-pressed={state.sallyActive}
                className={`ctl ctl-block ctl-wrap ${
                  state.sallyActive ? 'command-btn-crimson' : 'command-btn-dark'
                }`}
              >
                <ShieldAlert className="w-4 h-4 text-[#E2B46C]" />
                <span>
                  {state.sallyActive
                    ? 'أمر التراجع: إعادة الفرسان لداخل البوابة'
                    : 'هجوم مضاد: خروج الفرسان لتحطيم الكباش'}
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleRallyMode}
                aria-pressed={Boolean(rallyMode)}
                className={`ctl ctl-block ctl-wrap ${rallyMode ? 'command-btn-crimson' : 'command-btn-dark'}`}
              >
                <Flag className="w-4 h-4 text-[#E2B46C]" />
                <span>
                  {rallyMode
                    ? 'انقر على أرض مفتوحة داخل القلعة لتحديد نقطة التجمع (اضغط للإلغاء)'
                    : 'تحديد نقطة تجمع الجنود'}
                </span>
              </button>
            </div>

            <MercenaryPanel state={state} onHire={onHireMercenary} />
            <DefensePanel state={state} onBuild={onBuildDefense} />

            {/* Evacuation & Readiness Strip */}
            <div className="py-2.5 border-y border-[#D4A359]/15 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] font-num text-[#C8BCA8]">
                <span className="font-semibold text-[#E2B46C]">حماية السكان</span>
                <span>
                  محتمون {evacSummary.shelteredCount} · معرضون {evacSummary.outsideAtRiskCount} ·
                  ضحايا {evacSummary.casualtiesCount}
                </span>
              </div>
              <button
                type="button"
                onClick={onOrderEvacuation}
                aria-pressed={state.evacuationOrdered}
                className={`ctl ctl-block ctl-wrap ctl-amber ${state.evacuationOrdered ? 'is-on' : ''}`}
              >
                {state.evacuationOrdered
                  ? state.units.some((u) => u.faction === 'enemy' && u.hp > 0)
                    ? 'تأكيد نفير الإخلاء للقصبة'
                    : 'إلغاء النفير وعودة السكان'
                  : 'نفير إخلاء السكان للقصبة'}
              </button>

              <div className="pt-2 border-t border-[#D4A359]/12 flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#E2B46C]">جاهزية التجنيد بالمخازن</span>
                  <span
                    className={`font-num text-[11px] font-bold ${
                      popSummary.availableRecruits > 0 ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    متاح {popSummary.availableRecruits} / {popSummary.totalCitizens}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] font-num text-[#C8BCA8]">
                  <span>
                    الأسلحة{' '}
                    <strong
                      className={popSummary.forgedWeapons > 0 ? 'text-[#FFF8EB]' : 'text-[#FCA5A5]'}
                    >
                      {popSummary.forgedWeapons}
                    </strong>
                    {' · '}الأدوات{' '}
                    <strong
                      className={popSummary.craftedTools >= 2 ? 'text-[#FFF8EB]' : 'text-[#FCA5A5]'}
                    >
                      {popSummary.craftedTools}
                    </strong>
                  </span>
                  <span>
                    الذهب <strong className="text-[#FBBF24]">{Math.floor(state.resources.gold)}</strong>
                    {' · '}المؤن{' '}
                    <strong className="text-[#6EE7B7]">{Math.floor(state.resources.food)}</strong>
                  </span>
                </div>
                {!popSummary.barracksReady && (
                  <div className="text-[11px] text-[#FCA5A5]">
                    ثكنات الجند مدمرة — رمّمها أولاً لاستئناف التجنيد.
                  </div>
                )}
                {(popSummary.forgedWeapons < 2 || popSummary.craftedTools < 2) && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectStructure('forge_1');
                      onChangeTab('structure');
                    }}
                    className="ctl-focus text-right text-[11px] text-[#F3D28C] hover:text-[#FFF8EB] underline underline-offset-4 cursor-pointer rounded"
                  >
                    توجيه عمال إلى المسبك والحدادة لتصنيع الأسلحة والأدوات
                  </button>
                )}
              </div>
            </div>

            {/* Training Queue */}
            {state.trainingQueue.length > 0 && (
              <div className="command-card-surface p-2.5 rounded-xl border border-[#D4A359]/20 flex flex-col gap-1.5">
                <div className="text-[11px] font-semibold text-[#E2B46C]">
                  قيد التدريب في الثكنات
                </div>
                {state.trainingQueue.map((order) => (
                  <div key={order.id} className="flex items-center justify-between text-xs">
                    <span className="text-[#EDE6D8] inline-flex items-center gap-1.5">
                      <ArtIcon kind={order.soldierType} size={22} />
                      {SOLDIER_SPECS[order.soldierType].name}
                    </span>
                    <span className="font-num text-[#B6A993]">{Math.ceil(order.remainingSec)}ث</span>
                  </div>
                ))}
              </div>
            )}

            {/* Soldier Recruitment Cards */}
            {(Object.keys(SOLDIER_SPECS) as SoldierType[]).map((type) => {
              const spec = SOLDIER_SPECS[type];
              const effectiveCost = getEffectiveSoldierCost(state, type);
              const hasHorseDiscount =
                type === 'cavalry' &&
                (effectiveCost.gold ?? 0) < (spec.cost.gold ?? 0);
              const elig = checkRecruitmentEligibility(state, type);
              const gearText =
                spec.weaponsRequired > 0
                  ? `${spec.weaponsRequired} ${spec.weaponsRequired === 1 ? 'سلاح' : 'أسلحة'}`
                  : `${spec.toolsRequired} أداة حرفية`;
              const gearMet = elig.missing.weapons === 0 && elig.missing.tools === 0;
              const popMet = elig.missing.population === 0;
              const costMet =
                elig.missing.gold === 0 &&
                elig.missing.wood === 0 &&
                elig.missing.iron === 0 &&
                elig.missing.food === 0;
              return (
                <div
                  key={type}
                  className="command-card-surface p-3 rounded-xl border border-[#D4A359]/20 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-3">
                    <ArtIcon kind={type} size={72} active={elig.ok} />
                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-base font-bold text-[#FFF8EB]">
                          {spec.name}
                        </span>
                        <span className="text-xs font-num font-bold text-[#E2B46C] shrink-0">
                          الحالي: {soldierCounts[type]}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A89B86] leading-relaxed">{spec.role}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-num">
                    <span className={popMet ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                      السكان: {spec.populationCost} {popMet ? 'متوفر' : '(ناقص)'}
                    </span>
                    <span className="text-[#8E816D]">·</span>
                    <span className={gearMet ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                      العتاد: {gearText} {gearMet ? 'متوفر' : '(ناقص)'}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] font-num ${
                      costMet ? 'text-[#D8CEBE]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    التكلفة: {formatCostText(effectiveCost)}
                    {hasHorseDiscount && (
                      <span className="text-[#D8A8FF] mr-1.5">(تخفيض مراعي الخيول)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#9D907B]">
                    الإعاشة: {spec.foodUpkeepPerMin} مؤن/يوم · {spec.goldUpkeepPerMin} ذهب/يوم
                  </div>
                  <button
                    type="button"
                    onClick={() => onTrainSoldier(type)}
                    disabled={!elig.ok}
                    className="ctl ctl-block ctl-wrap command-btn-gold"
                  >
                    {elig.ok ? `تجنيد ${spec.name}` : `غير متاح: ${elig.reasons[0]}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold text-[#E2B46C]">
                عقيدة المستشار التلقائي
              </div>
              <p className="text-[11px] text-[#A89B86] leading-relaxed">
                يدير توزيع العمال وترميم الأسوار وتدريب الجنود تلقائياً وفق العقيدة المختارة:
              </p>
              <div className="grid grid-cols-1 gap-1.5 mt-0.5">
                {(
                  [
                    ['balanced_defense', 'توازن دفاعي (تأمين المؤن والأسوار)'],
                    ['adaptive', 'تكيفي ذكي (يرصد التهديدات ويرد تلقائياً)'],
                    ['total_war', 'تعبئة عسكرية قصوى (تركيز الرماة والفرسان)'],
                    ['economic_boom', 'ازدهار اقتصادي (توسيع الحقول والأسواق)'],
                    ['off', 'إيقاف التدخل التلقائي (تحكم يدوي كامل)'],
                  ] as Array<[AIDoctrine, string]>
                ).map(([doc, label]) => {
                  const selected = state.aiDoctrine === doc;
                  return (
                    <button
                      key={doc}
                      type="button"
                      onClick={() => onSetDoctrine(doc)}
                      aria-pressed={selected}
                      className={`ctl-focus w-full text-right px-3 py-2.5 rounded-xl border text-xs transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        selected
                          ? 'command-btn-gold font-bold border-transparent'
                          : 'bg-[#191511] border-[#D4A359]/18 text-[#D8CEBE] hover:border-[#D4A359]/45'
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full border shrink-0 ${
                          selected
                            ? 'bg-[#12100E] border-[#12100E]'
                            : 'border-[#D4A359]/45'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Strategic Analysis */}
            <div className="pt-3 border-t border-[#D4A359]/15 flex flex-col gap-2">
              <button
                type="button"
                onClick={requestGeminiSteward}
                disabled={stewardLoading}
                aria-busy={stewardLoading}
                className="ctl ctl-block command-btn-dark"
              >
                {stewardLoading ? 'جاري تحليل القلعة...' : 'تحليل استراتيجي فوري للقلعة'}
              </button>

              {stewardError && (
                <div className="p-2.5 rounded-xl bg-[#9E2A2B]/25 border border-[#EF4444]/40 text-xs text-[#FCA5A5]">
                  {stewardError}
                </div>
              )}

              {stewardAdvice && (
                <div className="command-card-surface p-3 rounded-xl border border-[#D4A359]/25 flex flex-col gap-2.5">
                  <p className="text-xs text-[#EDE6D8] leading-relaxed">{stewardAdvice.summary}</p>
                  {stewardAdvice.recommendations.map((rec, i) => (
                    <div
                      key={i}
                      className="pt-2 border-t border-[#D4A359]/15 flex flex-col gap-1.5"
                    >
                      <div className="text-xs font-semibold text-[#F3D28C]">{rec.title}</div>
                      <div className="text-[11px] text-[#A89B86]">{rec.reason}</div>
                      <button
                        type="button"
                        onClick={() => onExecuteStewardAction(rec.actionType)}
                        className="ctl ctl-sm command-btn-gold self-start"
                      >
                        تنفيذ التوصية
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Military Techs Acquired */}
            <div className="pt-3 border-t border-[#D4A359]/15 flex flex-col gap-2">
              <div className="text-xs font-semibold text-[#E2B46C]">الخبرات العسكرية المكتسبة</div>
              {state.unlockedTechs.length === 0 ? (
                <p className="text-[11px] text-[#847764] leading-relaxed">
                  تحالف مع الممالك المجاورة واطلب تبادل الخبرات في قاعة العرش لاكتساب تقنيات عسكرية
                  متقدمة.
                </p>
              ) : (
                state.unlockedTechs.map((tid) => (
                  <div
                    key={tid}
                    className="p-2.5 rounded-xl bg-[#151A17] border border-[#2D9D6A]/35 text-xs"
                  >
                    <div className="font-semibold text-[#6EE7B7]">{MILITARY_TECHS[tid].name}</div>
                    <div className="text-[11px] text-[#B6A993] mt-0.5">
                      {MILITARY_TECHS[tid].desc}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'folk' && (
          <CivicPanel state={state} onBuildCivic={onBuildCivic} onSetTax={onSetTax} />
        )}

        {activeTab === 'trade' && (
          <div className="flex flex-col gap-3.5">
            {state.worldSummary && (
              <div className="py-2 border-b border-[#D4A359]/15 flex flex-col gap-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#E2B46C]">
                    تقييم أرضك (#{state.seed})
                  </span>
                  <span className="font-num text-[#6EE7B7] font-bold">
                    {state.worldSummary.luckGrade}
                  </span>
                </div>
                <div className="text-[#C8BCA8] font-num">
                  ثروة المنطقة {state.worldSummary.wealthScore} · إنتاج المؤن ×
                  {state.worldSummary.modifiers.food} · الحديد ×{state.worldSummary.modifiers.iron}
                </div>
              </div>
            )}

            {/* Kingdom Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[#E2B46C]">الممالك والمدن المجاورة</div>
              <div className="grid grid-cols-1 gap-1.5">
                {state.kingdoms.map((k) => {
                  const selected = selectedKingdom.id === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => onSelectKingdom(k.id)}
                      aria-pressed={selected}
                      className={`ctl-focus w-full text-right px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-all ${
                        selected
                          ? 'bg-[#2C231A] border-[#D4A359]/65 text-[#FFF8EB]'
                          : 'bg-[#191511] border-[#D4A359]/16 text-[#D8CEBE] hover:border-[#D4A359]/40'
                      }`}
                    >
                      <span className="font-semibold truncate">{k.name}</span>
                      <span
                        className={`font-num text-[11px] shrink-0 ${
                          k.occupied
                            ? 'text-[#93C5FD]'
                            : k.stance === 'hostile' || k.stance === 'war'
                            ? 'text-[#FCA5A5]'
                            : k.treaties.alliance
                            ? 'text-[#6EE7B7]'
                            : 'text-[#E2B46C]'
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
                  );
                })}
              </div>
            </div>

            {/* Selected Kingdom Diplomacy & Military Campaign CTAs */}
            <div className="command-card-surface p-3 rounded-xl border border-[#D4A359]/22 flex flex-col gap-2">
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
                  تخضع هذه القلعة لحاميتك ({selectedKingdom.garrisonAssigned ?? 0} جندياً) وتدفع خراجاً
                  يومياً (
                  {selectedKingdom.specialtyKey === 'gold'
                    ? '+30 ذهب'
                    : `+18 ذهب و+12 ${RESOURCE_LABELS[selectedKingdom.specialtyKey]}`}
                  ).
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDiplomacy(selectedKingdom.id)}
                    className="ctl ctl-block command-btn-gold"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>مفاوضة الملك</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAttackCampaign(selectedKingdom.id)}
                    className="ctl ctl-block command-btn-crimson"
                  >
                    <Swords className="w-4 h-4 shrink-0" />
                    <span>مهاجمة القلعة</span>
                  </button>
                </div>
              )}
            </div>

            {/* Regional Trade Caravan Form */}
            <div className="command-card-surface p-3 rounded-xl border border-[#D4A359]/22 flex flex-col gap-2.5">
              <div className="text-xs font-semibold text-[#E2B46C]">
                تسيير قافلة تجارية إقليمية
              </div>
              {!selectedKingdom.occupied &&
              (selectedKingdom.stance === 'hostile' || selectedKingdom.stance === 'war') ? (
                <p className="text-xs text-[#FCA5A5] leading-relaxed">
                  الطرق التجارية مغلقة مع {selectedKingdom.name} بسبب العداء. افتح قاعة العرش لعقد
                  معاهدة سلام أولاً.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-[#A89B86]">ترسل القافلة</span>
                      <select
                        value={tradeGive}
                        onChange={(e) => setTradeGive(e.target.value as ResourceKey)}
                        className="ctl-field"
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
                        className="ctl-field"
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
                    <div className="ctl-seg" role="group" aria-label="الكمية المرسلة">
                      {[40, 60, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTradeAmount(amt)}
                          aria-pressed={tradeAmount === amt}
                          className={`ctl-seg-item font-num ${tradeAmount === amt ? 'is-active' : ''}`}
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
                    className="ctl ctl-block ctl-wrap ctl-green"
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
