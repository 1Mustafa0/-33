import React from 'react';
import { Mail, X } from 'lucide-react';
import type { DiploEvent } from '../engine/diplomacy';
import type { Kingdom } from '../types/game';

interface Props {
  events: DiploEvent[];
  kingdoms: Kingdom[];
  onResolve: (eventId: string, optionId: string) => { ok: boolean; reason?: string };
  onOpenKingdom: (kingdomId: string) => void;
}

/** How long a message stays on screen before it fades away */
const MESSAGE_SHOW_MS = 30000;

export const DiplomacyInbox: React.FC<Props> = ({ events, kingdoms, onResolve, onOpenKingdom }) => {
  const [err, setErr] = React.useState<string | null>(null);
  const [seenAt, setSeenAt] = React.useState<Record<string, number>>({});
  const [faded, setFaded] = React.useState<Record<string, true>>({});

  // Remember when each message first appeared
  React.useEffect(() => {
    const now = Date.now();
    const fresh: Record<string, number> = {};
    for (const ev of events) if (!seenAt[ev.id]) fresh[ev.id] = now;
    if (Object.keys(fresh).length > 0) setSeenAt((prev) => ({ ...prev, ...fresh }));
  }, [events, seenAt]);

  // Fade messages once their time is up; a faded message does not come back
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setFaded((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [id, t] of Object.entries(seenAt)) {
          if (!next[id] && now - t >= MESSAGE_SHOW_MS) {
            next[id] = true;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [seenAt]);

  const shown = events.filter((ev) => !faded[ev.id]).slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <div
      dir="rtl"
      className="fixed bottom-24 right-3 z-30 w-[min(92vw,340px)] flex flex-col gap-2 pointer-events-none"
    >
      {shown.map((ev) => {
        const k = kingdoms.find((x) => x.id === ev.kingdomId);
        return (
          <div
            key={ev.id}
            className="pointer-events-auto rounded-lg border border-[#D4A359]/40 bg-[#1A1613]/95 shadow-xl p-3 text-right"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#F3D28C]">
                <Mail className="w-3.5 h-3.5" /> {ev.title}
              </div>
              {ev.info && (
                <button type="button" onClick={() => onResolve(ev.id, 'ok')} aria-label="إغلاق" className="text-[#C8BCA8] hover:text-[#FFF8EB]">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-[12px] text-[#E8DFD1] leading-relaxed mt-1">{ev.text}</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {ev.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    const r = onResolve(ev.id, o.id);
                    setErr(r.ok ? null : r.reason ?? 'تعذر التنفيذ');
                  }}
                  className="px-2.5 py-1 rounded bg-[#D4A359] hover:bg-[#E2B46C] text-[#12100E] text-[11px] font-bold cursor-pointer"
                >
                  {o.label}
                  {o.cost && (
                    <span className="font-num">
                      {' '}({Object.entries(o.cost).map(([r, n]) => `${n} ${r === 'gold' ? 'ذهب' : r === 'food' ? 'مؤن' : r}`).join(' · ')})
                    </span>
                  )}
                </button>
              ))}
              {k && !ev.info && (
                <button
                  type="button"
                  onClick={() => onOpenKingdom(k.id)}
                  className="px-2.5 py-1 rounded border border-[#D4A359]/40 text-[11px] text-[#EDE6D8] cursor-pointer"
                >
                  افتح القاعة
                </button>
              )}
            </div>
            {err && <div className="text-[11px] text-red-300 mt-1.5">{err}</div>}
          </div>
        );
      })}
    </div>
  );
};
