import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Castle,
  Map as MapIcon,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Shield,
  MessageSquare,
  Save,
  RotateCcw,
  AlertTriangle,
  Crown,
  Swords,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { AttackCampaignModal } from './components/AttackCampaignModal';
import { CastleCanvas } from './components/CastleCanvas';
import { CommandDrawer, type DrawerTab } from './components/CommandDrawer';
import { DiplomacyModal } from './components/DiplomacyModal';
import { GameOverModal } from './components/GameOverModal';
import { MilitaryPowerModal } from './components/MilitaryPowerModal';
import { TitleScreen } from './components/TitleScreen';
import { WorldMapCanvas } from './components/WorldMapCanvas';
import { GAME_BALANCE } from './config/balance';
import { RESOURCE_LABELS, SOLDIER_SPECS } from './data/gameData';
import {
  launchOffensiveCampaign,
  orderCampaignRetreat,
  resolveCampaignVictoryDecision,
  setCampaignPriority,
} from './engine/campaign';
import {
  computeDailyEconomyBreakdown,
  getResourceAlerts,
  getResourceFlowDetails,
  setFacilityWorkers,
} from './engine/economy';
import { computeMilitaryPowerReport } from './engine/military';
import { getTotalLogisticsInTransit } from './engine/logistics';
import { loadGameFromStorage, saveGameToStorage } from './engine/storage';
import {
  addChronicle,
  canAfford,
  clamp,
  computeDefenseRating,
  computeRatesPerMin,
  computeSoldierCounts,
  computeWallIntegrityPct,
  createInitialGameState,
  extractFacilityStates,
  getRepairCost,
  getStructureActionCost,
  spendResources,
  stanceFromRelation,
  stepGameSimulation,
  uid,
} from './engine/simulation';
import type {
  AIDoctrine,
  ActiveView,
  CampaignTargetPriority,
  CampaignVictoryDecision,
  DifficultyLevel,
  GameState,
  ResourceKey,
  SoldierType,
} from './types/game';

