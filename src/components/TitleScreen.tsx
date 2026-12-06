import React, { useState } from 'react';
import titleBackdrop from '../assets/images/title_citadel_backdrop_1796029831028.jpg';
import type { DifficultyLevel } from '../types/game';

interface TitleScreenProps {
  onStart: (difficulty: DifficultyLevel, customSeed?: number) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onStart }) => {
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('normal');
  const [seedInput, setSeedInput] = useState<string>('');
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#12100E] flex items-center">
      {/* Illustrated Key-Art Backdrop */}
      {!imgFailed ? (
        <img
          src={titleBackdrop}
          alt="قلعة الصمود على مشارف الوادي عند الغسق"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#2B2118] via-[#1A1511] to-[#0E0C0A]" />
      )}

      {/* Measured contrast scrim keeping right-side citadel visible and left-side calm negative space readable */}
      <div className="absolute inset-0 bg-gradient-to-l from-[#12100E]/92 via-[#12100E]/68 to-[#12100E]/20" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#12100E] via-transparent to-[#12100E]/45" />

      {/* Title Lockup & Controls */}
      <div className="relative z-10 w-full max-w-2xl px-8 md:px-16 py-12 flex flex-col gap-6">
        {/* Bespoke Inline SVG Citadel Crest + Arabic Title Lockup */}
        <div className="flex items-center gap-4">
          <svg
            width="54"
            height="54"
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M12 52V24H18V16H24V24H29V12H35V24H40V16H46V24H52V52H12Z"
              stroke="#D4A359"
              strokeWidth="2.4"
              fill="rgba(212,163,89,0.12)"
            />
            <path
              d="M27 52V38C27 35.2386 29.2386 33 32 33C34.7614 33 37 35.2386 37 38V52"
              stroke="#EDE6D8"
              strokeWidth="2.2"
            />
            <path d="M8 52H56" stroke="#D4A359" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <p className="text-sm text-[#D4A359] font-medium">
              استراتيجية التحصين والسيادة الإقليمية
            </p>
            <h1 className="font-display text-4xl md:text-6xl font-bold text-[#FFF8EB] leading-tight">
              حصن الممالك
            </h1>
          </div>
        </div>

        <p className="text-base md:text-lg text-[#D8CEBE] leading-relaxed max-w-xl">
          شيّد أسوار قلعتك وطوّر أبراج الرماية والمنجنيق والزيت المغلي، وقُد جيشاً واقعياً
          بمعاونة مستشار ذكاء اصطناعي، وتفاوض مباشرة عبر محادثات حية مع ملوك المدن المجاورة
          لعقد السلام والتحالفات وتسيير قوافل التجارة.
        </p>

        {/* Difficulty Selector */}
        <div className="flex flex-col gap-2 max-w-md">
          <span className="text-xs text-[#B6A993]">مستوى التحدي</span>
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#1D1916]/90 border border-[#D4A359]/20 rounded-lg">
            <button
              type="button"
              onClick={() => setDifficulty('normal')}
              className={`py-2 px-4 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                difficulty === 'normal'
                  ? 'bg-[#D4A359] text-[#12100E] font-semibold'
                  : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
              }`}
            >
              حملة متوازنة
            </button>
            <button
              type="button"
              onClick={() => setDifficulty('hard')}
              className={`py-2 px-4 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                difficulty === 'hard'
                  ? 'bg-[#9E2A2B] text-[#FFF8EB] font-semibold'
                  : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
              }`}
            >
              حصار قاسٍ
            </button>
          </div>
        </div>

        {/* Optional World Seed */}
        <div className="flex flex-col gap-1.5 max-w-md">
          <label htmlFor="world-seed-input" className="text-xs text-[#B6A993]">
            رقم العالم / البذرة (اختياري — اتركه فارغاً لعالم عشوائي جديد)
          </label>
          <input
            id="world-seed-input"
            type="number"
            inputMode="numeric"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="مثال: 12345 (تلقائي عشوائي)"
            className="w-full py-2 px-3 rounded-lg bg-[#1D1916]/90 border border-[#D4A359]/25 text-sm font-num text-[#FFF8EB] placeholder:text-[#847764] focus:outline-none focus:border-[#D4A359]"
          />
        </div>

        {/* Primary Start CTA */}
        <div className="flex items-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => {
              const parsed = Number(seedInput.trim());
              const customSeed =
                seedInput.trim() && Number.isFinite(parsed) && parsed > 0
                  ? Math.floor(parsed)
                  : undefined;
              onStart(difficulty, customSeed);
            }}
            className="px-8 py-3.5 rounded-lg bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] font-bold text-base transition-transform active:scale-[0.98] shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            ابدأ الحملة
          </button>
        </div>

        {/* Single flat control-hint line */}
        <p className="text-xs text-[#A89B86] pt-2">
          انقر على المنشآت للبناء والترقية · 1 القلعة · 2 الخريطة الإقليمية · مسافة إيقاف مؤقت · Esc القائمة
        </p>
      </div>
    </div>
  );
};
