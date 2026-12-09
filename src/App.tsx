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
  Hammer,
  Swords,
  Home,
  FlaskConical,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { AttackCampaignModal } from './components/AttackCampaignModal';
import { CastleCanvas } from './components/CastleCanvas';
import { CommandDrawer, type DrawerTab } from './components/CommandDrawer';
import { DiplomacyModal } from './components/DiplomacyModal';
import { GameOverModal } from './components/GameOverModal';
import { MilitaryPowerModal } from './components/MilitaryPowerModal';
import { TechTreeModal } from './components/TechTreeModal';
import { TitleScreen } from './components/TitleScreen';
import {
  WorldMapCanvas,
  type WorldMapViewMode,
} from './components/WorldMapCanvas';
import { WorldWealthPanel } from './components/WorldWealthPanel';
import { GAME_BALANCE } from './config/balance';
import type { WorldResourceSpec } from './engine/worldGen';
import { BUILDING_SPECS, RESOURCE_LABELS, SOLDIER_SPECS } from './data/gameData';
import {
  launchOffensiveCampaign,
  orderCampaignRetreat,
  resolveCampaignVictoryDecision,
  setCampaignPriority,
} from './engine/campaign';
import {
  buildResidentialHouse,
  computeHousingSummary,
} from './engine/demographics';
import {
  computeDailyEconomyBreakdown,
  getFacilitySourceStatus,
  getResourceAlerts,
  getResourceFlowDetails,
  setFacilityWorkers,
} from './engine/economy';
import { getProductionModifiers, startResearch } from './engine/tech';
import { pendingEvents, resolveDiploEvent } from './engine/diplomacy';
import { getBuildRequirement, housesAllowedForKeep } from './engine/castleLevels';
import { DiplomacyInbox } from './components/DiplomacyInbox';
import { isDevMode } from './components/caravanIntro';

/** Stock given in test mode (?dev=1) so every building can be tried */
const DEV_RESOURCES = { food: 3000, wood: 5000, stone: 5000, iron: 1000, gold: 1000 } as const;
import { BuildMenu } from './components/BuildMenu';
import { STAGE1_BLUEPRINTS, applyPlacedOrigins, isFreePlaceable } from './config/architecture';
import { isoGridToSimPoint } from './engine/isoGrid';
import { applyFacilityRoutes } from './engine/logistics';
import { checkFreePlacement, placementOriginFromCursor } from './engine/placement';
import { TECH_NODES } from './data/techTree';
import { MERC_SPECS, type MercId } from './engine/mercenaries';
import { DEFENSE_SPECS, type DefenseId } from './engine/defenses';
import { CIVIC_SPECS, buildCivic, setTaxLevel, type CivicId } from './engine/civic';
import { computeMilitaryPowerReport } from './engine/military';
import { getTotalLogisticsInTransit } from './engine/logistics';
import { loadGameFromStorage, saveGameToStorage } from './engine/storage';
import { computeCaravanReturn } from './engine/trade';
import {
  addChronicle,
  canAfford,
  cancelCivilianEvacuation,
  clamp,
  computeDefenseRating,
  computeRatesPerMin,
  computeSoldierCounts,
  computeWallIntegrityPct,
  createInitialGameState,
  ensurePopulationState,
  extractFacilityStates,
  getCivilianEvacuationSummary,
  getRecruitmentSummary,
  getRepairCost,
  getStructureActionCost,
  orderCivilianEvacuation,
  recruitSoldier,
  setRallyPoint,
  autoStaffNewFacility,
  hireMercenaryUnit,
  buildDefenseWork,
  spendResources,
  relocateFacilityCivilians,
  syncFacilityCivilians,
  stanceFromRelation,
  stepGameSimulation,
  uid,
} from './engine/simulation';
import type {
  AIDoctrine,
  ActiveView,
  CastleStructure,
  CampaignTargetPriority,
  CampaignVictoryDecision,
  DifficultyLevel,
  GameState,
  GateEmergencyMode,
  ResourceKey,
  SoldierType,
  WorldResourceId,
} from './types/game';

