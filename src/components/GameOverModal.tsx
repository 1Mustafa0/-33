import React from 'react';
import type { GameState } from '../types/game';

interface GameOverModalProps {
  state: GameState;
  onResume: () => void;
  onContinueEndless: () => void;
  onRestart: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  state,
  onResume,
  onContinueEndless,
  onRestart,
}) => {
  if (state.phase === 'PLAYING' || state.phase === 'TITLE') return null;

  const isVictory = state.phase === 'VICTORY';
  const isDefeat = state.phase === 'DEFEAT';
  const isPaused = state.phase === 'PAUSED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0A09]/80 p-4">
      <div className="w-full max-w-lg rounded-xl bg-[#1A1613] border border-[#D4A359]/30 p-7 shadow-2xl flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-[#D4A359] font-medium">
            {isVictory ? 'انتصار استراتيجي' : isDefeat ? 'سقوط الحصن' : 'استراحة القيادة'}
          </span>
          <h2 className="font-display text-3xl font-bold text-[#FFF8EB]">
            {isVictory
              ? 'ترسّخت سيادة قلعة الصمود'
              : isDefeat
              ? 'انهارت دفاعات القلعة'
              : 'الحملة متوقفة مؤقتاً'}
          </h2>
          <p className="text-sm text-[#C8BCA8] leading-relaxed">
            {isVictory
              ? state.victoryReason
              : isDefeat
              ? state.defeatReason
              : 'يمكنك استئناف إدارة الحصن والمفاوضات أو بدء حملة جديدة.'}
          </p>
          {state.worldSummary && (
            <div className="text-xs font-num text-[#D4A359]">
              عالم #{state.seed} · {state.worldSummary.luckGrade} (ثروة {state.worldSummary.wealthScore})
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-[#D4A359]/15">
          <div>
            <div className="text-xs text-[#9D907B]">الأيام</div>
            <div className="text-xl font-bold font-num text-[#FFF8EB]">{state.day}</div>
          </div>
          <div>
            <div className="text-xs text-[#9D907B]">الموجات المصدودة</div>
            <div className="text-xl font-bold font-num text-[#FFF8EB]">{state.wavesRepelled}</div>
          </div>
          <div>
            <div className="text-xs text-[#9D907B]">المعاهدات</div>
            <div className="text-xl font-bold font-num text-[#FFF8EB]">{state.treatiesSigned}</div>
          </div>
          <div>
            <div className="text-xs text-[#9D907B]">القوافل</div>
            <div className="text-xl font-bold font-num text-[#FFF8EB]">{state.caravansCompleted}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {isPaused && (
            <button
              type="button"
              onClick={onResume}
              className="px-5 py-2.5 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] font-semibold text-sm cursor-pointer whitespace-nowrap"
            >
              متابعة اللعب
            </button>
          )}
          {isVictory && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="px-5 py-2.5 rounded-lg bg-[#2D6A4F] hover:bg-[#388161] text-[#FFF8EB] font-semibold text-sm cursor-pointer whitespace-nowrap"
            >
              مواصلة الحكم الحر
            </button>
          )}
          <button
            type="button"
            onClick={onRestart}
            className="px-5 py-2.5 rounded-lg border border-[#D4A359]/35 hover:bg-[#D4A359]/10 text-[#EDE6D8] font-medium text-sm cursor-pointer whitespace-nowrap"
          >
            بدء حملة جديدة
          </button>
        </div>
      </div>
    </div>
  );
};
