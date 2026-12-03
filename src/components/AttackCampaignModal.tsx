import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Crosshair,
  Crown,
  Flag,
  Flame,
  Minus,
  Plus,
  Shield,
  ShieldAlert,
  Swords,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import { RESOURCE_LABELS, SOLDIER_SPECS } from '../data/gameData';
import {
  combatTroopCount,
  computeCampaignCost,
  computeCarryCapacity,
  computeKingdomDefenseProfile,
  computeRemainingHomeProjection,
  previewDiplomaticImpact,
  previewVictoryChoices,
  totalTroopCount,
} from '../engine/campaign';
import { computeSoldierCounts } from '../engine/simulation';
import type {
  ActiveCampaign,
  CampaignBattleReport,
  CampaignTargetPriority,
  CampaignVictoryDecision,
  GameState,
  Kingdom,
  ResourceKey,
  SoldierType,
} from '../types/game';

interface AttackCampaignModalProps {
  state: GameState;
  initialKingdomId: string | null;
  onClose: () => void;
  onLaunchCampaign: (
    kingdomId: string,
    dispatched: Record<SoldierType, number>
  ) => { ok: boolean; error?: string };
  onSetPriority: (priority: CampaignTargetPriority) => void;
  onRetreat: () => void;
  onResolveVictoryDecision: (decision: CampaignVictoryDecision) => void;
  onDismissReport: () => void;
}

const SOLDIER_TYPES: SoldierType[] = ['spearman', 'archer', 'cavalry', 'engineer'];