export default function App() {
  const stateRef = useRef<GameState>(createInitialGameState('normal'));
  const [, setTickVersion] = useState(0);
  const [muted, setMuted] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('structure');
  const [drawerCollapsed, setDrawerCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [diplomacyKingdomId, setDiplomacyKingdomId] = useState<string | null>(null);
  const [militaryModalOpen, setMilitaryModalOpen] = useState<boolean>(false);
  const [attackModalOpen, setAttackModalOpen] = useState<boolean>(false);
  const [attackTargetKingdomId, setAttackTargetKingdomId] = useState<string | null>(null);
  const [dismissedDecisionId, setDismissedDecisionId] = useState<string | null>(null);
  const [hoveredResource, setHoveredResource] = useState<ResourceKey | null>(null);

  const forceSyncUI = useCallback(() => {
    setTickVersion((v) => (v + 1) % 1000000);
  }, []);

  // Main 60fps simulation loop (HUD React sync throttled to ~6Hz so canvas stays silky)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      const s = stateRef.current;
      if (s.phase === 'PLAYING' && !diplomacyKingdomId && !militaryModalOpen) {
        stepGameSimulation(s, rawDt);
        uiAccum += rawDt;
        if (uiAccum >= 0.16) {
          uiAccum = 0;
          forceSyncUI();
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [diplomacyKingdomId, militaryModalOpen, forceSyncUI]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const s = stateRef.current;
      if (s.phase === 'TITLE') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          s.phase = 'PLAYING';
          soundEngine.playFanfare();
          forceSyncUI();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (diplomacyKingdomId) {
          setDiplomacyKingdomId(null);
          return;
        }
        if (s.phase === 'PLAYING') {
          s.phase = 'PAUSED';
          forceSyncUI();
        } else if (s.phase === 'PAUSED') {
          s.phase = 'PLAYING';
          forceSyncUI();
        }
      } else if (e.key === ' ' && !diplomacyKingdomId) {
        e.preventDefault();
        if (s.phase === 'PLAYING') {
          s.phase = 'PAUSED';
          forceSyncUI();
        } else if (s.phase === 'PAUSED') {
          s.phase = 'PLAYING';
          forceSyncUI();
        }
      } else if (e.key === '1' && s.phase === 'PLAYING') {
        s.activeView = 'CASTLE';
        forceSyncUI();
      } else if (e.key === '2' && s.phase === 'PLAYING') {
        s.activeView = 'WORLD_MAP';
        setDrawerTab('trade');
        forceSyncUI();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [diplomacyKingdomId, forceSyncUI]);

  const handleStart = (difficulty: DifficultyLevel) => {
    const fresh = createInitialGameState(difficulty);
    fresh.phase = 'PLAYING';
    stateRef.current = fresh;
    soundEngine.playFanfare();
    forceSyncUI();
  };

  const handleRestart = () => {
    const fresh = createInitialGameState(stateRef.current.difficulty);
    fresh.phase = 'PLAYING';
    stateRef.current = fresh;
    setDiplomacyKingdomId(null);
    soundEngine.playFanfare();
    forceSyncUI();
  };

  const handleSelectStructure = (structureId: string | null) => {
    stateRef.current.selectedStructureId = structureId;
    if (structureId) {
      setDrawerTab('structure');
      if (typeof window === 'undefined' || window.innerWidth >= 768) {
        setDrawerCollapsed(false);
      }
    }
    forceSyncUI();
  };

  const handleBuildOrUpgrade = (structureId: string) => {
    const s = stateRef.current;
    const target = s.structures.find((item) => item.id === structureId);
    if (!target) return;
    s.selectedStructureId = structureId;
    if (target.built && target.level >= target.maxLevel) return;

    const cost = getStructureActionCost(target);
    if (!canAfford(s.resources, cost)) return;
    s.resources = spendResources(s.resources, cost);

    const hasMasonry = s.unlockedTechs.includes('reinforced_masonry');
    if (!target.built) {
      target.built = true;
      target.level = 1;
      target.maxHp = hasMasonry ? Math.round(target.maxHp * 1.25) : target.maxHp;
      target.hp = target.maxHp;
      addChronicle(s, 'economy', `تم تشييد ${target.name} بنجاح.`);
    } else {
      target.level += 1;
      target.maxHp = Math.round(target.maxHp * 1.28);
      target.hp = target.maxHp;
      addChronicle(s, 'economy', `تمت ترقية ${target.name} إلى المستوى ${target.level}.`);
    }
    s.score += 30;
    soundEngine.playBuild();
    forceSyncUI();
  };

  const handleRepairStructure = (structureId: string) => {
    const s = stateRef.current;
    const target = s.structures.find((item) => item.id === structureId);
    if (!target || !target.built || target.hp >= target.maxHp) return;
    const cost = getRepairCost(target);
    if (!canAfford(s.resources, cost)) return;
    s.resources = spendResources(s.resources, cost);
    target.hp = target.maxHp;
    soundEngine.playBuild();
    addChronicle(s, 'economy', `تم ترميم ${target.name} بالكامل.`);
    forceSyncUI();
  };

  const handleAdjustWorkers = (structureId: string, delta: number) => {
    const s = stateRef.current;
    const target = s.structures.find((item) => item.id === structureId);
    if (!target) return;
    const facilities = extractFacilityStates(s.structures);
    const updated = setFacilityWorkers(
      facilities,
      structureId,
      target.workersAssigned + delta,
      GAME_BALANCE.totalWorkers,
      true
    );
    if (updated) {
      const f = facilities.find((item) => item.id === structureId);
      if (f) {
        target.workersAssigned = f.workers;
        target.lockedByPlayer = f.lockedByPlayer;
      }
      s.ratesPerMin = computeRatesPerMin(s);
      forceSyncUI();
    }
  };

  const handleSaveGame = () => {
    const ok = saveGameToStorage(stateRef.current, stateRef.current.seed);
    addChronicle(
      stateRef.current,
      'economy',
      ok ? `تم حفظ التقدم بنجاح (بذرة ${stateRef.current.seed}).` : 'تعذر حفظ التقدم.'
    );
    forceSyncUI();
  };

  const handleLoadGame = () => {
    const saved = loadGameFromStorage();
    if (!saved) {
      addChronicle(stateRef.current, 'economy', 'لا يوجد ملف حفظ سابق لاسترجاعه.');
      forceSyncUI();
      return;
    }
    stateRef.current = saved.state;
    stateRef.current.phase = 'PLAYING';
    soundEngine.playTradeChime();
    forceSyncUI();
  };

  const handleTrainSoldier = (type: SoldierType) => {
    const s = stateRef.current;
    const spec = SOLDIER_SPECS[type];
    if (!canAfford(s.resources, spec.cost)) return;
    s.resources = spendResources(s.resources, spec.cost);
    s.trainingQueue.push({
      id: uid('train'),
      soldierType: type,
      remainingSec: spec.trainTimeSec,
      totalSec: spec.trainTimeSec,
    });
    soundEngine.playBuild();
    forceSyncUI();
  };

  const handleToggleSally = () => {
    stateRef.current.sallyActive = !stateRef.current.sallyActive;
    soundEngine.playSwordClink();
    forceSyncUI();
  };

  const handleSetDoctrine = (doctrine: AIDoctrine) => {
    stateRef.current.aiDoctrine = doctrine;
    addChronicle(stateRef.current, 'ai_steward', `تم ضبط عقيدة المستشار الذكي على: ${doctrine}.`);
    forceSyncUI();
  };

  const handleExecuteStewardAction = (actionType: string) => {
    const s = stateRef.current;
    if (actionType === 'train_archers') handleTrainSoldier('archer');
    else if (actionType === 'train_spearmen') handleTrainSoldier('spearman');
    else if (actionType === 'train_cavalry') handleTrainSoldier('cavalry');
    else if (actionType === 'train_engineer') handleTrainSoldier('engineer');
    else if (actionType === 'build_tower') {
      const tower = s.structures.find((st) => st.type === 'archer_tower' && !st.built) ??
        s.structures.find((st) => st.type === 'archer_tower');
      if (tower) handleBuildOrUpgrade(tower.id);
    } else if (actionType === 'build_mangonel') {
      const m = s.structures.find((st) => st.type === 'mangonel' && !st.built) ??
        s.structures.find((st) => st.type === 'mangonel');
      if (m) handleBuildOrUpgrade(m.id);
    } else if (actionType === 'build_farm') {
      const f = s.structures.find((st) => st.type === 'farm');
      if (f) handleBuildOrUpgrade(f.id);
    } else if (actionType === 'upgrade_walls') {
      const w = s.structures.find((st) => st.type === 'gate') ?? s.structures.find((st) => st.type === 'wall');
      if (w) handleBuildOrUpgrade(w.id);
    } else if (actionType === 'repair_walls') {
      const dmg = s.structures.find((st) => st.built && st.hp < st.maxHp);
      if (dmg) handleRepairStructure(dmg.id);
    }
  };

  const handleSelectKingdom = (kingdomId: string) => {
    stateRef.current.selectedKingdomId = kingdomId;
    setDrawerTab('trade');
    setDrawerCollapsed(false);
    forceSyncUI();
  };

  const handleLaunchCaravan = (
    kingdomId: string,
    giveResource: ResourceKey,
    giveAmount: number,
    receiveResource: ResourceKey
  ) => {
    const s = stateRef.current;
    const k = s.kingdoms.find((item) => item.id === kingdomId);
    if (!k || s.resources[giveResource] < giveAmount) return;
    let mult = 0.85;
    if (k.treaties.trade) mult += 0.25;
    if (k.treaties.alliance) mult += 0.15;
    if (giveResource === k.scarcityKey) mult += 0.25;
    if (receiveResource === k.specialtyKey) mult += 0.2;
    const receiveAmount = Math.round(giveAmount * mult);

    s.resources[giveResource] -= giveAmount;
    s.expeditions.push({
      id: uid('caravan'),
      kind: 'trade_caravan',
      kingdomId: k.id,
      direction: 'outbound',
      progress: 0,
      durationSec: 12,
      label: `قافلة إلى ${k.name}`,
      payload: {
        giveResource,
        giveAmount,
        receiveResource,
        receiveAmount,
      },
    });
    soundEngine.playTradeChime();
    addChronicle(
      s,
      'economy',
      `انطلقت قافلة تجارية إلى ${k.name} (${giveAmount} ${RESOURCE_LABELS[giveResource]} مقابل ${receiveAmount} ${RESOURCE_LABELS[receiveResource]}).`
    );
    forceSyncUI();
  };

  const handleSendEnvoyGift = (kingdomId: string, gold: number, food: number) => {
    const s = stateRef.current;
    const k = s.kingdoms.find((item) => item.id === kingdomId);
    if (!k || s.resources.gold < gold || s.resources.food < food) return;
    s.resources.gold -= gold;
    s.resources.food -= food;
    s.expeditions.push({
      id: uid('envoy'),
      kind: 'envoy',
      kingdomId: k.id,
      direction: 'outbound',
      progress: 0,
      durationSec: 9,
      label: `مبعوث إلى ${k.name}`,
      payload: { giftGold: gold, giftFood: food },
    });
    k.chatHistory.push({
      id: uid('msg'),
      sender: 'system',
      text: `أرسلت مبعوثاً محملاً بهدية (${gold} ذهب و ${food} مؤن) — يصل قريباً عبر الخريطة.`,
      timestampDay: s.day,
    });
    soundEngine.playTradeChime();
    forceSyncUI();
  };

  const handleApplyDiplomacyResult = (
    kingdomId: string,
    playerText: string,
    result: {
      reply: string;
      relationDelta: number;
      mood: string;
      treatyDecision: 'none' | 'accepted' | 'rejected' | 'counter_offer';
      treatyType: 'none' | 'peace' | 'trade' | 'alliance' | 'military_exchange';
      counterDemandGold: number;
      counterDemandFood: number;
      stewardNote: string;
    }
  ) => {
    const s = stateRef.current;
    const k = s.kingdoms.find((item) => item.id === kingdomId);
    if (!k) return;

    k.chatHistory.push({
      id: uid('msg'),
      sender: 'player',
      text: playerText,
      timestampDay: s.day,
    });

    k.relation = clamp(k.relation + (result.relationDelta || 0), -100, 100);
    k.stance = stanceFromRelation(k.relation, k.stance);

    if (result.treatyDecision === 'accepted' && result.treatyType !== 'none') {
      if (result.treatyType === 'peace') {
        k.treaties.peace = true;
        k.stance = k.treaties.alliance ? 'allied' : 'peace';
        s.treatiesSigned += 1;
        // Cancel any incoming raid from this kingdom
        s.expeditions = s.expeditions.filter(
          (e) => !(e.kind === 'enemy_raid' && e.kingdomId === k.id)
        );
        addChronicle(s, 'diplomacy', `تم توقيع معاهدة سلام رسمية مع ${k.name}!`);
      } else if (result.treatyType === 'trade') {
        k.treaties.trade = true;
        k.treaties.peace = true;
        s.treatiesSigned += 1;
        addChronicle(s, 'diplomacy', `تم فتح طرق التجارة الإقليمية مع ${k.name}.`);
      } else if (result.treatyType === 'alliance') {
        k.treaties.alliance = true;
        k.treaties.peace = true;
        k.treaties.trade = true;
        k.stance = 'allied';
        s.treatiesSigned += 1;
        s.expeditions = s.expeditions.filter(
          (e) => !(e.kind === 'enemy_raid' && e.kingdomId === k.id)
        );
        addChronicle(s, 'diplomacy', `تحالف استراتيجي تاريخي مع ${k.name}!`);
      } else if (result.treatyType === 'military_exchange') {
        k.treaties.techShared = true;
        if (!s.unlockedTechs.includes(k.techBonusId)) {
          s.unlockedTechs.push(k.techBonusId);
          if (k.techBonusId === 'reinforced_masonry') {
            s.structures.forEach((st) => {
              if (st.zone === 'wall' || st.zone === 'gate' || st.zone === 'tower') {
                st.maxHp = Math.round(st.maxHp * 1.25);
                st.hp = Math.round(st.hp * 1.25);
              }
            });
          }
          addChronicle(s, 'diplomacy', `اكتسبتم خبرة عسكرية جديدة من ${k.name}: ${k.techBonusName}!`);
        }
      }
      soundEngine.playFanfare();
    }

    const rulerMsg = {
      id: uid('msg'),
      sender: 'ruler' as const,
      text: result.reply,
      timestampDay: s.day,
      stewardNote: result.stewardNote,
      counterOffer:
        result.treatyDecision === 'counter_offer' && result.treatyType !== 'none'
          ? {
              treatyType: result.treatyType,
              gold: Math.max(0, result.counterDemandGold || 0),
              food: Math.max(0, result.counterDemandFood || 0),
            }
          : undefined,
    };
    k.chatHistory.push(rulerMsg);
    forceSyncUI();
  };

  const handleAcceptCounterOffer = (
    kingdomId: string,
    messageId: string,
    treatyType: 'peace' | 'trade' | 'alliance' | 'military_exchange',
    gold: number,
    food: number
  ) => {
    const s = stateRef.current;
    const k = s.kingdoms.find((item) => item.id === kingdomId);
    if (!k || s.resources.gold < gold || s.resources.food < food) return;

    s.resources.gold -= gold;
    s.resources.food -= food;

    const msg = k.chatHistory.find((m) => m.id === messageId);
    if (msg?.counterOffer) msg.counterOffer.resolved = true;

    if (treatyType === 'peace') {
      k.treaties.peace = true;
      k.stance = 'peace';
      s.expeditions = s.expeditions.filter(
        (e) => !(e.kind === 'enemy_raid' && e.kingdomId === k.id)
      );
    } else if (treatyType === 'trade') {
      k.treaties.trade = true;
      k.treaties.peace = true;
    } else if (treatyType === 'alliance') {
      k.treaties.alliance = true;
      k.treaties.peace = true;
      k.treaties.trade = true;
      k.stance = 'allied';
    } else if (treatyType === 'military_exchange') {
      k.treaties.techShared = true;
      if (!s.unlockedTechs.includes(k.techBonusId)) {
        s.unlockedTechs.push(k.techBonusId);
      }
    }

    k.relation = clamp(k.relation + 18, -100, 100);
    s.treatiesSigned += 1;
    soundEngine.playFanfare();
    k.chatHistory.push({
      id: uid('msg'),
      sender: 'system',
      text: `تم الوفاء بالشرط (${gold} ذهب · ${food} مؤن) وتوثيق الاتفاقية.`,
      timestampDay: s.day,
    });
    addChronicle(s, 'diplomacy', `أبرمتم اتفاقية مشروطة مع ${k.name} بنجاح.`);
    forceSyncUI();
  };

  const handleOpenAttackCampaign = (kingdomId?: string) => {
    const firstOpen =
      stateRef.current.kingdoms.find((k) => !k.occupied)?.id ?? stateRef.current.kingdoms[0].id;
    const chosenId = kingdomId ?? stateRef.current.selectedKingdomId ?? stateRef.current.kingdoms[3]?.id;
    const chosenObj = stateRef.current.kingdoms.find((k) => k.id === chosenId);
    setAttackTargetKingdomId(chosenObj && !chosenObj.occupied ? chosenObj.id : firstOpen);
    setDismissedDecisionId(null);
    setAttackModalOpen(true);
  };

  const handleLaunchCampaign = (
    kingdomId: string,
    dispatched: Record<SoldierType, number>
  ) => {
    const res = launchOffensiveCampaign(stateRef.current, kingdomId, dispatched);
    if (res.ok) {
      forceSyncUI();
    }
    return res;
  };

  const handleSetCampaignPriority = (priority: CampaignTargetPriority) => {
    setCampaignPriority(stateRef.current, priority);
    forceSyncUI();
  };

  const handleRetreatCampaign = () => {
    orderCampaignRetreat(stateRef.current);
    forceSyncUI();
  };

  const handleResolveVictoryDecision = (decision: CampaignVictoryDecision) => {
    const res = resolveCampaignVictoryDecision(stateRef.current, decision);
    if (res.ok) {
      setDismissedDecisionId(null);
      forceSyncUI();
    }
  };

  const handleDismissCampaignReport = () => {
    stateRef.current.lastCampaignReport = null;
    forceSyncUI();
  };

  const state = stateRef.current;
  const soldiers = computeSoldierCounts(state.units);
  const totalSoldiers =
    soldiers.spearman + soldiers.archer + soldiers.cavalry + soldiers.engineer;
  const militaryReport = computeMilitaryPowerReport(state);
  const facilities = extractFacilityStates(state.structures);
  const economyBreakdown = computeDailyEconomyBreakdown(
    facilities,
    soldiers,
    state.resources.wood,
    GAME_BALANCE.totalWorkers,
    state.kingdoms
  );
  const resourceAlerts = getResourceAlerts(state.resources, economyBreakdown);
  const activeDiplomacyKingdom = diplomacyKingdomId
    ? state.kingdoms.find((k) => k.id === diplomacyKingdomId) ?? null
    : null;
  const incomingRaids = state.expeditions.filter((e) => e.kind === 'enemy_raid');
  const selectedKingdomObj =
    state.kingdoms.find((k) => k.id === state.selectedKingdomId) ?? state.kingdoms[0];

  const switchView = (view: ActiveView) => {
    state.activeView = view;
    if (view === 'WORLD_MAP') {
      setDrawerTab('trade');
    }
    forceSyncUI();
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#12100E] select-none">
      {state.phase === 'TITLE' ? (
        <TitleScreen onStart={handleStart} />
      ) : (
        <>
          {/* Full-Viewport Game Playfield (>= 85% unobstructed) */}
          <main className="w-full h-full">
            {state.activeView === 'CASTLE' ? (
              <CastleCanvas
                stateRef={stateRef}
                onSelectStructure={handleSelectStructure}
              />
            ) : (
              <WorldMapCanvas
                stateRef={stateRef}
                onSelectKingdom={handleSelectKingdom}
              />
            )}
          </main>

          {/* Compact Perimeter Top HUD (wraps cleanly inside 390/660/1280px viewports) */}
          <div className="pointer-events-none fixed top-0 inset-x-0 z-20 p-2 sm:p-3 flex flex-wrap items-center justify-between gap-2">
            {/* Right Cluster: Resources & Military Index Readout */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 sm:gap-3 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 shadow-lg text-[11px] sm:text-xs max-w-full">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-2.5">
                {(
                  [
                    ['gold', 'ذهب', '#FBBF24'],
                    ['stone', 'حجر', '#D6D3D1'],
                    ['wood', 'خشب', '#A3B18A'],
                    ['iron', 'حديد', '#94A3B8'],
                    ['food', 'مؤن', '#6EE7B7'],
                  ] as Array<[ResourceKey, string, string]>
                ).map(([key, label, dotColor]) => {
                  const alert = resourceAlerts[key];
                  const isCritical = alert.severity === 'critical';
                  const isLow = alert.severity === 'low';
                  const hasAlert = isCritical || isLow;
                  const isHovered = hoveredResource === key;
                  return (
                    <div
                      key={key}
                      onMouseEnter={() => setHoveredResource(key)}
                      onMouseLeave={() => setHoveredResource((cur) => (cur === key ? null : cur))}
                      onClick={() => setHoveredResource((cur) => (cur === key ? null : key))}
                      className={`relative flex items-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-0.5 transition-colors cursor-help ${
                        isCritical
                          ? 'bg-[#7F1D1D]/65 border border-[#EF4444]/75 motion-safe:animate-pulse'
                          : isLow
                          ? 'bg-[#78350F]/55 border border-[#F59E0B]/70 motion-safe:animate-pulse'
                          : isHovered
                          ? 'bg-[#2B241E] border border-[#D4A359]/45'
                          : 'hover:bg-[#27221D]/80'
                      }`}
                    >
                      {hasAlert && (
                        <AlertTriangle
                          className={`w-3 h-3 shrink-0 ${
                            isCritical ? 'text-[#FCA5A5]' : 'text-[#FCD34D]'
                          }`}
                        />
                      )}
                      <span className={hasAlert ? 'text-[#FFF8EB] font-semibold' : 'text-[#A89B86]'}>
                        {label}
                      </span>
                      <span
                        className="font-num font-bold text-xs sm:text-sm"
                        style={{ color: isCritical ? '#FCA5A5' : isLow ? '#FCD34D' : dotColor }}
                      >
                        {Math.floor(state.resources[key])}
                      </span>
                      <span dir="ltr" className="font-num text-[10px] text-[#B6A993] hidden sm:inline">
                        {state.ratesPerMin[key] >= 0
                          ? `+${state.ratesPerMin[key]}`
                          : state.ratesPerMin[key]}
                      </span>
                      {hasAlert && (
                        <span
                          className={`text-[10px] font-bold ${
                            isCritical ? 'text-[#FCA5A5]' : 'text-[#FCD34D]'
                          }`}
                        >
                          {isCritical ? 'حرج' : 'منخفض'}
                        </span>
                      )}

                      {/* Tooltip handled by viewport-safe popover below resource bar */}
                    </div>
                  );
                })}
              </div>

              {hoveredResource && (() => {
                const flow = getResourceFlowDetails(
                  hoveredResource,
                  facilities,
                  soldiers,
                  economyBreakdown,
                  state.kingdoms
                );
                const alert = resourceAlerts[hoveredResource];
                return (
                  <div className="pointer-events-none fixed top-[102px] sm:top-[66px] right-3 z-50 w-[min(310px,calc(100vw-24px))] p-3 rounded-xl bg-[#14110E]/98 border border-[#D4A359]/45 shadow-2xl text-right">
                    <div className="flex items-center justify-between border-b border-[#D4A359]/20 pb-1.5 mb-2">
                      <span className="font-bold text-xs text-[#FFF8EB]">
                        تفصيل {RESOURCE_LABELS[hoveredResource]} اليومي
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          flow.net >= 0 ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                        }`}
                      >
                        <span dir="ltr" className="font-num inline-block">
                          {flow.net >= 0 ? `+${flow.net}` : flow.net}
                        </span>
                        {' / يوم'}
                      </span>
                    </div>

                    <div className="mb-2">
                      <div className="text-[10px] font-semibold text-[#6EE7B7] mb-1">
                        مصادر الدخل (
                        <span dir="ltr" className="font-num inline-block">
                          +{flow.totalIncome}
                        </span>
                        {' / يوم'})
                      </div>
                      {flow.incomeLines.length > 0 ? (
                        flow.incomeLines.map((line, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between text-[11px] text-[#EDE6D8] py-0.5"
                          >
                            <span>{line.label}</span>
                            <span dir="ltr" className="font-num text-[#6EE7B7] font-semibold">
                              +{line.amount}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-[10px] text-[#8E816D]">
                          {flow.emptyIncomeNote}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-[#D4A359]/15 pt-1.5">
                      <div className="text-[10px] font-semibold text-[#FCA5A5] mb-1">
                        أوجه الاستهلاك (
                        <span dir="ltr" className="font-num inline-block">
                          -{flow.totalConsumption}
                        </span>
                        {' / يوم'})
                      </div>
                      {flow.consumptionLines.length > 0 ? (
                        flow.consumptionLines.map((line, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between text-[11px] text-[#EDE6D8] py-0.5"
                          >
                            <span>{line.label}</span>
                            <span dir="ltr" className="font-num text-[#FCA5A5] font-semibold">
                              -{line.amount}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-[10px] text-[#8E816D]">
                          {flow.emptyConsumptionNote}
                        </div>
                      )}
                    </div>

                    {(() => {
                      const inTransitMap = getTotalLogisticsInTransit(state);
                      const inTransitAmt = Number(inTransitMap[hoveredResource].toFixed(1));
                      return (
                        <div className="border-t border-[#D4A359]/15 mt-1.5 pt-1.5 space-y-1 text-[10px]">
                          <div className="flex items-center justify-between text-[#D8CEBE]">
                            <span>حمولة قيد النقل للمخزن</span>
                            <span dir="ltr" className="font-num font-semibold text-[#F3D28C]">
                              {inTransitAmt > 0 ? `+${inTransitAmt}` : '0'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[#9D907B]">
                            <span>حد الأمان</span>
                            <span className="font-num text-[#D8CEBE]">{alert.threshold} وحدة</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              <span className="text-[#D4A359]/30 hidden xl:inline">|</span>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => setMilitaryModalOpen(true)}
                  title="اضغط لعرض صفحة القوة العسكرية وتفصيل مؤشر الجيش والتحصينات"
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#27221D] hover:bg-[#352E27] border border-[#D4A359]/35 text-[#FFF8EB] cursor-pointer"
                >
                  <Swords className="w-3 h-3 text-[#D4A359]" />
                  <span className="text-[#D8CEBE]">مؤشر الجيش</span>
                  <strong className="font-num text-[#F3D28C]">{militaryReport.armyIndex}</strong>
                </button>

                <span className="text-[#A89B86] hidden lg:inline">
                  الرعية <strong className="font-num text-[#FFF8EB]">{GAME_BALANCE.totalWorkers}</strong>
                </span>
                <span className="text-[#A89B86] hidden md:inline">
                  الجند <strong className="font-num text-[#FFF8EB]">{totalSoldiers}</strong>
                </span>
                <span className="text-[#A89B86]">
                  الأسوار{' '}
                  <strong dir="ltr" className="font-num inline-block text-[#FFF8EB]">
                    {militaryReport.fortifications.wallsPct}%
                  </strong>
                </span>
                <span className="text-[#A89B86] hidden sm:inline">
                  البوابة{' '}
                  <strong dir="ltr" className="font-num inline-block text-[#FFF8EB]">
                    {militaryReport.fortifications.gatePct}%
                  </strong>
                </span>
                <span className="text-[#A89B86] hidden lg:inline">
                  المعنويات{' '}
                  <strong
                    dir="ltr"
                    className={`font-num inline-block ${
                      state.morale < 40
                        ? 'text-[#FCA5A5]'
                        : state.morale < 55
                        ? 'text-[#FCD34D]'
                        : 'text-[#6EE7B7]'
                    }`}
                  >
                    {Math.round(state.morale)}%
                  </strong>
                </span>
                <span className="text-[#A89B86]">
                  اليوم <strong className="font-num text-[#FFF8EB]">{state.day}</strong>
                </span>
              </div>
            </div>

            {/* Left Cluster: View Switcher, Diplomacy Quick Open & Game Controls */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 shadow-lg">
                <button
                  type="button"
                  onClick={() => switchView('CASTLE')}
                  className={`flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    state.activeView === 'CASTLE'
                      ? 'bg-[#D4A359] text-[#12100E]'
                      : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
                  }`}
                >
                  <Castle className="w-3.5 h-3.5" />
                  <span>القلعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchView('WORLD_MAP')}
                  className={`flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    state.activeView === 'WORLD_MAP'
                      ? 'bg-[#D4A359] text-[#12100E]'
                      : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>الخريطة</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleOpenAttackCampaign()}
                className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-semibold shadow-lg cursor-pointer whitespace-nowrap ${
                  state.activeCampaign?.phase === 'awaiting_decision'
                    ? 'bg-[#1F5AA6] hover:bg-[#2563EB] border-[#FBBF24] text-[#FFF8EB] motion-safe:animate-pulse'
                    : state.activeCampaign
                    ? 'bg-[#9E2A2B] hover:bg-[#B83234] border-[#F97316] text-[#FFF8EB] motion-safe:animate-pulse'
                    : 'bg-[#2A1917]/95 hover:bg-[#3B211E] border-[#EF4444]/40 text-[#FEE2E2]'
                }`}
              >
                <Swords className="w-3.5 h-3.5 text-[#FCA5A5]" />
                <span>
                  {state.activeCampaign
                    ? state.activeCampaign.phase === 'awaiting_decision'
                      ? 'قرار النصر: احتلال أم نهب!'
                      : state.activeCampaign.phase === 'engaging'
                      ? 'معركة جارية!'
                      : 'حملة زاحفة'
                    : 'مهاجمة القلاع'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setDiplomacyKingdomId(state.selectedKingdomId ?? state.kingdoms[0].id)
                }
                className="flex items-center gap-1 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#27221D]/95 hover:bg-[#332B24] border border-[#D4A359]/35 text-[11px] sm:text-xs font-semibold text-[#FFF8EB] shadow-lg cursor-pointer whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#D4A359]" />
                <span>الدبلوماسية</span>
              </button>

              <button
                type="button"
                onClick={handleSaveGame}
                aria-label="حفظ اللعبة"
                title="حفظ التقدم"
                className="p-1.5 sm:p-2 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 text-[#D8CEBE] hover:text-[#FFF8EB] cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>

              <button
                type="button"
                onClick={handleLoadGame}
                aria-label="استرجاع الحفظ"
                title="استرجاع آخر حفظ"
                className="p-1.5 sm:p-2 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 text-[#D8CEBE] hover:text-[#FFF8EB] cursor-pointer hidden sm:inline-flex"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.muted = !muted;
                  setMuted(!muted);
                }}
                aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="p-1.5 sm:p-2 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 text-[#D8CEBE] hover:text-[#FFF8EB] cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  state.phase = state.phase === 'PLAYING' ? 'PAUSED' : 'PLAYING';
                  forceSyncUI();
                }}
                aria-label={state.phase === 'PLAYING' ? 'إيقاف مؤقت' : 'استئناف'}
                className="p-1.5 sm:p-2 rounded-xl bg-[#181411]/92 border border-[#D4A359]/25 text-[#D8CEBE] hover:text-[#FFF8EB] cursor-pointer"
              >
                {state.phase === 'PLAYING' ? (
                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Incoming Raid Alert Bar (only shown when an enemy column is actually marching) */}
          {incomingRaids.length > 0 && (
            <div className="pointer-events-none fixed top-[68px] right-4 z-20 flex flex-col gap-1.5">
              {incomingRaids.map((raid) => {
                const secs = Math.max(0, Math.ceil((1 - raid.progress) * raid.durationSec));
                return (
                  <div
                    key={raid.id}
                    className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-[#7F1D1D]/95 border border-[#EF4444]/50 text-xs text-[#FEF2F2] shadow-lg"
                  >
                    <Shield className="w-4 h-4 text-[#FCA5A5] shrink-0" />
                    <span>{raid.label}</span>
                    <span className="font-num font-bold">{secs}ث</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Compact Bottom-Right Chronicle Log (max 2 recent strategic lines) */}
          <div className="pointer-events-none fixed bottom-14 right-3 z-10 max-w-md hidden md:flex flex-col gap-1">
            {state.chronicle.slice(0, 2).map((entry) => (
              <div
                key={entry.id}
                className="px-3 py-1.5 rounded-lg bg-[#14110E]/82 border border-[#D4A359]/15 text-[11px] text-[#D8CEBE] truncate"
              >
                <span className="font-num text-[#D4A359] ml-1.5">اليوم {entry.day}</span>
                <span>· {entry.text}</span>
              </div>
            ))}
          </div>

          {/* World Map Quick Kingdom Action Bar */}
          {state.activeView === 'WORLD_MAP' && (
            <div className="pointer-events-auto fixed bottom-3 right-3 z-20 flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#181411]/95 border border-[#D4A359]/35 shadow-2xl max-w-[calc(100vw-24px)]">
              <div className="text-xs px-1">
                <span className="text-[#A89B86]">الوجهة: </span>
                <strong className="text-[#FFF8EB] font-display">{selectedKingdomObj.name}</strong>
              </div>
              {selectedKingdomObj.occupied ? (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102542] border border-[#3B82F6]/45 text-xs font-bold text-[#93C5FD] whitespace-nowrap">
                  <Crown className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>
                    قلعة محتلة تابعة لرايتك (حامية {selectedKingdomObj.garrisonAssigned ?? 0})
                  </span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenAttackCampaign(selectedKingdomObj.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9E2A2B] hover:bg-[#B83234] text-xs font-bold text-[#FFF8EB] cursor-pointer whitespace-nowrap"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>مهاجمة القلعة بالجيش</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiplomacyKingdomId(selectedKingdomObj.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] text-xs font-bold text-[#12100E] cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>مفاوضة الملك</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Tactical Side Command Drawer */}
          <CommandDrawer
            state={state}
            activeTab={drawerTab}
            onChangeTab={setDrawerTab}
            collapsed={drawerCollapsed}
            onToggleCollapsed={() => setDrawerCollapsed((c) => !c)}
            onSelectStructure={handleSelectStructure}
            onBuildOrUpgrade={handleBuildOrUpgrade}
            onRepairStructure={handleRepairStructure}
            onAdjustWorkers={handleAdjustWorkers}
            onTrainSoldier={handleTrainSoldier}
            onToggleSally={handleToggleSally}
            onSetDoctrine={handleSetDoctrine}
            onExecuteStewardAction={handleExecuteStewardAction}
            onSelectKingdom={handleSelectKingdom}
            onOpenDiplomacy={(kid) => setDiplomacyKingdomId(kid)}
            onOpenAttackCampaign={handleOpenAttackCampaign}
            onLaunchCaravan={handleLaunchCaravan}
          />

          {/* AI King Diplomacy Chat Modal */}
          {activeDiplomacyKingdom && (
            <DiplomacyModal
              kingdom={activeDiplomacyKingdom}
              gameState={state}
              onClose={() => setDiplomacyKingdomId(null)}
              onSendEnvoyGift={handleSendEnvoyGift}
              onApplyDiplomacyResult={handleApplyDiplomacyResult}
              onAcceptCounterOffer={handleAcceptCounterOffer}
            />
          )}

          {/* Section 9: Military Power Page Modal */}
          {militaryModalOpen && (
            <MilitaryPowerModal
              state={state}
              onClose={() => setMilitaryModalOpen(false)}
            />
          )}

          {/* Offensive Military Campaign, Victory Decision & Battle Report Modal */}
          {(attackModalOpen ||
            (!state.activeCampaign && state.lastCampaignReport) ||
            (state.activeCampaign?.phase === 'awaiting_decision' &&
              dismissedDecisionId !== state.activeCampaign.id)) && (
            <AttackCampaignModal
              state={state}
              initialKingdomId={attackTargetKingdomId}
              onClose={() => {
                if (!state.activeCampaign && state.lastCampaignReport) {
                  handleDismissCampaignReport();
                } else if (state.activeCampaign?.phase === 'awaiting_decision') {
                  setDismissedDecisionId(state.activeCampaign.id);
                }
                setAttackModalOpen(false);
              }}
              onLaunchCampaign={handleLaunchCampaign}
              onSetPriority={handleSetCampaignPriority}
              onRetreat={handleRetreatCampaign}
              onResolveVictoryDecision={handleResolveVictoryDecision}
              onDismissReport={handleDismissCampaignReport}
            />
          )}

          {/* Pause / Victory / Defeat Modal */}
          <GameOverModal
            state={state}
            onResume={() => {
              state.phase = 'PLAYING';
              forceSyncUI();
            }}
            onContinueEndless={() => {
              state.phase = 'PLAYING';
              forceSyncUI();
            }}
            onRestart={handleRestart}
          />
        </>
      )}
    </div>
  );
}
