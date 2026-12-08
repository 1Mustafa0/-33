// Small illustrated badges for civic buildings and outer defenses (64×64, same frame as artData).
const BG = '#1E1915';
const BRASS = '#D4A359';
const WOOD = '#8B5E34';
const STONE = '#A59D8C';
const ROOF = '#9C3D2E';
const GREEN = '#4E8B3A';
const WATER = '#2F6F92';
const FIRE = '#F97316';

const FRAME = `<rect x="1" y="1" width="62" height="62" rx="11" fill="${BG}"/>
<rect x="1" y="1" width="62" height="62" rx="11" fill="none" stroke="${BRASS}" stroke-opacity="0.38" stroke-width="1.5"/>`;

const GROUND = `<ellipse cx="32" cy="52" rx="22" ry="6" fill="#000" opacity="0.35"/>`;

export const CIVIC_ICON_ART: Record<string, string> = {
  mill: `${GROUND}<rect x="26" y="30" width="12" height="22" fill="${STONE}"/>
<path d="M26 30 L32 20 L38 30 Z" fill="${ROOF}"/>
<g stroke="${WOOD}" stroke-width="3"><line x1="14" y1="30" x2="50" y2="30"/><line x1="32" y1="12" x2="32" y2="48"/></g>
<circle cx="32" cy="30" r="4" fill="${BRASS}"/>`,
  bakery: `${GROUND}<rect x="14" y="34" width="36" height="18" fill="${STONE}"/>
<path d="M12 34 Q32 22 52 34 Z" fill="${ROOF}"/>
<rect x="24" y="40" width="16" height="12" fill="#3B2A1C"/>
<ellipse cx="32" cy="28" rx="7" ry="3" fill="#D9A441"/>`,
  orchard: `${GROUND}<rect x="30" y="34" width="4" height="16" fill="${WOOD}"/>
<circle cx="22" cy="30" r="10" fill="${GREEN}"/><circle cx="42" cy="30" r="10" fill="${GREEN}"/>
<circle cx="32" cy="22" r="11" fill="#5FA04A"/>
<circle cx="26" cy="22" r="2" fill="#D93B3B"/><circle cx="40" cy="28" r="2" fill="#D93B3B"/>`,
  dairy: `${GROUND}<rect x="12" y="34" width="40" height="16" fill="${STONE}"/>
<path d="M10 34 L32 22 L54 34 Z" fill="${ROOF}"/>
<rect x="28" y="40" width="8" height="10" fill="#3B2A1C"/>
<path d="M18 46 q4 -6 8 0" stroke="#F3F1EA" stroke-width="3" fill="none"/>`,
  brewery: `${GROUND}<rect x="18" y="26" width="28" height="26" rx="4" fill="${WOOD}"/>
<rect x="18" y="32" width="28" height="3" fill="#5A3A1E"/><rect x="18" y="42" width="28" height="3" fill="#5A3A1E"/>
<rect x="28" y="36" width="8" height="8" fill="#2A1C12"/>
<path d="M14 20 h10 v12 h-10 z" fill="#E7B54A"/>`,
  inn: `${GROUND}<rect x="14" y="30" width="36" height="22" fill="${STONE}"/>
<path d="M12 30 L32 16 L52 30 Z" fill="${ROOF}"/>
<rect x="28" y="40" width="8" height="12" fill="#3B2A1C"/>
<rect x="18" y="34" width="6" height="6" fill="#F5C36B"/><rect x="40" y="34" width="6" height="6" fill="#F5C36B"/>
<path d="M46 14 v12" stroke="${BRASS}" stroke-width="2"/><path d="M46 14 h8 l-2 4 l2 4 h-8" fill="${BRASS}"/>`,
  church: `${GROUND}<rect x="20" y="30" width="24" height="22" fill="${STONE}"/>
<path d="M20 30 L32 14 L44 30 Z" fill="${STONE}"/>
<rect x="30" y="8" width="4" height="12" fill="${BRASS}"/><rect x="26" y="11" width="12" height="3" fill="${BRASS}"/>
<rect x="28" y="40" width="8" height="12" fill="#3B2A1C"/>`,
  fletcher: `${GROUND}<path d="M18 14 Q6 32 18 50" stroke="${WOOD}" stroke-width="3" fill="none"/>
<line x1="18" y1="14" x2="18" y2="50" stroke="#EDE6D8" stroke-width="1"/>
<line x1="14" y1="32" x2="50" y2="20" stroke="#EDE6D8" stroke-width="2"/>
<path d="M50 20 l-6 -1 l3 5 z" fill="${BRASS}"/>
<path d="M28 44 l8 -4 l8 4 l-8 4 z" fill="${GREEN}"/>`,
  poleturner: `${GROUND}<line x1="22" y1="50" x2="42" y2="12" stroke="${WOOD}" stroke-width="4"/>
<path d="M42 12 l4 -4 l1 7 z" fill="${STONE}"/>
<circle cx="24" cy="36" r="9" fill="none" stroke="${BRASS}" stroke-width="3"/>
<line x1="24" y1="27" x2="24" y2="45" stroke="${BRASS}" stroke-width="2"/>`,
  mercenary_camp: `${GROUND}<path d="M8 50 L22 26 L36 50 Z" fill="#B8862E"/>
<path d="M22 26 L22 50" stroke="#7A5418" stroke-width="2"/>
<path d="M30 50 L44 22 L58 50 Z" fill="${ROOF}"/>
<path d="M44 22 L44 50" stroke="#6A2A20" stroke-width="2"/>
<path d="M44 22 l6 -3 l-6 -3 z" fill="${BRASS}"/>`,
};

export const DEFENSE_ICON_ART: Record<string, string> = {
  stake_pits: `${GROUND}<g stroke="#D2B37A" stroke-width="3">
<line x1="14" y1="48" x2="20" y2="22"/><line x1="26" y1="48" x2="32" y2="18"/><line x1="38" y1="48" x2="44" y2="22"/><line x1="50" y1="48" x2="50" y2="28"/></g>
<path d="M14 48 h36" stroke="#3B2C1C" stroke-width="4"/>`,
  moat: `<path d="M6 30 Q16 24 26 30 T46 30 T58 30 V52 H6 Z" fill="${WATER}"/>
<path d="M6 40 Q16 34 26 40 T46 40 T58 40" stroke="#A8DCEB" stroke-opacity="0.6" stroke-width="2" fill="none"/>
<rect x="6" y="18" width="52" height="6" fill="${STONE}"/>`,
  pitch_ditch: `${GROUND}<rect x="10" y="38" width="44" height="14" fill="#1B1510"/>
<path d="M18 38 Q22 22 26 36 Q30 18 34 36 Q38 24 42 38" fill="${FIRE}"/>
<path d="M24 38 Q27 30 30 38 Q33 28 36 38" fill="#FDE68A"/>`,
};