export default function App() {
  const stateRef = useRef<GameState>(createInitialGameState('normal'));
  const [, setTickVersion] = useState(0);
  const [muted, setMuted] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('folk');
  // While the caravan opening plays, the controls are hidden and only the scene remains
  const [introPlaying, setIntroPlaying] = useState(false);
  const [buildMenuOpen, setBuildMenuOpen] = useState(false);
  const [drawerCollapsed, setDrawerCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [diplomacyKingdomId, setDiplomacyKingdomId] = useState<string | null>(null);
  const [militaryModalOpen, setMilitaryModalOpen] = useState<boolean>(false);
  const [techModalOpen, setTechModalOpen] = useState<boolean>(false);
  const [rallyMode, setRallyMode] = useState<boolean>(false);
  const [placingId, setPlacingId] = useState<string | null>(null);
  const [attackModalOpen, setAttackModalOpen] = useState<boolean>(false);
  const [attackTargetKingdomId, setAttackTargetKingdomId] = useState<string | null>(null);
  const [dismissedDecisionId, setDismissedDecisionId] = useState<string | null>(null);
  const [hoveredResource, setHoveredResource] = useState<ResourceKey | null>(null);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const simSpeedRef = useRef<1 | 2>(1);
  const [worldMapMode, setWorldMapMode] = useState<WorldMapViewMode>('world');
  const [resourceFilter, setResourceFilter] = useState<WorldResourceId | null>(null);
  const [hoveredTileInfo, setHoveredTileInfo] = useState<{
    col: number;
    row: number;
    biomeName: string;
    resSpec?: WorldResourceSpec;
  } | null>(null);
  const [wealthPanelOpen, setWealthPanelOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const forceSyncUI = useCallback(() => {
    setTickVersion((v) => (v + 1) % 1000000);
  }, []);

  const uiAccumRef = useRef<number>(0);
  const pauseUiRef = useRef<boolean>(false);
  pauseUiRef.current = Boolean(diplomacyKingdomId || militaryModalOpen);

  const stepFrame = useCallback(
    (rawDt: number): number => {
      const s = stateRef.current;
      if (s.phase === 'PLAYING' && !pauseUiRef.current) {
        const clampedDt = Math.min(0.05, Math.max(0, rawDt));
        const speed = simSpeedRef.current;
        stepGameSimulation(s, clampedDt * speed);
        uiAccumRef.current += clampedDt;
        if (uiAccumRef.current >= 0.16) {
          uiAccumRef.current = 0;
          forceSyncUI();
        }
        return speed;
      }
      return 0;
    },
    [forceSyncUI]
  );

  // World Map view background simulation loop (Castle view steps synchronously inside CastleCanvas RAF)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      const s = stateRef.current;
      if (s.phase !== 'PLAYING' || s.activeView !== 'CASTLE') {
        stepFrame(rawDt);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [stepFrame]);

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

  const handleStart = (difficulty: DifficultyLevel, customSeed?: number) => {
    const seed =
      customSeed && customSeed > 0
        ? customSeed
        : ((Math.random() * 1e9) | 0) + 1;
    const fresh = createInitialGameState(difficulty, seed, 'caravan');
    fresh.phase = 'PLAYING';
    if (isDevMode()) fresh.resources = { ...DEV_RESOURCES };
    stateRef.current = fresh;
    setResourceFilter(null);
    soundEngine.playFanfare();
    forceSyncUI();
  };

  const handleRestart = (customSeed?: number, keepWorldView = false) => {
    const prevView = stateRef.current.activeView;
    const seed =
      customSeed && customSeed > 0
        ? customSeed
        : ((Math.random() * 1e9) | 0) + 1;
    const fresh = createInitialGameState(stateRef.current.difficulty, seed, 'caravan');
    fresh.phase = 'PLAYING';
    if (isDevMode()) fresh.resources = { ...DEV_RESOURCES };
    if (keepWorldView) {
      fresh.activeView = prevView;
    }
    stateRef.current = fresh;
    setDiplomacyKingdomId(null);
    setResourceFilter(null);
    setHoveredTileInfo(null);
    soundEngine.playFanfare();
    forceSyncUI();
  };

  const handleSelectStructure = useCallback(
    (structureId: string | null) => {
      if (structureId?.startsWith('civic_')) {
        setDrawerTab('folk');
        if (typeof window === 'undefined' || window.innerWidth >= 768) setDrawerCollapsed(false);
        forceSyncUI();
        return;
      }
      // One floating window at a time: picking a building closes the build menu
      if (structureId) setBuildMenuOpen(false);
      stateRef.current.selectedStructureId = structureId;
      if (structureId?.startsWith('barracks')) {
        setDrawerTab('barracks');
        setBuildMenuOpen(false);
        if (typeof window === 'undefined' || window.innerWidth >= 768) setDrawerCollapsed(false);
        forceSyncUI();
        return;
      }
      if (structureId) {
        setDrawerTab('folk');
        if (typeof window === 'undefined' || window.innerWidth >= 768) {
          setDrawerCollapsed(false);
        }
      }
      forceSyncUI();
    },
    [forceSyncUI]
  );

  function completeFirstBuild(s: GameState, target: CastleStructure) {
    const hasMasonry = s.unlockedTechs.includes('reinforced_masonry');
    target.built = true;
    target.level = 1;
    target.maxHp = hasMasonry ? Math.round(target.maxHp * 1.25) : target.maxHp;
    target.hp = target.maxHp;
    autoStaffNewFacility(s, target.id);
    addChronicle(s, 'economy', `تم تشييد ${target.name} بنجاح.`);
  }

  useEffect(() => {
    if (!placingId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlacingId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placingId]);

  const handleBuildOrUpgrade = (structureId: string) => {
    const s = stateRef.current;
    const target = s.structures.find((item) => item.id === structureId);
    if (!target) return;
    s.selectedStructureId = structureId;
    if (target.built && target.level >= target.maxLevel) return;
    const reason = getBuildRequirement(s, target);
    if (reason) {
      addChronicle(s, 'economy', reason);
      forceSyncUI();
      return;
    }

    if (!target.built && isFreePlaceable(structureId)) {
      setPlacingId(structureId);
      setBuildMenuOpen(false);
      s.selectedStructureId = null;
      addChronicle(s, 'economy', `اختر مكانًا على الأرض لوضع ${target.name}.`);
      forceSyncUI();
      return;
    }

    const cost = getStructureActionCost(target);
    if (!canAfford(s.resources, cost)) return;
    s.resources = spendResources(s.resources, cost);

    if (!target.built) {
      completeFirstBuild(s, target);
    } else {
      target.level += 1;
      target.maxHp = Math.round(target.maxHp * 1.28);
      target.hp = target.maxHp;
      if (target.type === 'keep') {
        s.maxHouses = housesAllowedForKeep(target.level);
        // The wooden outpost turns into stone once it grows past level 1
        if (target.level >= 2) target.material = 'stone';
      }
      addChronicle(s, 'economy', `تمت ترقية ${target.name} إلى المستوى ${target.level}.`);
    }
    s.score += 30;
    ensurePopulationState(s);
    soundEngine.playBuild();
    forceSyncUI();
  };

  const handlePlaceStructure = (gx: number, gy: number) => {
    const s = stateRef.current;
    if (!placingId) return;
    const target = s.structures.find((item) => item.id === placingId);
    if (!target || target.built) {
      setPlacingId(null);
      return;
    }
    const origin = placementOriginFromCursor(placingId, gx, gy);
    if (!origin) return;
    const check = checkFreePlacement(s.structures, s.placements, placingId, origin);
    if (!check.ok) {
      addChronicle(s, 'economy', check.reason ?? 'لا يمكن البناء هنا.');
      forceSyncUI();
      return;
    }
    const cost = getStructureActionCost(target);
    if (!canAfford(s.resources, cost)) {
      addChronicle(s, 'economy', `لا تكفي الموارد لوضع ${target.name} هنا.`);
      forceSyncUI();
      return;
    }
    s.resources = spendResources(s.resources, cost);
    s.placements = { ...(s.placements ?? {}), [placingId]: { gx: origin.minGx, gy: origin.minGy } };
    applyPlacedOrigins(s.placements);
    relocateFacilityCivilians(s);
    applyFacilityRoutes(s);
    const bp = STAGE1_BLUEPRINTS[placingId];
    const pt = isoGridToSimPoint(bp.anchorGx, bp.anchorGy);
    target.x = pt.x;
    target.y = pt.y;
    completeFirstBuild(s, target);
    s.selectedStructureId = placingId;
    setPlacingId(null);
    forceSyncUI();
  };

  const handleDemolishStructure = (structureId: string) => {
    const s = stateRef.current;
    const target = s.structures.find((item) => item.id === structureId);
    if (!target || !target.built || !isFreePlaceable(structureId)) return;
    const base = (BUILDING_SPECS[target.type]?.baseCost ?? {}) as Partial<Record<ResourceKey, number>>;
    const refund = { ...s.resources };
    for (const k of Object.keys(base) as ResourceKey[]) {
      refund[k] = refund[k] + Math.floor((base[k] ?? 0) * 0.5);
    }
    s.resources = refund;
    target.built = false;
    target.level = 0;
    target.hp = 0;
    target.workersAssigned = 0;
    if (s.placements) delete s.placements[structureId];
    applyPlacedOrigins(s.placements);
    syncFacilityCivilians(s);
    relocateFacilityCivilians(s);
    applyFacilityRoutes(s);
    if (s.selectedStructureId === structureId) s.selectedStructureId = null;
    addChronicle(s, 'economy', `تم هدم ${target.name} واسترداد نصف تكلفته الأساسية.`);
    forceSyncUI();
  };

  const handleBuildHouse = () => {
    const s = stateRef.current;
    const res = buildResidentialHouse(s);
    if (!res.ok) {
      if (res.reason) {
        addChronicle(s, 'economy', res.reason);
      }
      forceSyncUI();
      return;
    }
    s.selectedStructureId = `house_${res.builtHouses}`;
    setDrawerTab('folk');
    if (typeof window === 'undefined' || window.innerWidth >= 768) {
      setDrawerCollapsed(false);
    }
    addChronicle(
      s,
      'economy',
      `شُيِّد بيت الرعية #${res.builtHouses} داخل الساحة الموسعة (+${GAME_BALANCE.demographics.membersPerHouse} سعة سكنية).`
    );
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
    if (
      delta > 0 &&
      (target.type === 'farm' || target.type === 'lumber' || target.type === 'quarry')
    ) {
      const srcStatus = getFacilitySourceStatus(target.type, s.worldSummary, s.resources);
      if (!srcStatus.canExtractRaw) {
        addChronicle(
          s,
          'economy',
          srcStatus.warningAr ?? 'لا يتوفر مصدر طبيعي لهذا المورد بأرض قلعتك.'
        );
        forceSyncUI();
        return;
      }
    }
    ensurePopulationState(s);
    const facilities = extractFacilityStates(s.structures);
    const updated = setFacilityWorkers(
      facilities,
      structureId,
      target.workersAssigned + delta,
      s.civilianPopulation ?? GAME_BALANCE.startingPopulation,
      true
    );
    if (updated) {
      const f = facilities.find((item) => item.id === structureId);
      if (f) {
        target.workersAssigned = f.workers;
        target.lockedByPlayer = f.lockedByPlayer;
      }
      syncFacilityCivilians(s);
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
    const res = recruitSoldier(s, type);
    if (!res.ok) {
      if (res.reason) {
        addChronicle(s, 'combat', `تعذر تجنيد ${SOLDIER_SPECS[type].name}: ${res.reason}.`);
      }
      forceSyncUI();
      return;
    }
    soundEngine.playBuild();
    forceSyncUI();
  };

  const handleToggleSally = () => {
    stateRef.current.sallyActive = !stateRef.current.sallyActive;
    soundEngine.playSwordClink();
    forceSyncUI();
  };

  const handleBuildCivic = (id: CivicId) => {
    const res = buildCivic(stateRef.current, id);
    if (res.ok) {
      soundEngine.playBuild();
      addChronicle(stateRef.current, 'economy', `تم تشييد ${CIVIC_SPECS[id].name}.`);
      stateRef.current.score += 20;
      stateRef.current.ratesPerMin = computeRatesPerMin(stateRef.current);
    }
    forceSyncUI();
    return res;
  };

  const handleHireMercenary = (id: MercId) => {
    const res = hireMercenaryUnit(stateRef.current, id);
    if (res.ok) {
      soundEngine.playBuild();
      addChronicle(stateRef.current, 'combat', `انضم ${MERC_SPECS[id].name} إلى جيشك مقابل الذهب.`);
    }
    forceSyncUI();
    return res;
  };

  const handleBuildDefense = (id: DefenseId) => {
    const res = buildDefenseWork(stateRef.current, id);
    if (res.ok) {
      soundEngine.playBuild();
      addChronicle(stateRef.current, 'combat', `اكتمل بناء ${DEFENSE_SPECS[id].name}.`);
    }
    forceSyncUI();
    return res;
  };

  const handleSetTax = (level: number) => {
    setTaxLevel(stateRef.current, level);
    forceSyncUI();
  };

  const handleStartResearch = (id: string) => {
    const res = startResearch(stateRef.current, id);
    if (res.ok) soundEngine.playBuild();
    forceSyncUI();
    return res;
  };

  const handlePickRally = (gx: number, gy: number) => {
    const res = setRallyPoint(stateRef.current, gx, gy);
    if (res.ok) {
      soundEngine.playBuild();
      setRallyMode(false);
      addChronicle(stateRef.current, 'combat', 'تم تحديد نقطة تجمع جديدة للجنود.');
    }
    forceSyncUI();
    return res;
  };

  const handleOrderEvacuation = () => {
    const s = stateRef.current;
    const hasEnemies = s.units.some((u) => u.faction === 'enemy' && u.hp > 0);
    if (s.evacuationOrdered && !hasEnemies) {
      cancelCivilianEvacuation(s);
    } else {
      orderCivilianEvacuation(s);
    }
    forceSyncUI();
  };

  const handleSetGateMode = (mode: GateEmergencyMode) => {
    const s = stateRef.current;
    if (s.gateEmergencyMode === mode) return;
    s.gateEmergencyMode = mode;
    if (mode === 'sealed') {
      soundEngine.playSwordClink();
      addChronicle(s, 'combat', 'أُغلقت البوابة الجنوبية بإحكام لصد الاقتحام.');
    } else if (mode === 'open_for_evac') {
      soundEngine.playBuild();
      addChronicle(s, 'combat', 'فُتحت البوابة الجنوبية لإدخال بقية السكان الفارّين.');
    } else {
      addChronicle(s, 'combat', 'تم ضبط البوابة الجنوبية على الوضع التلقائي الذكي.');
    }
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
    if (!k || giveResource === receiveResource || !(giveAmount > 0)) return;
    if (!k.occupied && (k.stance === 'war' || k.stance === 'hostile')) return;
    if (s.resources[giveResource] < giveAmount) return;
    const receiveAmount = computeCaravanReturn(k, giveResource, giveAmount, receiveResource);
    if (receiveAmount < 1) {
      addChronicle(s, 'economy', 'الكمية المرسلة أقل من أن تعود بأي حمولة؛ زد الكمية.');
      forceSyncUI();
      return;
    }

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

  const handleResolveDiploEvent = (eventId: string, optionId: string) => {
    const s = stateRef.current;
    const res = resolveDiploEvent(s, eventId, optionId, (t) => addChronicle(s, 'diplomacy', t));
    if (res.ok) soundEngine.playTradeChime();
    forceSyncUI();
    return res;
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
  const popSummary = getRecruitmentSummary(state);
  const housingSummary = computeHousingSummary(state);
  const facilities = extractFacilityStates(state.structures);
  const economyBreakdown = computeDailyEconomyBreakdown(
    facilities,
    soldiers,
    state.resources.wood,
    popSummary.totalCitizens,
    state.kingdoms,
    getProductionModifiers(state)
  );
  const resourceAlerts = getResourceAlerts(state.resources, economyBreakdown);
  const activeDiplomacyKingdom = diplomacyKingdomId
    ? state.kingdoms.find((k) => k.id === diplomacyKingdomId) ?? null
    : null;
  const incomingRaids = state.expeditions.filter((e) => e.kind === 'enemy_raid');
  const evacSummary = getCivilianEvacuationSummary(state);
  const showSiegeAlertPanel =
    incomingRaids.length > 0 ||
    evacSummary.evacuationActive ||
    evacSummary.casualtiesCount > 0 ||
    state.gateEmergencyMode !== 'auto';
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
    <div
      className="w-screen h-screen overflow-hidden bg-[#12100E] flex flex-col select-none"
      data-intro={introPlaying ? 'on' : undefined}
    >
      {state.phase === 'TITLE' ? (
        <TitleScreen onStart={handleStart} />
      ) : (
        <>
          {/* Refined Royal Top Command Bar */}
          <header className="command-header-surface shrink-0 z-30 border-b border-[#D4A359]/24 px-2.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Right Cluster: Resources & Military Index Readout */}
            <div className="command-card-surface flex flex-wrap items-center gap-x-2.5 gap-y-1 sm:gap-3 px-3 py-1.5 rounded-xl border border-[#D4A359]/22 text-[11px] sm:text-xs max-w-full">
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
                  // Stock levels are shown as plain numbers: no alert colours, icons or labels.
                  const isCritical = false;
                  const isLow = false;
                  const hasAlert = false;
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
                  state.kingdoms,
                  popSummary.totalCitizens,
                  getProductionModifiers(state)
                );
                const alert = resourceAlerts[hoveredResource];
                return (
                  <div className="command-panel-surface pointer-events-none fixed top-[102px] sm:top-[66px] right-3 z-50 w-[min(310px,calc(100vw-24px))] p-3 rounded-xl border border-[#D4A359]/45 text-right">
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

              <span className="w-px h-4 bg-[#D4A359]/25 hidden xl:inline-block" aria-hidden="true" />

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerTab('folk');
                    setDrawerCollapsed(false);
                  }}
                  title="شعبية الحاكم: الضرائب وتنوع الطعام والحانة والكنيسة"
                  className="command-btn-dark flex items-center gap-1.5 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  <span className="text-[#D8CEBE]">الشعبية</span>
                  <strong className="font-num text-[#F3D28C]">{Math.round(state.popularity?.value ?? 50)}</strong>
                </button>
                <button
                  type="button"
                  onClick={() => setTechModalOpen(true)}
                  title="شجرة التكنولوجيا: ابحث عن تقنيات تقوي اقتصادك وجيشك وتحصيناتك"
                  className="command-btn-dark flex items-center gap-1.5 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  <FlaskConical className="w-3 h-3 text-[#E2B46C]" />
                  <span className="text-[#D8CEBE]">التكنولوجيا</span>
                  <strong className="font-num text-[#F3D28C]">
                    {state.research?.active ? '⏳' : `${state.research?.done.length ?? 0}/${TECH_NODES.length}`}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() => setMilitaryModalOpen(true)}
                  title="اضغط لعرض صفحة القوة العسكرية وتفصيل مؤشر الجيش والتحصينات"
                  className="command-btn-dark flex items-center gap-1.5 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  <Swords className="w-3 h-3 text-[#E2B46C]" />
                  <span className="text-[#D8CEBE]">مؤشر الجيش</span>
                  <strong className="font-num text-[#F3D28C]">{militaryReport.armyIndex}</strong>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectStructure('keep_main')}
                  title={`العائلة الحاكمة (${housingSummary.royalFamilyCount}) + الرعية (${housingSummary.commonerPopulation}) · متاح للتجنيد ${popSummary.availableRecruits}`}
                  className="hidden lg:inline-flex items-center gap-1 text-[#A89B86] hover:text-[#FFF8EB] cursor-pointer"
                >
                  <span>الرعية</span>
                  <strong className="font-num text-[#FFF8EB]">
                    {popSummary.totalCitizens}/{popSummary.maxPopulation}
                  </strong>
                  <span className="text-[10px] text-[#6EE7B7]">
                    (+{housingSummary.royalFamilyCount} حاكمة)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectStructure(housingSummary.builtHouses > 0 ? 'house_1' : 'keep_main')}
                  title={`معادلة البيوت: كل ${housingSummary.membersPerHouse} أفراد = بيت (سعة ${housingSummary.housingCapacity})`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                    'bg-[#171310] border-[#D4A359]/20 text-[#C8BCA8] hover:text-[#FFF8EB] hover:border-[#D4A359]/40'
                  }`}
                >
                  <Home className="w-3 h-3 text-[#E2B46C]" />
                  <span>بيوت</span>
                  <strong className="font-num text-[#FFF8EB]">
                    {housingSummary.builtHouses}/{housingSummary.housesRequired}
                  </strong>
                </button>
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
              <div className="ctl-seg" role="group" aria-label="تبديل العرض">
                <button
                  type="button"
                  onClick={() => switchView('CASTLE')}
                  aria-pressed={state.activeView === 'CASTLE'}
                  className={`ctl-seg-item ${state.activeView === 'CASTLE' ? 'is-active' : ''}`}
                >
                  <Castle className="w-4 h-4" />
                  <span>القلعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchView('WORLD_MAP')}
                  aria-pressed={state.activeView === 'WORLD_MAP'}
                  className={`ctl-seg-item ${state.activeView === 'WORLD_MAP' ? 'is-active' : ''}`}
                >
                  <MapIcon className="w-4 h-4" />
                  <span>الخريطة</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleOpenAttackCampaign()}
                className={`ctl ${
                  state.activeCampaign?.phase === 'awaiting_decision'
                    ? 'bg-[#1F5AA6] hover:bg-[#2563EB] border border-[#FBBF24] text-[#FFF8EB] motion-safe:animate-pulse'
                    : state.activeCampaign
                    ? 'command-btn-crimson motion-safe:animate-pulse'
                    : 'command-btn-crimson'
                }`}
              >
                <Swords className="w-4 h-4 text-[#FECACA]" />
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
                className="ctl command-btn-dark"
              >
                <MessageSquare className="w-4 h-4 text-[#E2B46C]" />
                <span>الدبلوماسية</span>
              </button>

              {/* Time & session controls: play/pause, speed, then save / load / sound */}
              <div className="ctl-seg items-center" role="group" aria-label="التحكم في الزمن والحفظ">
                <button
                  type="button"
                  onClick={() => {
                    state.phase = state.phase === 'PLAYING' ? 'PAUSED' : 'PLAYING';
                    forceSyncUI();
                  }}
                  aria-label={state.phase === 'PLAYING' ? 'إيقاف مؤقت' : 'استئناف'}
                  title={state.phase === 'PLAYING' ? 'إيقاف مؤقت' : 'استئناف اللعب'}
                  className={`ctl-seg-item is-icon ${state.phase === 'PLAYING' ? '' : 'is-active'}`}
                >
                  {state.phase === 'PLAYING' ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </button>

                {([1, 2] as const).map((speed) => (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => {
                      simSpeedRef.current = speed;
                      setSimSpeed(speed);
                    }}
                    aria-pressed={simSpeed === speed}
                    aria-label={`سرعة الزمن ${speed}×`}
                    title={`سرعة المحاكاة ${speed}×`}
                    className={`ctl-seg-item font-num ${simSpeed === speed ? 'is-active' : ''}`}
                  >
                    <span dir="ltr">{speed}×</span>
                  </button>
                ))}

                <span className="ctl-dock-sep" aria-hidden="true" />

                <button
                  type="button"
                  onClick={handleSaveGame}
                  aria-label="حفظ اللعبة"
                  title="حفظ التقدم"
                  className="ctl-seg-item is-icon"
                >
                  <Save className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleLoadGame}
                  aria-label="استرجاع الحفظ"
                  title="استرجاع آخر حفظ"
                  className="ctl-seg-item is-icon"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.muted = !muted;
                    setMuted(!muted);
                  }}
                  aria-pressed={muted}
                  aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  className="ctl-seg-item is-icon"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </header>

          {/* Main Workspace Row: Right Panel (World Wealth) + Center Playfield + Left Drawer (Command) */}
          <div className="flex-1 min-h-0 flex relative overflow-hidden">
            {/* World Wealth, Luck Evaluation & Interactive 9-Resource Legend (Right Sidebar in RTL) */}
            {state.activeView === 'WORLD_MAP' && (
              <WorldWealthPanel
                state={state}
                mapViewMode={worldMapMode}
                onChangeMapViewMode={setWorldMapMode}
                selectedResourceFilter={resourceFilter}
                onSelectResourceFilter={setResourceFilter}
                hoveredTileInfo={hoveredTileInfo}
                open={wealthPanelOpen}
                onToggleOpen={() => setWealthPanelOpen((o) => !o)}
              />
            )}

            {/* Center Unobstructed Playfield */}
            <main className="flex-1 min-w-0 relative h-full overflow-hidden">
              {placingId && state.activeView === 'CASTLE' && (
                <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 rounded-xl border border-amber-300/60 bg-stone-900/90 px-4 py-2 text-sm text-amber-100 shadow-lg">
                  <span>انقر على الأرض لوضع {STAGE1_BLUEPRINTS[placingId]?.labelAr ?? 'المبنى'}</span>
                  <button
                    type="button"
                    onClick={() => setPlacingId(null)}
                    className="rounded-lg border border-amber-300/50 px-3 py-1 text-xs hover:bg-amber-300/10"
                  >
                    إلغاء (Esc)
                  </button>
                </div>
              )}
              {state.activeView === 'CASTLE' ? (
                <CastleCanvas
                  stateRef={stateRef}
                  onIntroChange={setIntroPlaying}
                  onSelectStructure={handleSelectStructure}
                  onStepFrame={stepFrame}
                  rallyMode={rallyMode}
                  onPickRally={handlePickRally}
                  placingId={placingId}
                  onPlaceStructure={handlePlaceStructure}
                />
              ) : (
                <WorldMapCanvas
                  stateRef={stateRef}
                  mapViewMode={worldMapMode}
                  selectedResourceFilter={resourceFilter}
                  onSelectKingdom={handleSelectKingdom}
                  onSelectResourceFilter={setResourceFilter}
                  onHoverTileInfo={setHoveredTileInfo}
                />
              )}

              {/* Incoming Raid & Civilian Evacuation Alert Bar (contained inside <main>) */}
              {showSiegeAlertPanel && (
                <div
                  className={`pointer-events-none absolute right-3 z-20 flex flex-col gap-1.5 max-w-[min(390px,calc(100%-24px))] ${
                    state.activeView === 'WORLD_MAP' && !wealthPanelOpen ? 'top-14' : 'top-3'
                  }`}
                >
                  {incomingRaids.map((raid) => {
                    const secs = Math.max(0, Math.ceil((1 - raid.progress) * raid.durationSec));
                    return (
                      <div
                        key={raid.id}
                        className="pointer-events-auto flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-lg bg-[#7F1D1D]/95 border border-[#EF4444]/55 text-xs text-[#FEF2F2] shadow-lg"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Shield className="w-4 h-4 text-[#FCA5A5] shrink-0" />
                          <span className="truncate">{raid.label}</span>
                        </div>
                        <span className="font-num font-bold shrink-0">{secs}ث</span>
                      </div>
                    );
                  })}

                  {(evacSummary.evacuationActive ||
                    evacSummary.casualtiesCount > 0 ||
                    state.gateEmergencyMode !== 'auto') && (
                    <div className="pointer-events-auto flex flex-col gap-2 px-3.5 py-2.5 rounded-lg bg-[#1A1411]/95 border border-[#D4A359]/40 text-xs text-[#EDE6D8] shadow-xl">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="font-bold text-[#FCD34D]">
                          {evacSummary.outsideAtRiskCount > 0
                            ? 'إخلاء الرعية للقصبة جارٍ'
                            : evacSummary.evacuationActive
                            ? 'الرعية محتمون داخل القصبة'
                            : 'حالة البوابة والضحايا'}
                        </span>
                        <span className="text-[11px] font-num text-[#C8BCA8]">
                          بالداخل <strong className="text-[#6EE7B7]">{evacSummary.shelteredCount}</strong>
                          {' · '}بالخارج{' '}
                          <strong
                            className={
                              evacSummary.outsideAtRiskCount > 0 ? 'text-[#FCD34D]' : 'text-[#EDE6D8]'
                            }
                          >
                            {evacSummary.outsideAtRiskCount}
                          </strong>
                          {evacSummary.casualtiesCount > 0 && (
                            <>
                              {' · '}ضحايا{' '}
                              <strong className="text-[#FCA5A5]">{evacSummary.casualtiesCount}</strong>
                            </>
                          )}
                          {' · '}البوابة{' '}
                          <strong className={evacSummary.gateOpen ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                            {evacSummary.gateOpen ? 'مفتوحة' : 'مغلقة'}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(!state.evacuationOrdered ||
                          !state.units.some((u) => u.faction === 'enemy' && u.hp > 0)) && (
                          <button
                            type="button"
                            onClick={handleOrderEvacuation}
                            className="ctl ctl-sm ctl-amber"
                          >
                            {state.evacuationOrdered
                              ? 'إلغاء النفير وعودة السكان'
                              : 'نفير الإخلاء للقصبة'}
                          </button>
                        )}

                        <div className="ctl-seg" role="group" aria-label="وضع البوابة">
                          {(
                            [
                              ['auto', 'تلقائي'],
                              ['open_for_evac', 'فتح للفارين'],
                              ['sealed', 'إغلاق فوري'],
                            ] as Array<[GateEmergencyMode, string]>
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => handleSetGateMode(mode)}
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
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Bottom-Right Chronicle Log (strictly above zoom controls inside Castle playfield) */}
              {state.activeView === 'CASTLE' && (
                <div className="pointer-events-none absolute bottom-16 right-3 z-10 max-w-md hidden md:flex flex-col gap-1">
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
              )}

              {/* World Map Quick Kingdom Action Bar (contained strictly inside <main>, clear of sidebars & zoom bar) */}
              {state.activeView === 'WORLD_MAP' && (
                <div className="ctl-dock pointer-events-auto absolute bottom-3 right-3 z-20 flex-wrap gap-2 max-w-[calc(100%-175px)]">
                  <div className="text-xs px-2">
                    <span className="text-[#A89B86]">الوجهة: </span>
                    <strong className="text-[#FFF8EB] font-display text-sm">
                      {selectedKingdomObj.name}
                    </strong>
                  </div>
                  <span className="ctl-dock-sep hidden sm:block" aria-hidden="true" />
                  {selectedKingdomObj.occupied ? (
                    <div className="flex items-center gap-1.5 px-3 min-h-9 rounded-[10px] bg-[#102542] border border-[#3B82F6]/45 text-xs font-bold text-[#93C5FD]">
                      <Crown className="w-4 h-4 text-[#60A5FA] shrink-0" />
                      <span>
                        قلعة محتلة تابعة لرايتك (حامية {selectedKingdomObj.garrisonAssigned ?? 0})
                      </span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenAttackCampaign(selectedKingdomObj.id)}
                        className="ctl command-btn-crimson"
                      >
                        <Swords className="w-4 h-4" />
                        <span>مهاجمة القلعة بالجيش</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiplomacyKingdomId(selectedKingdomObj.id)}
                        className="ctl command-btn-gold"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>مفاوضة الملك</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </main>

            {/* Tactical Side Command Drawer (Left Sidebar in RTL) */}
            <CommandDrawer
              state={state}
              activeTab={drawerTab}
              onChangeTab={setDrawerTab}
              collapsed={drawerCollapsed}
              onToggleCollapsed={() => setDrawerCollapsed((c) => !c)}
              onSelectStructure={handleSelectStructure}
              onBuildOrUpgrade={handleBuildOrUpgrade}
              onDemolishStructure={handleDemolishStructure}
              onBuildHouse={handleBuildHouse}
              onRepairStructure={handleRepairStructure}
              onAdjustWorkers={handleAdjustWorkers}
              onTrainSoldier={handleTrainSoldier}
              onToggleSally={handleToggleSally}
              rallyMode={rallyMode}
              onToggleRallyMode={() => setRallyMode((m) => !m)}
              onBuildCivic={handleBuildCivic}
              onHireMercenary={handleHireMercenary}
              onBuildDefense={handleBuildDefense}
              onSetTax={handleSetTax}
              onOrderEvacuation={handleOrderEvacuation}
              onSetGateMode={handleSetGateMode}
              onSetDoctrine={handleSetDoctrine}
              onExecuteStewardAction={handleExecuteStewardAction}
              onSelectKingdom={handleSelectKingdom}
              onOpenDiplomacy={(kid) => setDiplomacyKingdomId(kid)}
              onOpenAttackCampaign={handleOpenAttackCampaign}
              onLaunchCaravan={handleLaunchCaravan}
            />

            {/* Saladin-style bottom dock: build menu and command panel */}
            {state.activeView !== 'WORLD_MAP' && (
              <div className="ctl-dock pointer-events-auto absolute bottom-3 left-3 md:left-1/2 md:-translate-x-1/2 z-20 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !buildMenuOpen;
                    // Opening the build menu closes the building window
                    if (next) {
                      stateRef.current.selectedStructureId = null;
                      forceSyncUI();
                    }
                    setBuildMenuOpen(next);
                  }}
                  aria-pressed={buildMenuOpen}
                  className={`ctl ${buildMenuOpen ? 'command-btn-gold' : 'command-btn-dark'}`}
                >
                  <Hammer className="w-4 h-4" />
                  <span>البناء</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBuildMenuOpen(false);
                    setDrawerCollapsed((c) => !c);
                  }}
                  aria-pressed={!drawerCollapsed}
                  className={`ctl ${!drawerCollapsed ? 'command-btn-gold' : 'command-btn-dark'}`}
                >
                  <Crown className="w-4 h-4" />
                  <span>القيادة</span>
                </button>
              </div>
            )}

            {buildMenuOpen && state.activeView !== 'WORLD_MAP' && (
              <BuildMenu
                state={state}
                onClose={() => setBuildMenuOpen(false)}
                onBuildStructure={handleBuildOrUpgrade}
                onBuildHouse={handleBuildHouse}
                onBuildCivic={handleBuildCivic}
                onBuildDefense={handleBuildDefense}
              />
            )}
          </div>

          {/* Autonomous diplomacy messages */}
          <DiplomacyInbox
            events={pendingEvents(state)}
            kingdoms={state.kingdoms}
            onResolve={handleResolveDiploEvent}
            onOpenKingdom={(id) => setDiplomacyKingdomId(id)}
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

          {techModalOpen && (
            <TechTreeModal
              state={state}
              onStartResearch={handleStartResearch}
              onClose={() => setTechModalOpen(false)}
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
            onRestart={() => handleRestart()}
          />
        </>
      )}
    </div>
  );
}
