import React, { useState, useRef, useEffect } from 'react';
import { Send, X, Shield, Handshake, ArrowLeftRight, Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import { RULER_PORTRAITS } from '../assets/portraits';
import type { DiplomacyMessage, GameState, Kingdom } from '../types/game';
import { TRAIT_INFO, buildOfflineResult, ensureDiplo, evaluateProposal, type TreatyKind } from '../engine/diplomacy';
import { computeSoldierCounts, computeWallIntegrityPct, computeDefenseRating } from '../engine/simulation';

interface DiplomacyModalProps {
  kingdom: Kingdom;
  gameState: GameState;
  onClose: () => void;
  onSendEnvoyGift: (kingdomId: string, gold: number, food: number) => void;
  onApplyDiplomacyResult: (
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
  ) => void;
  onAcceptCounterOffer: (
    kingdomId: string,
    messageId: string,
    treatyType: 'peace' | 'trade' | 'alliance' | 'military_exchange',
    gold: number,
    food: number
  ) => void;
}

export const DiplomacyModal: React.FC<DiplomacyModalProps> = ({
  kingdom,
  gameState,
  onClose,
  onSendEnvoyGift,
  onApplyDiplomacyResult,
  onAcceptCounterOffer,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<{
    messageText: string;
    proposedAction: 'none' | 'peace' | 'trade' | 'alliance' | 'military_exchange' | 'gift';
    giftOffer?: { gold?: number; food?: number };
  } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const diplo = ensureDiplo(kingdom);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [kingdom.chatHistory.length]);

  const sendToKing = async (
    messageText: string,
    proposedAction: 'none' | 'peace' | 'trade' | 'alliance' | 'military_exchange' | 'gift' = 'none',
    giftOffer?: { gold?: number; food?: number }
  ) => {
    const trimmed = messageText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setErrorMsg(null);
    setLastAttempt({ messageText: trimmed, proposedAction, giftOffer });
    if (proposedAction === 'none') {
      setInput('');
    }

    try {
      const soldiers = computeSoldierCounts(gameState.units);
      const wallIntegrityPct = computeWallIntegrityPct(gameState.structures);
      const defenseRating = computeDefenseRating(gameState);

      const res = await fetch('/api/diplomacy/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kingdom: {
            id: kingdom.id,
            name: kingdom.name,
            rulerName: kingdom.rulerName,
            rulerTitle: kingdom.rulerTitle,
            personality: kingdom.personality,
            specialty: kingdom.specialty,
            scarcity: kingdom.scarcity,
            militaryPower: kingdom.militaryPower,
            relation: kingdom.relation,
            stance: kingdom.stance,
            treaties: kingdom.treaties,
            techBonusName: kingdom.techBonusName,
            trait: TRAIT_INFO[diplo.trait].name + ' — ' + TRAIT_INFO[diplo.trait].desc,
            trust: Math.round(diplo.trust),
            memory: diplo.memory.slice(0, 5).map((m) => `يوم ${m.day}: ${m.text}`),
          },
          player: {
            citadelName: 'قلعة الصمود',
            day: gameState.day,
            resources: gameState.resources,
            wallIntegrityPct,
            defenseRating,
            soldiers,
            morale: Math.round(gameState.morale),
            activeWars: gameState.kingdoms.filter((k) => k.stance === 'war' || k.stance === 'hostile').length,
            activeAlliances: gameState.kingdoms.filter((k) => k.treaties.alliance).length,
          },
          history: kingdom.chatHistory.map((m) => ({
            sender: m.sender,
            text: m.text,
          })),
          userMessage: trimmed,
          proposedAction,
          giftOffer,
        }),
      });

      const rawBody = await res.text();
      let data: { error?: string } & Record<string, unknown> = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        if (res.status === 504) {
          throw new Error(
            data.error ||
              'تأخر رد البلاط الملكي بسبب ضغط مؤقت على الخادم (504). يرجى المحاولة مرة أخرى.'
          );
        }
        throw new Error(data.error || 'تعذر وصول الرسالة إلى البلاط الملكي.');
      }

      onApplyDiplomacyResult(kingdom.id, trimmed, data as Parameters<typeof onApplyDiplomacyResult>[2]);
      setLastAttempt(null);
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const lower = raw.toLowerCase();
      if (
        raw.includes('504') ||
        lower.includes('deadline_exceeded') ||
        lower.includes('deadline expired') ||
        lower.includes('timeout')
      ) {
        setErrorMsg('تأخر رد البلاط الملكي بسبب ضغط مؤقت على الخادم. اضغط إعادة المحاولة.');
      } else if (
        raw.includes('503') ||
        lower.includes('unavailable') ||
        lower.includes('high demand')
      ) {
        setErrorMsg('يشهد البلاط الملكي ضغطاً مؤقتاً الآن. اضغط إعادة المحاولة بعد لحظة.');
      } else {
        setErrorMsg(raw || 'حدث خطأ أثناء الاتصال بالدبلوماسي.');
      }
    } finally {
      setLoading(false);
    }
  };

  const DEALS: Array<{ type: TreatyKind; label: string; text: string; icon: React.ReactNode; done: boolean }> = [
    { type: 'peace', label: 'معاهدة سلام', icon: <Handshake className="w-4 h-4 text-[#D4A359]" />, done: kingdom.treaties.peace,
      text: 'نقترح عليكم توقيع معاهدة سلام دائمة تحقن الدماء وتؤمن حدود مملكتينا.' },
    { type: 'trade', label: 'اتفاقية تجارة', icon: <ArrowLeftRight className="w-4 h-4 text-[#D4A359]" />, done: kingdom.treaties.trade,
      text: 'نعرض عليكم فتح طرق القوافل التجارية لتبادل الفائض والموارد بين حصوننا.' },
    { type: 'alliance', label: 'تحالف عسكري', icon: <Shield className="w-4 h-4 text-[#D4A359]" />, done: kingdom.treaties.alliance,
      text: 'ندعوكم لتحالف عسكري استراتيجي يجمع رايتنا في وجه الغزاة ويحفظ أمن الإقليم.' },
    { type: 'military_exchange', label: `تبادل خبرات (${kingdom.techBonusName})`, icon: <Sparkles className="w-4 h-4 text-[#D4A359]" />, done: kingdom.treaties.techShared,
      text: `نرغب في تبادل الخبرات العسكرية معكم لاكتساب (${kingdom.techBonusName}) مقابل مشاركة تكتيكات مهندسينا.` },
  ];
  const signDeal = (type: TreatyKind, text: string) => {
    if (loading) return;
    onApplyDiplomacyResult(kingdom.id, text, buildOfflineResult(gameState, kingdom, type));
  };
  const chanceColor = (l: string) =>
    l === 'مرجّح' ? 'text-emerald-300' : l === 'ممكن' ? 'text-lime-300' : l === 'بمقابل' ? 'text-amber-300' : 'text-red-300';

  const stanceLabel = kingdom.treaties.alliance
    ? 'حليف استراتيجي'
    : kingdom.treaties.peace
    ? 'معاهدة سلام سارية'
    : kingdom.stance === 'hostile' || kingdom.stance === 'war'
    ? 'حالة عداء وتأهب'
    : 'علاقات محايدة';

  const activeTreatiesText = [
    kingdom.treaties.peace ? 'السلام' : null,
    kingdom.treaties.trade ? 'التجارة' : null,
    kingdom.treaties.alliance ? 'التحالف العسكري' : null,
    kingdom.treaties.techShared ? `تبادل (${kingdom.techBonusName})` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C0A09]/80 p-4">
      <div className="w-full max-w-4xl h-[min(86vh,720px)] rounded-xl bg-[#1A1613] border border-[#D4A359]/30 shadow-2xl flex flex-col md:flex-row overflow-hidden">
        {/* Right/Side Ruler Profile Panel */}
        <div className={`w-full md:w-80 shrink-0 bg-[#14110E] border-b md:border-b-0 md:border-l border-[#D4A359]/20 p-4 md:p-5 flex flex-col gap-3 md:gap-4 overflow-y-auto ${showInfo ? 'max-h-[60%]' : 'max-h-none'} md:max-h-none`}>
          <div className="flex items-start justify-between gap-2 md:hidden">
            <h2 className="font-display text-xl font-bold text-[#FFF8EB]">{kingdom.name}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 text-[#C8BCA8] hover:text-[#FFF8EB]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex md:flex-col items-center md:items-stretch gap-4">
            <div className="w-14 h-14 md:w-full md:aspect-square rounded-lg overflow-hidden border border-[#D4A359]/25 bg-[#231D18] shrink-0">
              {!imgFailed ? (
                <img
                  src={RULER_PORTRAITS[kingdom.id] ?? kingdom.portraitUrl}
                  alt={kingdom.rulerName}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#D4A359]">
                  <Shield className="w-10 h-10" />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="font-display text-xl font-bold text-[#FFF8EB]">{kingdom.rulerName}</h3>
              <p className="text-xs text-[#D4A359]">{kingdom.rulerTitle} · {kingdom.name}</p>
              <p className="text-xs text-[#B6A993] leading-relaxed mt-1 hidden md:block">
                {kingdom.personality}
              </p>
              <button
                type="button"
                onClick={() => setShowInfo((v) => !v)}
                className="md:hidden self-start flex items-center gap-1 text-[11px] text-[#D4A359]"
              >
                {showInfo ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                {showInfo ? 'إخفاء التفاصيل' : 'تفاصيل وذاكرة الملك'}
              </button>
            </div>
          </div>

          {/* Relationship Meter */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-[#D4A359]/15">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#B6A993]">العلاقات الدبلوماسية</span>
              <span dir="ltr" className="font-num font-semibold text-[#FFF8EB]">
                {kingdom.relation > 0 ? `+${kingdom.relation}` : kingdom.relation} / 100
              </span>
            </div>
            <div className="w-full h-2 rounded bg-[#27221D] overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  kingdom.relation >= 40
                    ? 'bg-[#2D9D6A]'
                    : kingdom.relation >= 0
                    ? 'bg-[#D4A359]'
                    : 'bg-[#C23B3B]'
                }`}
                style={{ width: `${Math.max(4, ((kingdom.relation + 100) / 200) * 100)}%` }}
              />
            </div>
            <div className="text-xs text-[#D8CEBE]">{stanceLabel}</div>
          </div>

          {/* Character & memory */}
          <div className={`${showInfo ? 'flex' : 'hidden'} md:flex flex-col gap-1.5 text-xs pt-2 border-t border-[#D4A359]/15`}>
            <div className="flex items-center justify-between">
              <span className="text-[#B6A993]">طباع الملك</span>
              <span className="text-[#F3D28C] font-semibold">{TRAIT_INFO[diplo.trait].name}</span>
            </div>
            <div className="text-[11px] text-[#9A8F7C]">{TRAIT_INFO[diplo.trait].desc}</div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[#B6A993]">ثقته بك</span>
              <span className="font-num text-[#EDE6D8]">{Math.round(diplo.trust)}/100</span>
            </div>
            <div className="w-full h-1.5 rounded bg-[#27221D] overflow-hidden">
              <div className="h-full bg-[#60A5FA]" style={{ width: `${diplo.trust}%` }} />
            </div>
            {diplo.memory.length > 0 && (
              <div className="mt-1 flex flex-col gap-0.5">
                <span className="text-[#B6A993]">ما يتذكره عنك</span>
                {diplo.memory.slice(0, 4).map((m, i) => (
                  <div key={i} className="flex justify-between gap-2 text-[11px]">
                    <span className="text-[#D8CEBE]">{m.text}</span>
                    <span className={m.trust >= 0 ? 'text-emerald-300 font-num' : 'text-red-300 font-num'}>
                      {m.trust >= 0 ? '+' : ''}{m.trust}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kingdom Economy & Tech Info (Clean Unboxed Metadata) */}
          <div className={`${showInfo ? 'flex' : 'hidden'} md:flex flex-col gap-1.5 text-xs text-[#B6A993] pt-2 border-t border-[#D4A359]/15`}>
            <div>الوفرة: <span className="text-[#EDE6D8]">{kingdom.specialty}</span></div>
            <div>الاحتياج: <span className="text-[#EDE6D8]">{kingdom.scarcity}</span></div>
            <div>القوة العسكرية: <span className="font-num text-[#EDE6D8]">{kingdom.militaryPower}</span></div>
            <div>
              المعاهدات: <span className="text-[#D4A359]">{activeTreatiesText || 'لا توجد معاهدات'}</span>
            </div>
          </div>

          {/* Diplomatic Envoys & Gifts */}
          <div className={`${showInfo ? 'flex' : 'hidden'} md:flex flex-col gap-2 pt-2 border-t border-[#D4A359]/15 mt-auto`}>
            <button
              type="button"
              onClick={() => onSendEnvoyGift(kingdom.id, 60, 40)}
              disabled={gameState.resources.gold < 60 || gameState.resources.food < 40}
              className="w-full py-2 px-3 rounded-lg bg-[#27221D] hover:bg-[#332B24] disabled:opacity-45 border border-[#D4A359]/25 text-xs font-medium text-[#EDE6D8] transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              إرسال مبعوث بهدية (60 ذهب · 40 مؤن)
            </button>
          </div>
        </div>

        {/* Left/Main Royal Audience Chat & Formal Proposals */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#1A1613]">
          <div className="hidden md:flex items-center justify-between px-6 py-4 border-b border-[#D4A359]/20">
            <div>
              <h2 className="font-display text-xl font-bold text-[#FFF8EB]">
                قاعة العرش والمفاوضات — {kingdom.name}
              </h2>
              <p className="text-xs text-[#A89B86]">
                تواصل مباشرة مع الملك بالذكاء الاصطناعي واقترح اتفاقيات السلام والتجارة والتحالف
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق قاعة العرش"
              className="p-2 rounded-lg text-[#C8BCA8] hover:text-[#FFF8EB] hover:bg-[#2A231E] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Chat Thread */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3.5">
            {kingdom.chatHistory.map((msg: DiplomacyMessage) => {
              const isPlayer = msg.sender === 'player';
              const isSystem = msg.sender === 'system';
              if (isSystem) {
                return (
                  <div
                    key={msg.id}
                    className="self-center text-xs text-[#D4A359] py-1 px-3 border-y border-[#D4A359]/20 text-center"
                  >
                    اليوم {msg.timestampDay} · {msg.text}
                  </div>
                );
              }
              return (
                <div
                  key={msg.id}
                  className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed ${
                    isPlayer
                      ? 'self-start bg-[#2B241E] border border-[#D4A359]/25 text-[#FFF8EB]'
                      : 'self-end bg-[#14110E] border border-[#EDE6D8]/12 text-[#E8DFD1]'
                  }`}
                >
                  <div className="text-[11px] text-[#A89B86] mb-1">
                    {isPlayer ? 'أنت (حاكم قلعة الصمود)' : kingdom.rulerName} · اليوم {msg.timestampDay}
                  </div>
                  <p>{msg.text}</p>
                  {msg.stewardNote && (
                    <div className="mt-2 pt-2 border-t border-[#D4A359]/15 text-xs text-[#D4A359]">
                      تقدير المبعوث: {msg.stewardNote}
                    </div>
                  )}
                  {msg.counterOffer && !msg.counterOffer.resolved && (
                    <div className="mt-3 p-3 rounded bg-[#1E1915] border border-[#D4A359]/35 flex flex-col gap-2">
                      <div className="text-xs font-semibold text-[#F3D28C]">
                        عرض ملكي مشروط مقابل الاتفاقية:
                        {msg.counterOffer.gold > 0 ? ` ${msg.counterOffer.gold} ذهب` : ''}
                        {msg.counterOffer.food > 0 ? ` · ${msg.counterOffer.food} مؤن` : ''}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAcceptCounterOffer(
                            kingdom.id,
                            msg.id,
                            msg.counterOffer!.treatyType,
                            msg.counterOffer!.gold,
                            msg.counterOffer!.food
                          )
                        }
                        disabled={
                          gameState.resources.gold < msg.counterOffer.gold ||
                          gameState.resources.food < msg.counterOffer.food
                        }
                        className="self-start px-3.5 py-1.5 rounded bg-[#D4A359] hover:bg-[#E2B46C] disabled:opacity-45 text-[#12100E] text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                      >
                        قبول الشرط وتوقيع المعاهدة
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="self-end text-xs text-[#D4A359] px-4 py-2">
                يتشاور {kingdom.rulerName} مع مجلسه الملكي...
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="mx-5 mb-2 px-3.5 py-2.5 rounded-lg bg-[#9E2A2B]/25 border border-[#EF4444]/40 text-xs text-[#FCA5A5] flex items-center justify-between gap-3">
              <span className="leading-relaxed">{errorMsg}</span>
              {lastAttempt && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    sendToKing(
                      lastAttempt.messageText,
                      lastAttempt.proposedAction,
                      lastAttempt.giftOffer
                    )
                  }
                  className="px-3 py-1 rounded bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  إعادة المحاولة
                </button>
              )}
            </div>
          )}

          {/* Instant treaty deals (work offline, decided by relation, trust and strength) */}
          <div className="px-3 md:px-5 py-2.5 border-t border-[#D4A359]/15 bg-[#161310]">
            <div className="text-[10px] text-[#9A8F7C] mb-1.5">صفقات رسمية فورية — القرار يعتمد على العلاقة والثقة وقوتك</div>
            <div className="grid grid-cols-2 gap-1.5">
              {DEALS.map((deal) => {
                const ev = evaluateProposal(gameState, kingdom, deal.type);
                return (
                  <button
                    key={deal.type}
                    type="button"
                    disabled={loading || deal.done}
                    onClick={() => signDeal(deal.type, deal.text)}
                    title={ev.reasons.join(' · ')}
                    className="flex flex-col items-start gap-0.5 px-2.5 py-1.5 rounded-md bg-[#27221D] hover:bg-[#342C25] border border-[#D4A359]/25 text-right cursor-pointer disabled:opacity-45 disabled:cursor-default"
                  >
                    <span className="flex items-center gap-1.5 text-xs text-[#EDE6D8]">{deal.icon}{deal.label}</span>
                    {!deal.done && ev.reasons.length > 0 && (
                      <span className="text-[10px] text-[#9A8F7C] leading-snug">{ev.reasons[0]}</span>
                    )}
                    <span className="text-[10px]">
                      {deal.done ? <span className="text-emerald-300">سارية ✓</span> : (
                        <span className={chanceColor(ev.label)}>
                          فرصة القبول: {ev.label}
                          {ev.label === 'بمقابل' ? ` (~${Math.max(ev.demandGold, ev.demandFood)} ${ev.demandFood > ev.demandGold ? 'مؤن' : 'ذهب'})` : ''}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chat Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendToKing(input, 'none');
            }}
            className="p-3 md:p-4 border-t border-[#D4A359]/20 flex items-center gap-2 md:gap-2.5 bg-[#14110E] w-full min-w-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`اكتب رسالتك الدبلوماسية إلى ${kingdom.rulerName}...`}
              disabled={loading}
              className="flex-1 min-w-0 w-full bg-[#1E1915] border border-[#D4A359]/25 focus:border-[#D4A359] rounded-lg px-4 py-2.5 text-sm text-[#FFF8EB] placeholder:text-[#847764] outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-4 py-2.5 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] disabled:opacity-45 text-[#12100E] font-semibold text-sm flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>إرسال</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
