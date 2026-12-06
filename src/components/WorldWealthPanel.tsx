import React from 'react';
import { ChevronRight, Compass, Sparkles } from 'lucide-react';
import {
  WORLD_RESOURCES,
  WORLD_RESOURCE_BY_ID,
  type WorldResourceSpec,
} from '../engine/worldGen';
import type { GameState, WorldResourceId } from '../types/game';
import type { WorldMapViewMode } from './WorldMapCanvas';

interface WorldWealthPanelProps {
  state: GameState;
  mapViewMode: WorldMapViewMode;
  onChangeMapViewMode: (mode: WorldMapViewMode) => void;
  selectedResourceFilter: WorldResourceId | null;
  onSelectResourceFilter: (resId: WorldResourceId | null) => void;
  hoveredTileInfo: {
    col: number;
    row: number;
    biomeName: string;
    resSpec?: WorldResourceSpec;
  } | null;
  open: boolean;
  onToggleOpen: () => void;
}

export const WorldWealthPanel: React.FC<WorldWealthPanelProps> = ({
  state,
  mapViewMode,
  onChangeMapViewMode,
  selectedResourceFilter,
  onSelectResourceFilter,
  hoveredTileInfo,
  open,
  onToggleOpen,
}) => {

  const summary = state.worldSummary;
  if (!summary) return null;

  const nearbyText =
    WORLD_RESOURCES.filter((r) => (summary.nearbyCounts[r.id] ?? 0) > 0)
      .map((r) => `${r.name} ${summary.nearbyCounts[r.id]}`)
      .join('، ') || 'لا يوجد';

  const missingText =
    summary.missingKeys
      .map((id) => WORLD_RESOURCE_BY_ID[id]?.name ?? id)
      .join('، ') || 'لا ينقصك شيء';

  if (!open) {
    return (
      <div className="pointer-events-auto absolute top-3 right-3 z-20">
        <button
          type="button"
          onClick={onToggleOpen}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A1613]/95 border border-[#D4A359]/35 text-xs font-semibold text-[#FFF8EB] hover:border-[#D4A359] shadow-lg cursor-pointer whitespace-nowrap"
        >
          <Compass className="w-4 h-4 text-[#D4A359]" />
          <span>ثروات العالم #{summary.seed}</span>
        </button>
      </div>
    );
  }

  return (
    <aside className="pointer-events-auto absolute top-2 bottom-2 right-2 w-[min(290px,calc(100%-16px))] z-30 rounded-xl border border-[#D4A359]/30 bg-[#181411] shadow-2xl lg:static lg:top-auto lg:bottom-auto lg:right-auto lg:w-[288px] xl:w-[306px] lg:shrink-0 lg:h-full lg:z-10 lg:rounded-none lg:border-0 lg:border-l lg:border-[#D4A359]/20 lg:shadow-none flex flex-col overflow-hidden">
      {/* Top Toolbar: View Mode + New World */}
      <div className="p-2.5 border-b border-[#D4A359]/15 bg-[#14110E] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="grid grid-cols-2 gap-1 flex-1 bg-[#1D1916] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => onChangeMapViewMode('world')}
              className={`py-1.5 px-2 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                mapViewMode === 'world'
                  ? 'bg-[#D4A359] text-[#12100E]'
                  : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
              }`}
            >
              خريطة العالم
            </button>
            <button
              type="button"
              onClick={() => onChangeMapViewMode('local')}
              className={`py-1.5 px-2 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                mapViewMode === 'local'
                  ? 'bg-[#D4A359] text-[#12100E]'
                  : 'text-[#C8BCA8] hover:text-[#FFF8EB]'
              }`}
            >
              أرض قلعتك
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleOpen}
            aria-label="طي لوحة ثروات العالم"
            className="p-1.5 rounded-lg text-[#B6A993] hover:text-[#FFF8EB] hover:bg-[#26201B] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {/* Castle Luck & Wealth Summary Card */}
        <div className="p-2.5 rounded-lg bg-[#14110E] border border-[#D4A359]/25 flex flex-col gap-1.5 text-right">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#F3D28C]">
              <Sparkles className="w-3.5 h-3.5 text-[#D4A359] shrink-0" />
              <span>
                {summary.luckGrade} (أفضل من {summary.betterPct}%)
              </span>
            </div>
            <span className="font-num text-[11px] text-[#9D907B]">
              ثروة {summary.wealthScore}
            </span>
          </div>

          <div className="text-[11px] text-[#D8CEBE] leading-relaxed">
            <span className="text-[#6EE7B7] font-semibold">قريب منك: </span>
            {nearbyText}
          </div>

          <div className="text-[11px] text-[#D8CEBE] leading-relaxed">
            <span className="text-[#FCA5A5] font-semibold">ناقصك (تجارة أو غزو): </span>
            {missingText}
          </div>

          <div className="pt-1 border-t border-[#D4A359]/15 flex items-center justify-between text-[10px] text-[#9D907B] font-num">
            <span>رقم العالم: {summary.seed}</span>
            <span>
              موقع القلعة: ({summary.homeCol}, {summary.homeRow})
            </span>
          </div>
          <div className="text-[10px] text-[#8E816D]">
            يتجدد العالم فقط عند بدء اللعبة من البداية.
          </div>
        </div>

        {/* Live Hovered Tile Inspection */}
        <div className="px-2.5 py-1.5 rounded-lg bg-[#1D1916] border border-[#D4A359]/15 text-[11px] text-[#EDE6D8] min-h-[30px] flex items-center justify-between">
          {hoveredTileInfo ? (
            <>
              <span className="truncate">
                <strong className="text-[#F3D28C]">{hoveredTileInfo.biomeName}</strong>
                {hoveredTileInfo.resSpec
                  ? ` · ثروة ${hoveredTileInfo.resSpec.name} (${hoveredTileInfo.resSpec.bonusDesc})`
                  : ''}
              </span>
              <span className="font-num text-[10px] text-[#9D907B] shrink-0 mr-1.5">
                {hoveredTileInfo.col},{hoveredTileInfo.row}
              </span>
            </>
          ) : (
            <span className="text-[#8E816D]">حرّك المؤشر على الخريطة لمعاينة البيئة والثروة</span>
          )}
        </div>

        {/* Interactive 9-Resource Legend (Click to highlight on Map) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#FFF8EB]">
              مرجع الثروات (اضغط للتمييز)
            </span>
            {selectedResourceFilter && (
              <button
                type="button"
                onClick={() => onSelectResourceFilter(null)}
                className="text-[10px] text-[#F3D28C] hover:text-[#FFF8EB] underline underline-offset-2 cursor-pointer"
              >
                إظهار الكل
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1">
            {WORLD_RESOURCES.map((spec) => {
              const active = selectedResourceFilter === spec.id;
              const nearbyCount = summary.nearbyCounts[spec.id] ?? 0;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => onSelectResourceFilter(active ? null : spec.id)}
                  className={`w-full text-right p-2 rounded-lg border transition-colors flex items-start gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#2B241E] border-[#FBBF24]/70'
                      : 'bg-[#1D1916]/85 border-[#D4A359]/15 hover:border-[#D4A359]/40'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-bold text-[#12100E] mt-0.5"
                    style={{ backgroundColor: spec.color }}
                  >
                    {spec.letter}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="font-bold text-[#FFF8EB]">
                        {spec.name}{' '}
                        <span className="font-normal text-[10px] text-[#B6A993]">
                          · قيمة {spec.value}
                        </span>
                      </span>
                      <span
                        className={`font-num text-[10px] shrink-0 ${
                          nearbyCount > 0 ? 'text-[#6EE7B7] font-bold' : 'text-[#8E816D]'
                        }`}
                      >
                        {nearbyCount > 0 ? `حولك ${nearbyCount}` : 'غائب'}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#D4A359] mt-0.5">
                      {spec.bonusDesc}
                    </div>
                    <div className="text-[10px] text-[#9D907B] leading-snug mt-0.5">
                      {spec.why}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
