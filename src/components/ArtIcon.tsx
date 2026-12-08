import React from 'react';
import type { SoldierType } from '../types/game';
import { FRAME, SOLDIER_ART, STRUCTURE_ART, type StructureArtType } from './artData';
import { CIVIC_ICON_ART, DEFENSE_ICON_ART } from './civicArt';

interface ArtIconProps {
  /** A building type, 'storage', 'house' or a soldier type. */
  kind: StructureArtType | SoldierType | string;
  /** Rendered size in px (square). */
  size?: number;
  /** Highlight ring for the selected item. */
  active?: boolean;
  /** Dim the picture (e.g. structure not built yet). */
  muted?: boolean;
  className?: string;
}

const isSoldier = (kind: string): kind is SoldierType => kind in SOLDIER_ART;

/**
 * Small illustrated badge for a castle structure or soldier type.
 * Purely decorative: the Arabic name is always rendered next to it.
 */
export default function ArtIcon({
  kind,
  size = 44,
  active = false,
  muted = false,
  className = '',
}: ArtIconProps) {
  const inner = isSoldier(kind)
    ? SOLDIER_ART[kind]
    : (STRUCTURE_ART as Record<string, string>)[kind] ?? CIVIC_ICON_ART[kind] ?? DEFENSE_ICON_ART[kind];
  if (!inner) return null;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 rounded-[11px] transition-all ${
        active ? 'drop-shadow-[0_0_6px_rgba(212,163,89,0.55)]' : ''
      } ${muted ? 'opacity-55 saturate-50' : ''} ${className}`}
      dangerouslySetInnerHTML={{ __html: FRAME + inner }}
    />
  );
}
