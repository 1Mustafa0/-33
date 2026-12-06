import type { BuildingType, SoldierType } from '../types/game';

/**
 * Original vector illustrations for castle structures and soldiers.
 * Each entry is the inner markup of a 64x64 SVG (drawn on top of FRAME).
 * Palette follows the game's brass-on-obsidian theme.
 */

export type StructureArtType = BuildingType | 'storage' | 'house';

const STONE = '#A59D8C';
const STONE_LIGHT = '#BDB5A3';
const STONE_DARK = '#7C7567';
const STONE_LINE = '#6A6458';
const WOOD = '#8B5E34';
const WOOD_DARK = '#5E3F22';
const WOOD_LIGHT = '#B07C46';
const BRASS = '#D4A359';
const BRASS_HI = '#E5B96E';
const CRIMSON = '#B53536';
const DARK = '#2A1F14';
const SKIN = '#D9B38C';
const STEEL = '#B8C0CC';
const STEEL_DARK = '#7B8594';
const BG = '#1B1611';

/** Rounded dark plate with a thin brass edge that every picture sits on. */
export const FRAME = `
<rect x="1" y="1" width="62" height="62" rx="11" fill="${BG}"/>
<rect x="1" y="1" width="62" height="62" rx="11" fill="none" stroke="${BRASS}" stroke-opacity="0.38" stroke-width="1.5"/>`;

const GROUND = `<ellipse cx="32" cy="55" rx="23" ry="3.5" fill="#000" opacity="0.3"/>`;

