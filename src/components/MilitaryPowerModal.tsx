import React, { useState } from 'react';
import { Shield, Swords, Users, Wrench, AlertTriangle, X, CheckCircle2 } from 'lucide-react';
import { RESOURCE_LABELS } from '../data/gameData';
import { computeMilitaryPowerReport } from '../engine/military';
import type { GameState, ResourceKey, SoldierType } from '../types/game';

interface MilitaryPowerModalProps {
  state: GameState;
  onClose: () => void;
}

function formatCost(cost: Partial<Record<ResourceKey, number>>): string {
  return (Object.keys(cost) as ResourceKey[])
    .filter((k) => (cost[k] ?? 0) > 0)
    .map((k) => `${cost[k]} ${RESOURCE_LABELS[k]}`)
    .join(' · ');
}

export const MilitaryPowerModal: React.FC<MilitaryPowerModalProps> = ({
  state,
  onClose,
}) => {
  const report = computeMilitaryPowerReport(state);
  const [selectedUnit, setSelectedUnit] = useState<SoldierType>('spearman');

  const activeUnit =
    report.soldierDetails.find((u) => u.type === selectedUnit) ??
    report.soldierDetails[0];

  const threatBadgeClass =
    report.threat.threatLevel === 'low'
      ? 'bg-[#14532D]/60 border-[#22C55E]/50 text-[#86EFAC]'
      : report.threat.threatLevel === 'medium'
      ? 'bg-[#78350F]/60 border-[#F59E0B]/50 text-[#FDE68A]'
      : 'bg-[#7F1D1D]/70 border-[#EF4444]/60 text-[#FCA5A5]';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[96vw] sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#181411] border border-[#D4A359]/35 shadow-2xl text-[#EDE6D8]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 bg-[#14110E] border-b border-[#D4A359]/20">
          <div className="flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-[#D4A359] shrink-0" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#FFF8EB]">
                القوة العسكرية والجاهزية
              </h2>
              <p className="text-[11px] text-[#A89B86]">
                أرقام حيّة مرتبطة مباشرة بحامية القلعة واقتصادها الحالي
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق صفحة القوة العسكرية"
            className="p-2 rounded-lg bg-[#27221D] hover:bg-[#352E27] text-[#D8CEBE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 flex flex-col gap-4 sm:gap-5">
          {/* 3 Core Questions Summary (2-column responsive grid on mobile) */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
            {/* Q1: What do I own? */}
            <div className="p-3 rounded-xl bg-[#1D1916] border border-[#D4A359]/25 flex flex-col gap-1.5">
              <div className="text-[11px] text-[#D4A359] font-semibold flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>ماذا أملك؟ (مؤشر الجيش)</span>
              </div>
              <div className="text-2xl font-num font-bold text-[#FFF8EB]">
                {report.armyIndex}
              </div>
              <div className="text-[11px] text-[#B6A993] leading-relaxed">
                نقاط القتال:{' '}
                <span className="font-num text-[#EDE6D8]">{report.rawPoints}</span> × عامل المعنويات{' '}
                <span className="font-num text-[#EDE6D8]">{report.moraleFactor.toFixed(2)}</span>
              </div>
              <div className="text-[10px] text-[#8E816D]">
                للمقارنة السريعة فقط؛ الأسوار والمهندسون يُعرضون منفصلين.
              </div>
            </div>

            {/* Q2: Can I sustain them? */}
            <div className="p-3 rounded-xl bg-[#1D1916] border border-[#D4A359]/25 flex flex-col gap-1.5">
              <div className="text-[11px] text-[#D4A359] font-semibold flex items-center gap-1.5">
                {report.upkeep.sustainable ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#6EE7B7] shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" />
                )}
                <span>هل أستطيع إعاشته؟</span>
              </div>
              <div
                className={`text-sm font-bold ${
                  report.upkeep.sustainable ? 'text-[#6EE7B7]' : 'text-[#FCD34D]'
                }`}
              >
                {report.upkeep.sustainable ? 'الإعاشة مؤمّنة' : 'ضغط على الموارد'}
              </div>
              <div className="text-[11px] text-[#C8BCA8] leading-relaxed">
                إعاشة يومية:{' '}
                <span className="font-num text-[#FFF8EB]">{report.upkeep.dailyFoodUpkeep}</span> مؤن ·{' '}
                <span className="font-num text-[#FFF8EB]">{report.upkeep.dailyGoldUpkeep}</span> ذهب
              </div>
              <div className="text-[10px] text-[#9D907B]">
                صافي اليوم:{' '}
                <span dir="ltr" className="font-num text-[#EDE6D8]">
                  {report.upkeep.netFoodPerDay >= 0 ? `+${report.upkeep.netFoodPerDay}` : report.upkeep.netFoodPerDay}
                </span>{' '}
                مؤن ·{' '}
                <span dir="ltr" className="font-num text-[#EDE6D8]">
                  {report.upkeep.netGoldPerDay >= 0 ? `+${report.upkeep.netGoldPerDay}` : report.upkeep.netGoldPerDay}
                </span>{' '}
                ذهب
              </div>
            </div>

            {/* Q3: What is the incoming danger? */}
            <div className="col-span-2 md:col-span-1 p-3 rounded-xl bg-[#1D1916] border border-[#D4A359]/25 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#D4A359] font-semibold">
                  ما الخطر القادم؟
                </span>
                <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${threatBadgeClass}`}>
                  {report.threat.threatLabel}
                </span>
              </div>
              <div className="text-xs font-semibold text-[#FFF8EB] truncate">
                {report.threat.sourceKingdomName}
              </div>
              <div className="text-[11px] text-[#C8BCA8]">
                نطاق القوة المتوقعة:{' '}
                <span dir="ltr" className="font-num font-bold text-[#FFF8EB]">
                  {report.threat.minEstimate}–{report.threat.maxEstimate}
                </span>
              </div>
              <div className="text-[10px] text-[#9D907B] flex items-center justify-between gap-2">
                <span>{report.threat.scoutNote}</span>
              </div>
            </div>
          </div>

          {/* Separate Fortifications & Engineer Repair Section */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <div className="p-3 rounded-xl bg-[#14110E] border border-[#D4A359]/20 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#D4A359] flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  <span>حالة التحصينات (منفصلة)</span>
                </span>
              </div>
              <div className="flex items-center justify-between text-xs mt-1">
                <span className="text-[#C8BCA8]">الأسوار الحجرية</span>
                <span dir="ltr" className="font-num font-bold text-[#FFF8EB]">
                  {report.fortifications.wallsPct}%
                </span>
              </div>
              <div className="text-[10px] text-[#8E816D] font-num">
                {report.fortifications.wallsHp} / {report.fortifications.wallsMaxHp} متانة
              </div>
              <div className="flex items-center justify-between text-xs mt-1">
                <span className="text-[#C8BCA8]">البوابة الرئيسية</span>
                <span dir="ltr" className="font-num font-bold text-[#FFF8EB]">
                  {report.fortifications.gatePct}%
                </span>
              </div>
              <div className="text-[10px] text-[#8E816D] font-num">
                {report.fortifications.gateHp} / {report.fortifications.gateMaxHp} متانة
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#14110E] border border-[#D4A359]/20 flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-[#D4A359] flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" />
                <span>المهندسون والترميم</span>
              </div>
              <div className="text-lg font-num font-bold text-[#FFF8EB]">
                {report.engineerCount} مهندسين
              </div>
              <div className="text-[11px] text-[#C8BCA8] leading-relaxed">
                الترميم الهادئ:{' '}
                <span className="font-num text-[#6EE7B7]">
                  +{report.engineerRepairPerSec} صحة/ث
                </span>
              </div>
              <div className="text-[11px] text-[#C8BCA8]">
                تحت القصف:{' '}
                <span className="font-num text-[#FCD34D]">
                  +{report.engineerRepairUnderFirePerSec} صحة/ث
                </span>{' '}
                (لا يدخلون في مؤشر الجيش)
              </div>
            </div>
          </div>

          {/* Troops Cards Grid (2 columns on mobile/tablet, 4 on desktop — zero horizontal tables) */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-[#D4A359] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>تفصيل القوات (اضغط على أي وحدة لعرض تفاصيلها)</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
              {report.soldierDetails.map((unit) => {
                const isSelected = unit.type === activeUnit.type;
                return (
                  <button
                    key={unit.type}
                    type="button"
                    onClick={() => setSelectedUnit(unit.type)}
                    className={`text-right p-2.5 sm:p-3 rounded-xl border transition-colors cursor-pointer flex flex-col gap-1 ${
                      isSelected
                        ? 'bg-[#2B241E] border-[#D4A359] text-[#FFF8EB]'
                        : 'bg-[#1D1916] border-[#D4A359]/20 text-[#D8CEBE] hover:border-[#D4A359]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{unit.name}</span>
                      <span className="font-num text-xs font-bold text-[#D4A359]">
                        ×{unit.count}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#A89B86]">
                      {unit.type === 'engineer' ? (
                        <span>دعم هندسي مستقل</span>
                      ) : (
                        <>
                          نقاط المؤشر:{' '}
                          <span className="font-num text-[#FFF8EB]">{unit.totalPoints}</span>
                        </>
                      )}
                    </div>
                    <div className="text-[10px] text-[#8E816D] font-num">
                      {unit.dailyFoodUpkeep} مؤن · {unit.dailyGoldUpkeep} ذهب/يوم
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Unit Detail Inspector */}
            <div className="p-3.5 rounded-xl bg-[#14110E] border border-[#D4A359]/30 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <div className="text-[10px] text-[#9D907B]">تكلفة التجنيد</div>
                <div className="font-semibold text-[#FFF8EB] mt-0.5">
                  {formatCost(activeUnit.trainCost)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#9D907B]">إعاشة الوحدة حالياً</div>
                <div className="font-num text-[#FFF8EB] mt-0.5">
                  {activeUnit.dailyFoodUpkeep} مؤن · {activeUnit.dailyGoldUpkeep} ذهب
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#9D907B]">نقطة الضعف والمواجهة</div>
                <div className="text-[#FCA5A5] text-[11px] mt-0.5">
                  {activeUnit.weaknessLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#9D907B]">مكان التمركز</div>
                <div className="text-[#6EE7B7] text-[11px] mt-0.5">
                  {activeUnit.stationLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Formula explanation footer */}
          <div className="p-2.5 rounded-lg bg-[#14110E] border border-[#D4A359]/15 text-[11px] text-[#A89B86] leading-relaxed">
            معادلة مؤشر الجيش: (حرس الرماح × 5 + رماة الأسهم × 6 + الفرسان × 15) × عامل الترقية (×1.4 لكل ترقية) × (0.5 + المعنويات ÷ 200). عند البداية: 75 + 60 + 45 = 180 عند معنويات{' '}
            <span dir="ltr" className="font-num inline-block">100%</span>.
          </div>
        </div>
      </div>
    </div>
  );
};