export const AttackCampaignModal: React.FC<AttackCampaignModalProps> = ({
  state,
  initialKingdomId,
  onClose,
  onLaunchCampaign,
  onSetPriority,
  onRetreat,
  onResolveVictoryDecision,
  onDismissReport,
}) => {
  const available = computeSoldierCounts(state.units);

  const firstAttackable =
    state.kingdoms.find((k) => !k.occupied)?.id ?? state.kingdoms[0].id;
  const preferredTarget =
    initialKingdomId ?? state.selectedKingdomId ?? state.kingdoms[3]?.id ?? firstAttackable;
  const preferredObj = state.kingdoms.find((k) => k.id === preferredTarget);

  const [targetId, setTargetId] = useState<string>(
    preferredObj && !preferredObj.occupied ? preferredObj.id : firstAttackable
  );
  const [dispatched, setDispatched] = useState<Record<SoldierType, number>>(() => ({
    spearman: Math.min(available.spearman, Math.max(0, Math.floor(available.spearman * 0.6))),
    archer: Math.min(available.archer, Math.max(0, Math.floor(available.archer * 0.5))),
    cavalry: Math.min(available.cavalry, Math.max(0, Math.ceil(available.cavalry * 0.65))),
    engineer: Math.min(available.engineer, available.engineer > 0 ? 1 : 0),
  }));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeCampaign = state.activeCampaign;
  const report = !activeCampaign ? state.lastCampaignReport : null;

  // Clamp dispatched counts if available garrison changes while modal is open
  const clampedDispatched: Record<SoldierType, number> = {
    spearman: Math.min(dispatched.spearman, available.spearman),
    archer: Math.min(dispatched.archer, available.archer),
    cavalry: Math.min(dispatched.cavalry, available.cavalry),
    engineer: Math.min(dispatched.engineer, available.engineer),
  };

  const selectedKingdom =
    state.kingdoms.find((k) => k.id === (activeCampaign?.kingdomId ?? targetId)) ??
    state.kingdoms[0];

  const adjustTroop = (type: SoldierType, delta: number) => {
    setErrorMsg(null);
    setDispatched((prev) => ({
      ...prev,
      [type]: Math.max(0, Math.min(available[type], prev[type] + delta)),
    }));
  };

  const applyBalancedPreset = () => {
    setErrorMsg(null);
    setDispatched({
      spearman: Math.floor(available.spearman * 0.65),
      archer: Math.floor(available.archer * 0.6),
      cavalry: Math.ceil(available.cavalry * 0.66),
      engineer: available.engineer > 0 ? 1 : 0,
    });
  };

  const handleLaunch = () => {
    const res = onLaunchCampaign(selectedKingdom.id, clampedDispatched);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'تعذر إطلاق الحملة.');
    } else {
      setErrorMsg(null);
    }
  };

  // Mode B: Battle Report Screen
  if (report) {
    return (
      <BattleReportView
        report={report}
        onClose={() => {
          onDismissReport();
          onClose();
        }}
      />
    );
  }

  // Mode D: Post-Victory Decision Screen (Occupy vs Loot)
  if (activeCampaign && activeCampaign.phase === 'awaiting_decision') {
    const k =
      state.kingdoms.find((item) => item.id === activeCampaign.kingdomId) ??
      selectedKingdom;
    return (
      <VictoryDecisionView
        state={state}
        campaign={activeCampaign}
        kingdom={k}
        onClose={onClose}
        onResolve={onResolveVictoryDecision}
      />
    );
  }

  // Mode A: Active Campaign & Live Siege View
  if (activeCampaign) {
    const k =
      state.kingdoms.find((item) => item.id === activeCampaign.kingdomId) ??
      selectedKingdom;
    return (
      <LiveCampaignView
        campaign={activeCampaign}
        kingdom={k}
        onClose={onClose}
        onSetPriority={onSetPriority}
        onRetreat={onRetreat}
      />
    );
  }

  // Mode C: Campaign Preparation & Launch Screen
  const defenseProfile = computeKingdomDefenseProfile(
    selectedKingdom,
    state.day,
    state.kingdomRaidedAtDay?.[selectedKingdom.id]
  );
  const diplomaticImpact = previewDiplomaticImpact(selectedKingdom);
  const campaignCost = computeCampaignCost(clampedDispatched);
  const carryCap = computeCarryCapacity(clampedDispatched);
  const homeProjection = computeRemainingHomeProjection(state, clampedDispatched);
  const canAffordSupplies =
    state.resources.food >= campaignCost.food && state.resources.gold >= campaignCost.gold;
  const hasCombatTroops = combatTroopCount(clampedDispatched) > 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-black/78 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[96vw] sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#181411] border border-[#D4A359]/40 shadow-2xl text-[#EDE6D8]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 bg-[#14110E] border-b border-[#D4A359]/20">
          <div className="flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-[#EF4444] shrink-0" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFF8EB]">
                تجهيز حملة عسكرية على القلاع
              </h2>
              <p className="text-[11px] text-[#A89B86]">
                اختر القلعة المستهدفة وحجم الجيش الزاحف مع موازنة الحامية المتبقية بالحصن
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحملة"
            className="p-2 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-[#D8CEBE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 flex flex-col gap-4">
          {/* Target Kingdom Selection */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-[#D4A359]">القلعة المستهدفة</div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {state.kingdoms.map((k) => {
                const isSel = k.id === selectedKingdom.id;
                const isOccupied = Boolean(k.occupied);
                const isHostile = k.stance === 'hostile' || k.stance === 'war';
                return (
                  <button
                    key={k.id}
                    type="button"
                    disabled={isOccupied}
                    onClick={() => {
                      setErrorMsg(null);
                      setTargetId(k.id);
                    }}
                    className={`p-2.5 rounded-xl border text-right transition-colors flex flex-col gap-1 ${
                      isOccupied
                        ? 'bg-[#121D2D]/80 border-[#3B82F6]/35 text-[#93C5FD] opacity-75 cursor-not-allowed'
                        : isSel
                        ? 'bg-[#2B221D] border-[#D4A359] text-[#FFF8EB] cursor-pointer'
                        : 'bg-[#1D1916] border-[#D4A359]/20 text-[#C8BCA8] hover:border-[#D4A359]/50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{k.name}</span>
                      {isOccupied ? (
                        <Crown className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: k.color }}
                        />
                      )}
                    </div>
                    <div className="text-[10px] text-[#A89B86] flex items-center justify-between">
                      <span>{isOccupied ? `حامية: ${k.garrisonAssigned ?? 0}` : `القوة: ${k.militaryPower}`}</span>
                      <span
                        className={
                          isOccupied
                            ? 'text-[#60A5FA] font-semibold'
                            : isHostile
                            ? 'text-[#FCA5A5]'
                            : 'text-[#FCD34D]'
                        }
                      >
                        {isOccupied
                          ? 'محتلة'
                          : k.treaties.alliance
                          ? 'حليف'
                          : k.treaties.peace
                          ? 'سلام'
                          : isHostile
                          ? 'عدائي'
                          : 'محايد'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Scout Intel + Diplomatic Consequences */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#14110E] border border-[#D4A359]/25 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#F3D28C]">
                  استطلاع حصن {selectedKingdom.name}
                </span>
                <span className="text-[11px] font-semibold text-[#D8CEBE]">
                  {defenseProfile.estimatedDifficultyLabel}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center bg-[#1D1916] p-2 rounded-lg text-[11px]">
                <div>
                  <div className="text-[#9D907B]">البوابة</div>
                  <div className="font-num font-bold text-[#FFF8EB]">{defenseProfile.gateMaxHp}</div>
                </div>
                <div>
                  <div className="text-[#9D907B]">رماة السور</div>
                  <div className="font-num font-bold text-[#FFF8EB]">{defenseProfile.archersMaxHp}</div>
                </div>
                <div>
                  <div className="text-[#9D907B]">الحامية</div>
                  <div className="font-num font-bold text-[#FFF8EB]">{defenseProfile.garrisonMaxHp}</div>
                </div>
              </div>
              <div className="text-[11px] text-[#B6A993]">
                الغنائم المتوفرة بالخزائن:{' '}
                <span className="text-[#FDE68A] font-num">
                  {defenseProfile.lootPool.gold} ذهب · {defenseProfile.lootPool.iron} حديد ·{' '}
                  {defenseProfile.lootPool.stone} حجر · {defenseProfile.lootPool.food} مؤن
                </span>
              </div>
            </div>

            <div
              className={`p-3.5 rounded-xl border flex flex-col gap-1.5 ${
                diplomaticImpact.brokenTreaties.length > 0
                  ? 'bg-[#451A1A]/55 border-[#EF4444]/50'
                  : 'bg-[#14110E] border-[#D4A359]/25'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#FCA5A5]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>التبعات الدبلوماسية</span>
              </div>
              <p className="text-[11px] text-[#EDE6D8] leading-relaxed">
                {diplomaticImpact.brokenTreaties.length > 0 ? (
                  <>
                    تحذير: الهجوم سينقض{' '}
                    <strong className="text-[#FCA5A5]">
                      {diplomaticImpact.brokenTreaties.join(' و')}
                    </strong>{' '}
                    ويعلن الحرب المفتوحة، مما يخفض العلاقة بمقدار{' '}
                    <span dir="ltr" className="font-num font-bold text-[#FCA5A5]">
                      {diplomaticImpact.totalRelationDrop}
                    </span>
                    .
                  </>
                ) : (
                  <>
                    الهجوم على {selectedKingdom.name} يشعل الحرب المفتوحة (أثر العلاقة{' '}
                    <span dir="ltr" className="font-num font-bold text-[#FCD34D]">
                      {diplomaticImpact.totalRelationDrop}
                    </span>
                    ) وقد يدفعهم لغزو مضاد.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Troop Selection Grid */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#D4A359]">
                تشكيل قوات الحملة الزاحفة
              </span>
              <button
                type="button"
                onClick={applyBalancedPreset}
                className="px-2.5 py-1 rounded-lg bg-[#27221D] hover:bg-[#352E27] border border-[#D4A359]/30 text-[11px] font-semibold text-[#F3D28C] cursor-pointer"
              >
                تشكيلة متوازنة (حفظ الحامية)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SOLDIER_TYPES.map((type) => {
                const spec = SOLDIER_SPECS[type];
                const avail = available[type];
                const chosen = clampedDispatched[type];
                return (
                  <div
                    key={type}
                    className="p-3 rounded-xl bg-[#1D1916] border border-[#D4A359]/20 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-[#FFF8EB]">{spec.name}</div>
                        <div className="text-[10px] text-[#9D907B]">
                          المتاح بالحامية: <span className="font-num text-[#EDE6D8]">{avail}</span>
                        </div>
                      </div>
                      <div className="text-base font-num font-bold text-[#D4A359]">
                        {chosen} / {avail}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => adjustTroop(type, -1)}
                          disabled={chosen <= 0}
                          className="p-1.5 rounded bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustTroop(type, 1)}
                          disabled={chosen >= avail}
                          className="p-1.5 rounded bg-[#27221D] hover:bg-[#352E27] disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() =>
                            setDispatched((p) => ({ ...p, [type]: Math.floor(avail / 2) }))
                          }
                          className="px-2 py-1 rounded bg-[#14110E] hover:bg-[#27221D] text-[#D8CEBE] cursor-pointer"
                        >
                          نصف
                        </button>
                        <button
                          type="button"
                          onClick={() => setDispatched((p) => ({ ...p, [type]: avail }))}
                          className="px-2 py-1 rounded bg-[#14110E] hover:bg-[#27221D] text-[#D8CEBE] cursor-pointer"
                        >
                          الكل
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Remaining Home Garrison Warning + Provisions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-[#14110E] border border-[#D4A359]/25 text-xs">
            <div className="flex flex-col gap-1">
              <div className="text-[#D4A359] font-semibold flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                <span>الحامية المتبقية للدفاع عن قلعتك</span>
              </div>
              <div className="text-[11px] text-[#EDE6D8]">
                رماح <strong className="font-num">{homeProjection.remainingSoldiers.spearman}</strong> ·
                رماة <strong className="font-num">{homeProjection.remainingSoldiers.archer}</strong> ·
                فرسان <strong className="font-num">{homeProjection.remainingSoldiers.cavalry}</strong> ·
                مهندسون <strong className="font-num">{homeProjection.remainingSoldiers.engineer}</strong>
              </div>
              <div className="text-[11px] text-[#B6A993]">
                مؤشر الجيش المتبقي بالحصن:{' '}
                <strong
                  className={`font-num ${
                    homeProjection.remainingArmyIndex < 60 ? 'text-[#FCA5A5]' : 'text-[#6EE7B7]'
                  }`}
                >
                  {homeProjection.remainingArmyIndex}
                </strong>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="text-[#D4A359] font-semibold">تموين المسير وسعة الغنائم</div>
              <div className="text-[11px] text-[#EDE6D8]">
                المطلوب للخروج:{' '}
                <strong
                  className={`font-num ${
                    state.resources.food >= campaignCost.food ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {campaignCost.food} مؤن
                </strong>{' '}
                ·{' '}
                <strong
                  className={`font-num ${
                    state.resources.gold >= campaignCost.gold ? 'text-[#FDE68A]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {campaignCost.gold} ذهب
                </strong>
              </div>
              <div className="text-[11px] text-[#B6A993]">
                قدرة حمل الغنائم القصوى:{' '}
                <strong className="font-num text-[#FFF8EB]">{carryCap} وحدة موارد</strong>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-[#7F1D1D]/55 border border-[#EF4444]/60 text-xs text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={Boolean(selectedKingdom.occupied) || !hasCombatTroops || !canAffordSupplies}
            onClick={handleLaunch}
            className="w-full py-3 px-4 rounded-xl bg-[#9E2A2B] hover:bg-[#B83234] disabled:opacity-45 text-[#FFF8EB] font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:cursor-not-allowed"
          >
            <Swords className="w-4 h-4" />
            <span>
              {selectedKingdom.occupied
                ? `${selectedKingdom.name} خاضعة لرايتك بالفعل`
                : `إطلاق الحملة العسكرية (${totalTroopCount(clampedDispatched)} جندياً نحو ${selectedKingdom.name})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// Live Campaign & Interactive Siege Battle Diorama View
// =====================================================================
const LiveCampaignView: React.FC<{
  campaign: ActiveCampaign;
  kingdom: Kingdom;
  onClose: () => void;
  onSetPriority: (priority: CampaignTargetPriority) => void;
  onRetreat: () => void;
}> = ({ campaign, kingdom, onClose, onSetPriority, onRetreat }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = (now: number) => {
      const c = campaignRef.current;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Sky & battlefield ground
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.58);
      sky.addColorStop(0, c.phase === 'engaging' ? '#2A1815' : '#1E2430');
      sky.addColorStop(1, '#3B2B22');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h * 0.6);

      ctx.fillStyle = '#5C4A33';
      ctx.fillRect(0, h * 0.58, w, h * 0.42);
      ctx.fillStyle = '#4A3A26';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);

      if (c.phase === 'engaging') {
        drawEnemyCastleSiegeScene(ctx, w, h, c, kingdom, now);
      } else {
        drawMarchColumnScene(ctx, w, h, c, kingdom, now);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [kingdom]);

  const gatePct = Math.round((campaign.enemyGateHp / Math.max(1, campaign.enemyGateMaxHp)) * 100);
  const archersPct = Math.round(
    (campaign.enemyArchersHp / Math.max(1, campaign.enemyArchersMaxHp)) * 100
  );
  const garrisonPct = Math.round(
    (campaign.enemyGarrisonHp / Math.max(1, campaign.enemyGarrisonMaxHp)) * 100
  );
  const secsLeft = Math.max(
    0,
    Math.ceil((1 - campaign.marchProgress) * campaign.marchDurationSec)
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[96vw] sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#181411] border border-[#D4A359]/45 shadow-2xl text-[#EDE6D8]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 bg-[#14110E] border-b border-[#D4A359]/20">
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5 text-[#F97316] shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFF8EB]">
                {campaign.phase === 'marching'
                  ? `مسير الحملة نحو ${kingdom.name}`
                  : campaign.phase === 'engaging'
                  ? `معركة حصار ${kingdom.name}`
                  : `عودة الجيش المنتصر من ${kingdom.name}`}
              </h2>
              <p className="text-[11px] text-[#A89B86]">
                {campaign.phase === 'engaging'
                  ? 'أعطِ أوامر القتال المباشر أثناء الاشتباك أو اسحب قواتك قبل استنزافها'
                  : `الوقت المتبقي للوصول: ${secsLeft} ثانية`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="تصغير نافذة المعركة"
            className="p-2 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-[#D8CEBE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 flex flex-col gap-4">
          {/* Animated Tactical Siege / March Canvas */}
          <div className="rounded-xl overflow-hidden border border-[#D4A359]/30 bg-[#12100E]">
            <canvas
              ref={canvasRef}
              width={720}
              height={230}
              className="w-full h-[180px] sm:h-[220px] block"
            />
          </div>

          {/* Enemy Fortress Bars */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              {
                label: 'بوابة الحصن',
                hp: campaign.enemyGateHp,
                max: campaign.enemyGateMaxHp,
                pct: gatePct,
                bar: 'bg-[#D97706]',
              },
              {
                label: 'رماة الأسوار',
                hp: campaign.enemyArchersHp,
                max: campaign.enemyArchersMaxHp,
                pct: archersPct,
                bar: 'bg-[#EF4444]',
              },
              {
                label: 'حامية القلعة',
                hp: campaign.enemyGarrisonHp,
                max: campaign.enemyGarrisonMaxHp,
                pct: garrisonPct,
                bar: 'bg-[#B91C1C]',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="p-2.5 rounded-xl bg-[#14110E] border border-[#D4A359]/20 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C8BCA8]">{item.label}</span>
                  <span dir="ltr" className="font-num font-bold text-[#FFF8EB]">
                    {item.pct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded bg-[#27221D] overflow-hidden">
                  <div className={`h-full ${item.bar}`} style={{ width: `${item.pct}%` }} />
                </div>
                <div className="text-[10px] font-num text-[#8E816D]">
                  {item.hp} / {item.max}
                </div>
              </div>
            ))}
          </div>

          {/* Tactical Orders during Engaging */}
          {campaign.phase === 'engaging' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onSetPriority('gate')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  campaign.priority === 'gate'
                    ? 'bg-[#D4A359] border-[#D4A359] text-[#12100E]'
                    : 'bg-[#1D1916] border-[#D4A359]/30 text-[#EDE6D8] hover:border-[#D4A359]'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>تركيز الدك على البوابة</span>
              </button>
              <button
                type="button"
                onClick={() => onSetPriority('archers')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  campaign.priority === 'archers'
                    ? 'bg-[#D4A359] border-[#D4A359] text-[#12100E]'
                    : 'bg-[#1D1916] border-[#D4A359]/30 text-[#EDE6D8] hover:border-[#D4A359]'
                }`}
              >
                <Crosshair className="w-4 h-4" />
                <span>إخماد رماة الأسوار</span>
              </button>
              <button
                type="button"
                onClick={onRetreat}
                className="py-2.5 px-3 rounded-xl border border-[#EF4444]/60 bg-[#7F1D1D]/70 hover:bg-[#991B1B] text-xs font-bold text-[#FEF2F2] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
                <span>انسحاب منظم بالناجين</span>
              </button>
            </div>
          )}

          {/* Surviving Forces + Carry Capacity */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SOLDIER_TYPES.map((type) => (
              <div
                key={type}
                className="p-2.5 rounded-xl bg-[#1D1916] border border-[#D4A359]/20 flex flex-col gap-0.5"
              >
                <span className="text-[11px] text-[#A89B86]">{SOLDIER_SPECS[type].name}</span>
                <span className="text-sm font-num font-bold text-[#FFF8EB]">
                  {campaign.troopsAlive[type]} / {campaign.troopsInitial[type]}
                </span>
              </div>
            ))}
          </div>

          {/* Live Battle Log */}
          <div className="p-3 rounded-xl bg-[#14110E] border border-[#D4A359]/15 flex flex-col gap-1">
            <div className="text-[11px] font-semibold text-[#D4A359]">سجل المعركة المباشر</div>
            {campaign.battleLog.slice(0, 4).map((line, i) => (
              <div key={i} className="text-[11px] text-[#D8CEBE]">
                • {line}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// Post-Victory Decision Modal: Occupy Castle vs Loot & Withdraw
// =====================================================================
const VictoryDecisionView: React.FC<{
  state: GameState;
  campaign: ActiveCampaign;
  kingdom: Kingdom;
  onClose: () => void;
  onResolve: (decision: CampaignVictoryDecision) => void;
}> = ({ state, campaign, kingdom, onClose, onResolve }) => {
  const { lootChoice, occupyChoice } = previewVictoryChoices(state, campaign, kingdom);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-black/82 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[96vw] sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#181411] border border-[#D4A359]/55 shadow-2xl text-[#EDE6D8]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 bg-[#14291E] border-b border-[#D4A359]/25">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#FBBF24] shrink-0" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFF8EB]">
                سقطت دفاعات {kingdom.name}! اختر قرار النصر
              </h2>
              <p className="text-[11px] text-[#D8CEBE]">
                حامية العدو انهارت تحت ضربات جيشك — قرر مصير القلعة قبل تحرك القوات
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="تصغير قرار النصر"
            className="p-2 rounded-lg bg-black/30 hover:bg-black/50 text-[#FFF8EB] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 flex flex-col gap-4">
          {/* Surviving Forces Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SOLDIER_TYPES.map((t) => (
              <div
                key={t}
                className="p-2.5 rounded-xl bg-[#14110E] border border-[#D4A359]/20 flex items-center justify-between text-xs"
              >
                <span className="text-[#A89B86]">{SOLDIER_SPECS[t].name}</span>
                <span className="font-num font-bold text-[#6EE7B7]">
                  {campaign.troopsAlive[t]}
                </span>
              </div>
            ))}
          </div>

          {/* Two Strategic Choices */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Option 1: Occupy Castle */}
            <div className="p-4 rounded-2xl bg-[#101C2B] border border-[#3B82F6]/50 flex flex-col justify-between gap-3.5 shadow-lg">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-[#60A5FA]" />
                    <h3 className="font-display text-base font-bold text-[#FFF8EB]">
                      احتلال القلعة
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#1E3A8A]/70 text-[#93C5FD] text-[10px] font-bold">
                    سيطرة دائمة
                  </span>
                </div>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  رفع رايتك فوق {kingdom.name} وتحويلها إلى قلعة تابعة تدفع خراجاً يومياً وتكف غاراتها للأبد.
                </p>

                <div className="p-2.5 rounded-xl bg-[#0B1420] border border-[#3B82F6]/25 flex flex-col gap-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3B8]">حامية تُترك في القلعة</span>
                    <strong className="font-num text-[#93C5FD]">
                      {occupyChoice.garrisonStayCount} جندياً
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3B8]">القوات العائدة للوطن</span>
                    <strong className="font-num text-[#6EE7B7]">
                      {occupyChoice.returningCount} جندياً
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3B8]">الخراج اليومي المستمر</span>
                    <strong className="font-num text-[#FDE68A]">
                      {occupyChoice.specialtyKey === 'gold'
                        ? `+${occupyChoice.dailyGoldTribute + occupyChoice.dailySpecialtyTribute} ذهب`
                        : `+${occupyChoice.dailyGoldTribute} ذهب · +${occupyChoice.dailySpecialtyTribute} ${RESOURCE_LABELS[occupyChoice.specialtyKey]}`}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#94A3B8]">غنائم فورية مع العائدين</span>
                    <strong className="font-num text-[#D8CEBE]">
                      {occupyChoice.immediateLoot.gold} ذهب · {occupyChoice.immediateLoot.iron} حديد
                    </strong>
                  </div>
                  {occupyChoice.techUnlockName && (
                    <div className="flex items-center gap-1.5 text-[#6EE7B7] pt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>فتح تقنية: {occupyChoice.techUnlockName}</span>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onResolve('occupy')}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1F5AA6] hover:bg-[#2563EB] text-[#FFF8EB] font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                <span>تثبيت الاحتلال ورفع الراية</span>
              </button>
            </div>

            {/* Option 2: Loot & Withdraw */}
            <div className="p-4 rounded-2xl bg-[#241612] border border-[#F59E0B]/45 flex flex-col justify-between gap-3.5 shadow-lg">
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Coins className="w-5 h-5 text-[#FBBF24]" />
                    <h3 className="font-display text-base font-bold text-[#FFF8EB]">
                      نهب القلعة والعودة
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#78350F]/70 text-[#FDE68A] text-[10px] font-bold">
                    غنيمة كاملة
                  </span>
                </div>
                <p className="text-xs text-[#E7D8C5] leading-relaxed">
                  اقتحام المخازن وتجريد الخزائن والعودة بكامل جيشك محملاً بـ 100% من الغنائم، مع بقاء القلعة مستقلة.
                </p>

                <div className="p-2.5 rounded-xl bg-[#160E0B] border border-[#F59E0B]/25 flex flex-col gap-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#C8B29A]">القوات العائدة للوطن</span>
                    <strong className="font-num text-[#6EE7B7]">
                      {lootChoice.returningCount} جندياً (الجميع)
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#C8B29A]">الذهب والحجر</span>
                    <strong className="font-num text-[#FDE68A]">
                      +{lootChoice.loot.gold} ذهب · +{lootChoice.loot.stone} حجر
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#C8B29A]">الحديد والخشب والمؤن</span>
                    <strong className="font-num text-[#FDE68A]">
                      +{lootChoice.loot.iron} حديد · +{lootChoice.loot.wood} خشب · +
                      {lootChoice.loot.food} مؤن
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#C8B29A]">سعة حمل الجيش</span>
                    <strong className="font-num text-[#D8CEBE]">
                      {lootChoice.carryCap} وحدة موارد
                    </strong>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onResolve('loot')}
                className="w-full py-2.5 px-4 rounded-xl bg-[#B45309] hover:bg-[#D97706] text-[#FFF8EB] font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer"
              >
                <Coins className="w-4 h-4" />
                <span>نهب الخزائن والعودة بالحمولة</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// Post-Battle Report Modal
// =====================================================================
const BattleReportView: React.FC<{
  report: CampaignBattleReport;
  onClose: () => void;
}> = ({ report, onClose }) => {
  const isVictory = report.outcome === 'victory';
  const isRetreat = report.outcome === 'retreat';
  const isOccupied = report.decision === 'occupy';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#181411] border border-[#D4A359]/45 shadow-2xl text-[#EDE6D8] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b border-[#D4A359]/20 flex items-center justify-between ${
            isOccupied
              ? 'bg-[#12263F]'
              : isVictory
              ? 'bg-[#143524]'
              : isRetreat
              ? 'bg-[#2B2217]'
              : 'bg-[#451A1A]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isOccupied ? (
              <Crown className="w-5 h-5 text-[#60A5FA]" />
            ) : isVictory ? (
              <Trophy className="w-5 h-5 text-[#FBBF24]" />
            ) : (
              <Flag className="w-5 h-5 text-[#F3D28C]" />
            )}
            <div>
              <h2 className="font-display text-lg font-bold text-[#FFF8EB]">
                {isOccupied
                  ? `تم احتلال ${report.kingdomName} بنجاح`
                  : isVictory
                  ? `انتصار في حصار ${report.kingdomName}`
                  : isRetreat
                  ? `انسحاب منظم من ${report.kingdomName}`
                  : `هزيمة الحملة عند ${report.kingdomName}`}
              </h2>
              <p className="text-[11px] text-[#D8CEBE]">اليوم {report.day}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/30 hover:bg-black/50 text-[#FFF8EB] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <p className="text-xs text-[#EDE6D8] leading-relaxed">{report.summary}</p>

          {isOccupied && (
            <div className="p-2.5 rounded-xl bg-[#101F33] border border-[#3B82F6]/40 flex items-center justify-between text-xs text-[#93C5FD]">
              <span className="font-semibold">الحامية المتمركزة في القلعة المفتوحة</span>
              <span className="font-num font-bold text-[#FFF8EB]">
                {report.garrisonDetachedCount ?? 0} جندياً
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SOLDIER_TYPES.map((t) => (
              <div
                key={t}
                className="p-2.5 rounded-xl bg-[#14110E] border border-[#D4A359]/20 text-xs"
              >
                <div className="text-[#A89B86] text-[10px]">{SOLDIER_SPECS[t].name}</div>
                <div className="font-num font-bold text-[#6EE7B7]">
                  عاد: {report.troopsSurvived[t]}
                </div>
                <div className="font-num text-[10px] text-[#FCA5A5]">
                  خسارة: {report.troopsLost[t]}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-[#1D1916] border border-[#D4A359]/25 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#D4A359]">الغنائم المنقولة إلى القلعة</span>
              <span className="text-[11px] text-[#B6A993] font-num">
                سعة الحمل: {report.carryCapacity}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 text-center">
              {(['gold', 'iron', 'stone', 'wood', 'food'] as ResourceKey[]).map((rk) => (
                <div key={rk} className="p-2 rounded-lg bg-[#14110E]">
                  <div className="text-[10px] text-[#9D907B]">{RESOURCE_LABELS[rk]}</div>
                  <div className="font-num font-bold text-xs text-[#FDE68A]">
                    +{report.lootCaptured[rk]}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] font-bold text-xs cursor-pointer"
          >
            إتمام التقرير ومتابعة القيادة
          </button>
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// Canvas Diorama Drawing Helpers
// =====================================================================
function drawMarchColumnScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  c: ActiveCampaign,
  kingdom: Kingdom,
  now: number
) {
  // Dirt road across field
  ctx.fillStyle = '#8C6B43';
  ctx.fillRect(0, h * 0.68, w, 26);

  // Origin citadel (left) & Target Kingdom Fortress (right)
  ctx.fillStyle = '#3B342D';
  ctx.fillRect(24, h * 0.42, 62, 68);
  ctx.fillStyle = '#1F5AA6';
  ctx.fillRect(50, h * 0.25, 16, 12);
  ctx.fillStyle = '#D4A359';
  ctx.fillRect(48, h * 0.25, 2, 24);

  ctx.fillStyle = '#3A2C26';
  ctx.fillRect(w - 94, h * 0.4, 70, 74);
  ctx.fillStyle = kingdom.color;
  ctx.fillRect(w - 64, h * 0.24, 18, 12);

  // Marching Soldier Column
  const marchT = c.phase === 'marching' ? c.marchProgress : 1 - c.marchProgress;
  const colX = 115 + marchT * (w - 245);
  const bob = Math.sin(now * 0.012) * 2;
  const totalSoldiers = Math.min(8, Math.max(2, Math.ceil(totalTroopCount(c.troopsAlive) / 3)));

  for (let i = 0; i < totalSoldiers; i++) {
    const sx = colX - i * 16;
    const sy = h * 0.72 + (i % 2 === 0 ? -3 : 4) + (i % 2 === 0 ? bob : -bob);
    ctx.fillStyle = '#1F5AA6';
    ctx.fillRect(sx - 4, sy - 14, 8, 11);
    ctx.fillStyle = '#E8C5A0';
    ctx.beginPath();
    ctx.arc(sx, sy - 17, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Spear
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx + 4, sy - 4);
    ctx.lineTo(sx + 6, sy - 23);
    ctx.stroke();
  }
}

function drawEnemyCastleSiegeScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  c: ActiveCampaign,
  kingdom: Kingdom,
  now: number
) {
  // Enemy Fortress Wall & Twin Towers on Right Side
  const wallX = w - 210;
  ctx.fillStyle = '#6E6455';
  ctx.fillRect(wallX, h * 0.28, 195, h * 0.44);
  // Stone masonry courses
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.38)';
  ctx.lineWidth = 1.2;
  for (let y = h * 0.34; y < h * 0.7; y += 16) {
    ctx.beginPath();
    ctx.moveTo(wallX, y);
    ctx.lineTo(wallX + 195, y);
    ctx.stroke();
  }

  // Gatehouse & Wooden Gate
  ctx.fillStyle = '#8F8470';
  ctx.fillRect(wallX - 18, h * 0.2, 46, h * 0.54);
  ctx.fillRect(wallX + 78, h * 0.2, 46, h * 0.54);
  // Battlements
  for (let bx = wallX - 18; bx < w - 18; bx += 18) {
    ctx.fillStyle = '#B8AD98';
    ctx.fillRect(bx, h * 0.16, 10, 10);
  }
  // Kingdom Banner
  ctx.fillStyle = kingdom.color;
  ctx.fillRect(wallX + 94, h * 0.08, 22, 13);
  ctx.strokeStyle = '#FFF8EB';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(wallX + 94, h * 0.07);
  ctx.lineTo(wallX + 94, h * 0.2);
  ctx.stroke();

  // Enemy Wooden Gate (cracks/breach visually)
  const gateOpen = c.enemyGateHp <= 0;
  ctx.fillStyle = gateOpen ? '#181411' : '#5E3B1D';
  ctx.fillRect(wallX + 28, h * 0.44, 50, h * 0.3);
  if (!gateOpen && c.enemyGateHp < c.enemyGateMaxHp * 0.7) {
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wallX + 42, h * 0.48);
    ctx.lineTo(wallX + 54, h * 0.62);
    ctx.stroke();
  }

  // Enemy Wall Archers firing if alive
  if (c.enemyArchersHp > 0) {
    for (let i = 0; i < 3; i++) {
      const ax = wallX + 20 + i * 50;
      const ay = h * 0.26;
      ctx.fillStyle = kingdom.color;
      ctx.fillRect(ax - 4, ay - 10, 8, 10);
      ctx.fillStyle = '#E8C5A0';
      ctx.beginPath();
      ctx.arc(ax, ay - 13, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Player Attacking Army on Left
  const chargePulse = Math.abs(Math.sin(now * 0.008)) * 12;
  // Spearmen front line
  const frontCount = Math.min(6, c.troopsAlive.spearman);
  for (let i = 0; i < frontCount; i++) {
    const sx = wallX - 55 - (i % 2) * 20 + chargePulse * 0.5;
    const sy = h * 0.62 + (i - 2) * 14;
    ctx.fillStyle = '#1F5AA6';
    ctx.fillRect(sx - 4, sy - 14, 8, 12);
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.arc(sx, sy - 17, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + 3, sy - 8);
    ctx.lineTo(sx + 20, sy - 14);
    ctx.stroke();
  }

  // Cavalry charging
  if (c.troopsAlive.cavalry > 0) {
    const cx = wallX - 135 + chargePulse * 1.4;
    const cy = h * 0.72;
    ctx.fillStyle = '#7C4B27';
    ctx.fillRect(cx - 12, cy - 11, 22, 9);
    ctx.fillStyle = '#1F5AA6';
    ctx.fillRect(cx - 4, cy - 22, 8, 11);
    ctx.strokeStyle = '#F3D28C';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - 16);
    ctx.lineTo(cx + 28, cy - 18);
    ctx.stroke();
  }

  // Player Archers back row + flying arrow arcs
  const archCount = Math.min(5, c.troopsAlive.archer);
  for (let i = 0; i < archCount; i++) {
    const ax = 120 + (i % 2) * 28;
    const ay = h * 0.6 + i * 13;
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(ax - 3.5, ay - 12, 7, 10);
    ctx.fillStyle = '#E8C5A0';
    ctx.beginPath();
    ctx.arc(ax, ay - 15, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated Arrow Volleys
  const tArrow = (now * 0.0022) % 1;
  const targetY = c.priority === 'archers' ? h * 0.24 : h * 0.56;
  const arrowX = 140 + tArrow * (wallX - 120);
  const arrowY = h * 0.58 * (1 - tArrow) + targetY * tArrow - Math.sin(tArrow * Math.PI) * 55;
  ctx.strokeStyle = '#FDE68A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(arrowX - 8, arrowY + 2);
  ctx.lineTo(arrowX + 6, arrowY - 2);
  ctx.stroke();
}