function merlons(xs: number[], y: number, w: number, h: number, fill = STONE): string {
  return xs.map((x) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`).join('');
}

export const STRUCTURE_ART: Record<StructureArtType, string> = {
  // القصبة الملكية: central keep, two flanking towers, royal banner
  keep: `${GROUND}
<rect x="9" y="31" width="11" height="22" fill="${STONE}"/>
<rect x="44" y="31" width="11" height="22" fill="${STONE}"/>
${merlons([9, 13, 17, 44, 48, 52], 28, 3, 3)}
<rect x="20" y="18" width="24" height="35" fill="${STONE_LIGHT}"/>
<rect x="36" y="18" width="8" height="35" fill="${STONE_DARK}" opacity="0.55"/>
${merlons([20, 26.7, 33.3, 40], 14, 4, 4, STONE_LIGHT)}
<path d="M20 38H44M20 46H44" stroke="${STONE_LINE}" stroke-width="0.8" opacity="0.6"/>
<rect x="30" y="24" width="4" height="7" rx="2" fill="${DARK}"/>
<rect x="12" y="36" width="3" height="6" rx="1.5" fill="${DARK}"/>
<rect x="49" y="36" width="3" height="6" rx="1.5" fill="${DARK}"/>
<path d="M27.5 53V45a4.5 4.5 0 0 1 9 0V53Z" fill="${DARK}"/>
<path d="M32 3V14" stroke="${WOOD_DARK}" stroke-width="1.3"/>
<path d="M32 3.5 43 6.8 32 10.2Z" fill="${CRIMSON}"/>`,

  // السور الحجري
  wall: `${GROUND}
${merlons([9, 19, 29, 39, 49], 19, 6, 7)}
<rect x="9" y="26" width="46" height="27" fill="${STONE}"/>
<rect x="9" y="26" width="46" height="4" fill="${STONE_LIGHT}" opacity="0.55"/>
<rect x="47" y="26" width="8" height="27" fill="#000" opacity="0.13"/>
<path d="M9 34H55M9 42H55M9 49H55" stroke="${STONE_LINE}" stroke-width="0.9" opacity="0.7"/>
<path d="M20 26V34M34 26V34M46 26V34M14 34V42M27 34V42M40 34V42M51 34V42M20 42V49M34 42V49M46 42V49" stroke="${STONE_LINE}" stroke-width="0.9" opacity="0.7"/>`,

  // البوابة الحديدية: gatehouse with portcullis
  gate: `${GROUND}
<rect x="7" y="22" width="14" height="31" fill="${STONE}"/>
<rect x="43" y="22" width="14" height="31" fill="${STONE}"/>
${merlons([7, 12.25, 17.5, 43, 48.25, 53.5], 18, 3.5, 4)}
<rect x="21" y="26" width="22" height="27" fill="${STONE_LIGHT}"/>
${merlons([23, 30, 37], 22, 4, 4, STONE_LIGHT)}
<rect x="13" y="30" width="2" height="6" fill="${DARK}"/>
<rect x="49" y="30" width="2" height="6" fill="${DARK}"/>
<path d="M24 53V42a8 8 0 0 1 16 0V53Z" fill="#14100C"/>
<path d="M28 36V53M32 34V53M36 36V53M24 43H40M24 49H40" stroke="${STEEL_DARK}" stroke-width="1.4"/>
<circle cx="32" cy="29.5" r="2.6" fill="${BRASS}"/>`,

  // برج الرماة
  archer_tower: `${GROUND}
<path d="M23 53 25 24H39L41 53Z" fill="${STONE}"/>
<path d="M33 24H39L41 53H33Z" fill="${STONE_DARK}" opacity="0.5"/>
<rect x="21" y="17" width="22" height="7" fill="${STONE_LIGHT}"/>
${merlons([21, 27, 33, 39], 13, 4, 4, STONE_LIGHT)}
<path d="M24 33H40M24.6 41H39.4" stroke="${STONE_LINE}" stroke-width="0.8" opacity="0.6"/>
<rect x="31" y="27" width="2" height="6" rx="1" fill="${DARK}"/>
<rect x="31" y="36" width="2" height="6" rx="1" fill="${DARK}"/>
<path d="M29.5 53V49a2.5 2.5 0 0 1 5 0V53Z" fill="${DARK}"/>
<path d="M47 24 57 12" stroke="${WOOD_LIGHT}" stroke-width="1.7" stroke-linecap="round"/>
<polygon points="58.5,10.4 57.6,14.87 54.24,12.03" fill="${STEEL}"/>
<path d="M47 24l-2.5 .5M47 24l.5 2.5M49 22l-2.5 .5M49 22l.5 2.5" stroke="#E7E5DF" stroke-width="1"/>`,

  // بطارية المنجنيق
  mangonel: `${GROUND}
<path d="M22 43 32 27 42 43" stroke="${WOOD}" stroke-width="3.2" stroke-linejoin="round" fill="none"/>
<rect x="10" y="41" width="44" height="4" rx="1.2" fill="${WOOD}"/>
<rect x="21" y="25" width="22" height="3" rx="1" fill="${WOOD_DARK}"/>
<path d="M24 40 50 14" stroke="${WOOD_LIGHT}" stroke-width="3.6" stroke-linecap="round"/>
<circle cx="51.5" cy="10.5" r="3.6" fill="${STONE_LIGHT}"/>
<circle cx="50.6" cy="9.6" r="1.2" fill="#fff" opacity="0.4"/>
<path d="M55 7Q59 3.5 61 1.5" stroke="${BRASS}" stroke-width="1.2" stroke-dasharray="2 2" fill="none" opacity="0.7"/>
<circle cx="18" cy="49" r="6" fill="#3B2A18" stroke="${WOOD_LIGHT}" stroke-width="1.6"/>
<circle cx="46" cy="49" r="6" fill="#3B2A18" stroke="${WOOD_LIGHT}" stroke-width="1.6"/>
<path d="M12 49H24M18 43V55M46 43V55M40 49H52" stroke="${WOOD_LIGHT}" stroke-width="1"/>
<circle cx="18" cy="49" r="1.7" fill="${BRASS}"/><circle cx="46" cy="49" r="1.7" fill="${BRASS}"/>`,

  // قدور الزيت المغلي
  oil_trap: `
<path d="M22 57Q19 49 25 44Q26 50 29 48Q28 42 32 37Q35 44 35 48Q38 46 38 43Q44 49 41 57Z" fill="#E76F2A"/>
<path d="M27 57Q26 51 30 48Q32 52 34 50Q37 53 36 57Z" fill="#F8C14A"/>
<path d="M15 27H49C49 41 41 49 32 49C23 49 15 41 15 27Z" fill="#2B2B30"/>
<path d="M19 31C20 38 24 43 28 45" stroke="#5B5B66" stroke-width="1.7" fill="none" stroke-linecap="round" opacity="0.8"/>
<ellipse cx="32" cy="27" rx="17" ry="4.2" fill="#43434B"/>
<ellipse cx="32" cy="27.2" rx="14.5" ry="2.9" fill="#D39A2B"/>
<ellipse cx="28" cy="26.6" rx="5" ry="1" fill="#F3C969" opacity="0.8"/>
<circle cx="13.2" cy="30" r="2.4" fill="none" stroke="#43434B" stroke-width="1.7"/>
<circle cx="50.8" cy="30" r="2.4" fill="none" stroke="#43434B" stroke-width="1.7"/>
<path d="M19 30Q17.5 35 19 38" stroke="#D39A2B" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M26 21q-3-3.5 0-6.5q3-3 0-6M37 21q-3-3.5 0-6.5q3-3 0-6" stroke="#CBD5E1" stroke-width="1.4" fill="none" opacity="0.45" stroke-linecap="round"/>`,

  // ثكنات الجند: barracks with crimson roof emblem
  barracks: `${GROUND}
<rect x="8" y="43" width="48" height="10" fill="${STONE}"/>
<rect x="10" y="30" width="44" height="14" fill="#C9B48B"/>
<rect x="10" y="30" width="2.5" height="14" fill="${WOOD_DARK}"/>
<rect x="51.5" y="30" width="2.5" height="14" fill="${WOOD_DARK}"/>
<path d="M12.5 44 22 30M51.5 44 42 30" stroke="${WOOD_DARK}" stroke-width="1.6"/>
<polygon points="5,32 32,13 59,32" fill="#7C3A2D"/>
<polygon points="5,32 32,13 32,32" fill="#92473A"/>
<path d="M5 32 32 13 59 32" stroke="#4D2118" stroke-width="1.6" fill="none" stroke-linejoin="round"/>
<circle cx="32" cy="25" r="4.8" fill="${CRIMSON}" stroke="${BRASS}" stroke-width="1.2"/>
<path d="M29.7 22.7 34.3 27.3M34.3 22.7 29.7 27.3" stroke="#F3E7C9" stroke-width="1.3" stroke-linecap="round"/>
<rect x="14" y="35" width="6" height="5" fill="${DARK}"/>
<rect x="44" y="35" width="6" height="5" fill="${DARK}"/>
<rect x="27" y="38" width="10" height="15" rx="1" fill="#3A2A1A"/>
<circle cx="35" cy="46" r="0.9" fill="${BRASS}"/>`,

  // محجر الصخور
  quarry: `${GROUND}
<polygon points="4,53 16,30 25,40 38,22 60,53" fill="#8A8478"/>
<polygon points="16,30 25,40 20,53 4,53" fill="#A39C8B"/>
<polygon points="38,22 47,36 42,53 30,53 25,40" fill="#9A9383"/>
<polygon points="38,22 60,53 46,53 47,36" fill="#6F695C"/>
<rect x="33" y="45" width="11" height="8" fill="${STONE_LIGHT}" stroke="${STONE_LINE}" stroke-width="0.8"/>
<rect x="44" y="47" width="9" height="6" fill="${STONE}" stroke="${STONE_LINE}" stroke-width="0.8"/>
<rect x="38" y="38" width="10" height="7" fill="${STONE}" stroke="${STONE_LINE}" stroke-width="0.8"/>
<path d="M10 54 24 36" stroke="${WOOD_LIGHT}" stroke-width="2.5" stroke-linecap="round"/>
<path d="M17 32.5Q25 28.5 31 35" stroke="${STEEL}" stroke-width="3" stroke-linecap="round" fill="none"/>
<circle cx="25" cy="52" r="1.4" fill="#CBBF9E" opacity="0.6"/><circle cx="28.5" cy="53" r="1" fill="#CBBF9E" opacity="0.6"/>`,

  // معسكر الأخشاب: stacked logs and an axe
  lumber: `${GROUND}
${[14, 23, 32, 41, 50]
  .map(
    (x) =>
      `<circle cx="${x}" cy="49" r="4.6" fill="#B98A4E"/><circle cx="${x}" cy="49" r="3.1" fill="none" stroke="${WOOD}" stroke-width="0.8"/><circle cx="${x}" cy="49" r="1.2" fill="${WOOD}"/>`
  )
  .join('')}
${[18.5, 27.5, 36.5, 45.5]
  .map(
    (x) =>
      `<circle cx="${x}" cy="41" r="4.6" fill="#C79A5C"/><circle cx="${x}" cy="41" r="3.1" fill="none" stroke="${WOOD}" stroke-width="0.8"/><circle cx="${x}" cy="41" r="1.2" fill="${WOOD}"/>`
  )
  .join('')}
${[23, 32, 41]
  .map(
    (x) =>
      `<circle cx="${x}" cy="33" r="4.6" fill="#B98A4E"/><circle cx="${x}" cy="33" r="3.1" fill="none" stroke="${WOOD}" stroke-width="0.8"/><circle cx="${x}" cy="33" r="1.2" fill="${WOOD}"/>`
  )
  .join('')}
<path d="M52 12 46 29" stroke="${WOOD_LIGHT}" stroke-width="2.3" stroke-linecap="round"/>
<path d="M49 10Q56 8 58 15Q54 15 51 17Z" fill="${STEEL}"/>`,

  // الحقول والمخازن: barn, silo, crop rows
  farm: `
<circle cx="53" cy="11" r="4.2" fill="#F4C75A" opacity="0.9"/>
<polygon points="6,56 58,56 52,42 12,42" fill="#4C7A3F"/>
${[16, 24, 32, 40, 48]
  .map((xt) => `<path d="M${xt} 42L${(32 + (xt - 32) * 1.3).toFixed(1)} 56" stroke="#6FA25C" stroke-width="2"/>`)
  .join('')}
<rect x="9" y="26" width="22" height="17" fill="#8E3B2E"/>
<polygon points="6,28 20,15 34,28" fill="#5C2620"/>
<rect x="15" y="33" width="10" height="10" fill="#5E2219"/>
<path d="M15 33 25 43M25 33 15 43" stroke="#E7D9B8" stroke-width="1.2"/>
<rect x="38" y="24" width="11" height="19" fill="#C9B48B"/>
<path d="M38 24a5.5 5.5 0 0 1 11 0Z" fill="${STONE_DARK}"/>
<path d="M38 30H49M38 36H49" stroke="#8C7A55" stroke-width="1"/>`,

  // المسبك والحدادة: anvil, glowing ingot, hammer
  forge: `
<circle cx="32" cy="34" r="23" fill="#7A2E12" opacity="0.35"/>
<path d="M9 36Q10 33 15 33H50L47 40H40V45L45 51H19L24 45V40H17Q12 40 9 36Z" fill="#4B5563"/>
<path d="M15 33H50L49.2 35.2H14Z" fill="#9CA3AF"/>
<polygon points="26,29 40,29 42,33 24,33" fill="#F59E0B"/>
<polygon points="27,29.6 39,29.6 40,31.2 26,31.2" fill="#FCD34D"/>
<g transform="rotate(15 45 31)">
<rect x="43.5" y="9" width="3" height="22" rx="1" fill="${WOOD_LIGHT}"/>
<rect x="38.5" y="5" width="13" height="6.5" rx="1.2" fill="#6B7280"/>
<rect x="38.5" y="5" width="13" height="2" rx="1" fill="#9CA3AF"/>
</g>
<circle cx="20" cy="27" r="1.1" fill="#FBBF24"/><circle cx="14" cy="30" r="0.8" fill="#FBBF24"/>
<circle cx="34" cy="23" r="0.9" fill="#FBBF24"/><circle cx="47" cy="37" r="0.8" fill="#FBBF24"/>`,

  // سوق القوافل: striped awning stall
  market: `${GROUND}
<rect x="11" y="24" width="3" height="29" fill="${WOOD_DARK}"/>
<rect x="50" y="24" width="3" height="29" fill="${WOOD_DARK}"/>
${[0, 1, 2, 3, 4, 5]
  .map((i) => {
    const x1 = 14 + 6 * i;
    const xb = 8 + 8 * i;
    const fill = i % 2 === 0 ? CRIMSON : '#F1E6CC';
    return `<polygon points="${x1},16 ${x1 + 6},16 ${xb + 8},28 ${xb},28" fill="${fill}"/><circle cx="${xb + 4}" cy="28" r="4" fill="${fill}"/>`;
  })
  .join('')}
<rect x="8" y="43" width="48" height="7" rx="1" fill="${WOOD}"/>
<rect x="10" y="49" width="44" height="4" fill="${WOOD_DARK}"/>
<circle cx="17" cy="40" r="3.2" fill="#C0392B"/>
<circle cx="23.5" cy="40.8" r="3" fill="#E67E22"/>
<circle cx="30" cy="40" r="3.2" fill="#6AA84F"/>
<rect x="36" y="34" width="6" height="9" rx="2" fill="${BRASS}"/>
<path d="M46 43Q45 35 50 35Q55 35 54 43Z" fill="#CDBA8E"/>`,

  // خزن الموارد: barrel and crates
  storage: `${GROUND}
<path d="M9 35Q6 44 9 53H27Q30 44 27 35Z" fill="${WOOD}"/>
<ellipse cx="18" cy="35" rx="9" ry="2.6" fill="${WOOD_LIGHT}"/>
<path d="M7.8 41H28.2M7.8 48H28.2" stroke="#4B5563" stroke-width="1.7"/>
<rect x="31" y="36" width="22" height="17" fill="#A9783F" stroke="${WOOD_DARK}" stroke-width="1.2"/>
<path d="M31 41.7H53M31 47.3H53M31 36 53 53" stroke="${WOOD_DARK}" stroke-width="1.2"/>
<rect x="36" y="23" width="13" height="13" fill="#B98A4E" stroke="${WOOD_DARK}" stroke-width="1.2"/>
<path d="M36 29.5H49M36 23 49 36" stroke="${WOOD_DARK}" stroke-width="1.2"/>`,

  // بيت الرعية: small cottage
  house: `${GROUND}
<rect x="41" y="16" width="5" height="12" fill="${STONE_DARK}"/>
<circle cx="44" cy="12" r="2.2" fill="#CBD5E1" opacity="0.45"/><circle cx="46.5" cy="7.5" r="2.8" fill="#CBD5E1" opacity="0.4"/>
<rect x="14" y="32" width="36" height="21" fill="#CDBFA3"/>
<rect x="42" y="32" width="8" height="21" fill="#000" opacity="0.1"/>
<polygon points="9,35 32,15 55,35" fill="#8A4A32"/>
<polygon points="9,35 32,15 32,35" fill="#A05A3E"/>
<path d="M9 35 32 15 55 35" stroke="#4D2118" stroke-width="1.5" fill="none" stroke-linejoin="round"/>
<rect x="28" y="40" width="8" height="13" rx="1" fill="${WOOD_DARK}"/>
<circle cx="34.2" cy="47" r="0.8" fill="${BRASS}"/>
<rect x="17" y="39" width="7" height="7" fill="#F3D28C"/><path d="M20.5 39V46M17 42.5H24" stroke="${WOOD_DARK}" stroke-width="1"/>
<rect x="40" y="39" width="7" height="7" fill="#F3D28C"/><path d="M43.5 39V46M40 42.5H47" stroke="${WOOD_DARK}" stroke-width="1"/>`,
};

const SOLDIER_BACKDROP = `<circle cx="32" cy="36" r="26" fill="#2A231C"/>`;

export const SOLDIER_ART: Record<SoldierType, string> = {
  // حامل الرمح: round shield, helmet with plume, spear
  spearman: `${SOLDIER_BACKDROP}
<path d="M49 5V58" stroke="${WOOD}" stroke-width="2.2"/>
<polygon points="49,2 52.5,11 49,9.5 45.5,11" fill="${STEEL}" stroke="${STEEL_DARK}" stroke-width="0.5"/>
<path d="M21 58 23 36Q32 31 41 36L43 58Z" fill="#7A2E2E"/>
<path d="M25 37Q32 33 39 37L38 41Q32 38 26 41Z" fill="#94A3B8"/>
<rect x="22" y="48" width="20" height="3" fill="#3B2A18"/><rect x="30.5" y="47.5" width="3" height="4" fill="${BRASS}"/>
<path d="M32 18q4-5 8-2-3 1-4 4Z" fill="${CRIMSON}"/>
<circle cx="32" cy="25" r="6.5" fill="${SKIN}"/>
<path d="M25 25A7 7 0 0 1 39 25Z" fill="#9CA3AF"/>
<rect x="31.2" y="22" width="1.6" height="8" fill="#9CA3AF"/>
<circle cx="29.4" cy="26.6" r="0.8" fill="${DARK}"/><circle cx="34.6" cy="26.6" r="0.8" fill="${DARK}"/>
<circle cx="19" cy="45" r="11" fill="#6B4A2B" stroke="${BRASS}" stroke-width="1.5"/>
<circle cx="19" cy="45" r="7.5" fill="none" stroke="${BRASS_HI}" stroke-width="0.8" opacity="0.5"/>
<circle cx="19" cy="45" r="3.2" fill="${BRASS}"/>`,

  // الرامي: hooded archer with bow and nocked arrow
  archer: `${SOLDIER_BACKDROP}
<g transform="rotate(20 42 34)"><rect x="39" y="22" width="6" height="18" rx="2" fill="#6B4423"/></g>
<path d="M44.5 21 45.5 15M47 22 48 16" stroke="#E7E5DF" stroke-width="1.3" stroke-linecap="round"/>
<path d="M21 58 24 37Q32 33 40 37L43 58Z" fill="#3F6B4A"/>
<rect x="22.5" y="48" width="19" height="3" fill="#3B2A18"/>
<circle cx="32" cy="25.5" r="6" fill="${SKIN}"/>
<circle cx="29.7" cy="26.2" r="0.8" fill="${DARK}"/><circle cx="34.3" cy="26.2" r="0.8" fill="${DARK}"/>
<path d="M22.5 33Q20 10 32 9.5Q44 10 41.5 33L37 31Q38.5 20 32 19Q25.5 20 27 31Z" fill="#2F5238"/>
<path d="M51 9Q62 32 51 55" stroke="${WOOD}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<path d="M51 9V55" stroke="#E5E7EB" stroke-width="0.8"/>
<path d="M34 34H55" stroke="${WOOD_LIGHT}" stroke-width="1.5" stroke-linecap="round"/>
<polygon points="58,34 54,32 54,36" fill="${STEEL}"/>
<path d="M34 34 31.5 32M34 34 31.5 36" stroke="#E7E5DF" stroke-width="1"/>`,

  // الفارس: rider on a caparisoned horse with a lance
  cavalry: `${SOLDIER_BACKDROP}
<path d="M12 38Q5 42 7 52Q10 46 14 44Z" fill="#3B2A18"/>
<rect x="15" y="46" width="4" height="10" rx="1.5" fill="#6B4423"/><rect x="34" y="46" width="4" height="10" rx="1.5" fill="#6B4423"/>
<ellipse cx="29" cy="42" rx="18" ry="9.5" fill="#7A4E2A"/>
<rect x="21.5" y="47" width="4" height="10" rx="1.5" fill="#7A4E2A"/><rect x="40" y="46" width="4" height="11" rx="1.5" fill="#7A4E2A"/>
<rect x="15" y="55" width="4" height="3" fill="${DARK}"/><rect x="21.5" y="55.5" width="4" height="2.5" fill="${DARK}"/><rect x="34" y="55" width="4" height="3" fill="${DARK}"/><rect x="40" y="55.5" width="4" height="2.5" fill="${DARK}"/>
<path d="M18 36Q29 33 40 37L41 47Q29 50 17 46Z" fill="${CRIMSON}"/>
<path d="M17.5 46Q29 49.5 41 47" stroke="${BRASS}" stroke-width="1.3" fill="none"/>
<path d="M40 36Q47 30 49 19L56 21Q56 30 50 38Z" fill="#7A4E2A"/>
<polygon points="49,18 56,19 60,29 56,31 52,26" fill="#7A4E2A"/>
<circle cx="53.5" cy="22.5" r="0.9" fill="${DARK}"/>
<path d="M44 31Q46 24 46 17Q48 16 49 18Q49 26 47 33Z" fill="#3B2A18"/>
<rect x="25" y="20" width="9" height="17" rx="3" fill="#94A3B8"/>
<rect x="27.5" y="22" width="4" height="14" fill="${CRIMSON}"/>
<circle cx="29.5" cy="15.5" r="4.6" fill="${SKIN}"/>
<path d="M24.9 15.5A4.6 4.6 0 0 1 34.1 15.5Z" fill="#9CA3AF"/>
<path d="M31 26 21 31" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
<path d="M20 44V4" stroke="${WOOD_LIGHT}" stroke-width="2"/>
<polygon points="20,1.5 21.8,5 18.2,5" fill="${STEEL}"/>
<polygon points="20,5 31,7.5 20,10" fill="${CRIMSON}"/>`,

  // المهندس: goggles, leather cap, apron, hammer and a brass gear
  engineer: `${SOLDIER_BACKDROP}
${[0, 45, 90, 135]
  .map((a) => `<rect x="-1.8" y="-9" width="3.6" height="18" transform="translate(15 43) rotate(${a})" fill="${BRASS}"/>`)
  .join('')}
<circle cx="15" cy="43" r="6.5" fill="${BRASS}"/><circle cx="15" cy="43" r="2.6" fill="${BG}"/>
<path d="M21 58 23 36Q32 31 41 36L43 58Z" fill="#8B6B45"/>
<path d="M26 39H38L40 58H24Z" fill="#5E4326"/>
<rect x="22" y="49" width="20" height="3" fill="#3B2A18"/><rect x="36" y="49" width="4" height="5" fill="${WOOD}"/>
<circle cx="29" cy="43" r="0.9" fill="${BRASS}"/><circle cx="35" cy="43" r="0.9" fill="${BRASS}"/>
<circle cx="32" cy="25" r="6.5" fill="${SKIN}"/>
<path d="M24.5 24Q26 14.5 33 15Q40 15 39.5 24Q32 21 24.5 24Z" fill="#6B4A2B"/>
<rect x="24" y="22.6" width="16" height="1.8" rx="0.9" fill="#4B3319"/>
<circle cx="29.2" cy="26.2" r="2.3" fill="#CFE3F0" stroke="${BRASS}" stroke-width="1"/>
<circle cx="34.8" cy="26.2" r="2.3" fill="#CFE3F0" stroke="${BRASS}" stroke-width="1"/>
<path d="M26 26.2H27M37 26.2H38M31.5 26.2H32.5" stroke="${BRASS}" stroke-width="0.9"/>
<path d="M41 40 47 47" stroke="#8B6B45" stroke-width="4" stroke-linecap="round"/>
<g transform="rotate(20 47 50)">
<rect x="45.8" y="26" width="2.4" height="26" rx="1" fill="${WOOD_LIGHT}"/>
<rect x="41" y="22" width="12" height="6" rx="1.2" fill="#6B7280"/>
<rect x="41" y="22" width="12" height="1.8" rx="0.9" fill="#9CA3AF"/>
</g>`,
};
