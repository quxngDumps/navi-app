// Design system from app_ui_design.png: navy primary (trust), SOS red, warm amber, safe green; Inter;
// soft white cards on a light grey background. Dark mode keeps the same roles.
import { Platform, useColorScheme, type TextStyle } from 'react-native';

import { getProductVariant } from '@/config/variant';
import { useAppearanceMode } from '@/state/appearance';

const light = {
  bg: '#F2F4F7', // Nền chính
  surface: '#FAFBFD',
  surface2: '#E5E9EF', // Nền phụ (soft fills, secondary buttons): clearly darker than the cards, since buttons have no outline
  border: '#E1E5EC',
  borderStrong: '#7F8795', // control edges (fields, radios, checkboxes, outlined buttons): 3:1 or better on surface, bg and surface2
  title: '#1B2F4E', // headings in navy
  text: '#374151', // Chữ chính
  text2: '#5A6372', // Chữ phụ (kept at 4.5:1 or better on the darker surface2)
  accent: '#1B2F4E', // Primary, Tin cậy
  accentHover: '#24406B',
  accentWeak: '#E8EDF5',
  onAccent: '#FFFFFF',
  link: '#2563EB',
  sos: '#C8102E', // SOS / Alert, Khẩn cấp
  sosWeak: '#FDECEE',
  sosBorder: '#FCA5A5',
  sosText: '#C8102E',
  sosFill: '#C8102E',
  onSafe: '#0E1726',
  warm: '#F5A623', // Warm, Nhân văn
  warmWeak: '#FEF3E2',
  warmBorder: '#FDE68A',
  safe: '#22C55E', // An toàn, Thành công
  safeWeak: '#E8F8EE',
  // Text-safe variants (WCAG contrast on white) for words in those colours.
  ok: '#127336',
  okWeak: '#E8F8EE',
  warn: '#A8480A',
  warnWeak: '#FEF3E2',
  bad: '#C8102E',
  badWeak: '#FDECEE',
  // High-contrast dark navy readiness deck tokens (all foregrounds >= 4.5:1 on deckBg).
  deckBg: '#1B2F4E',
  deckText: '#FFFFFF',
  deckMuted: '#CBD5E1',
  deckDanger: '#FCA5A5',
  deckInfo: '#60A5FA',
  deckWarn: '#FCD34D',
  deckOk: '#86EFAC',
  shadow: '#1B2F4E',
};

const dark: typeof light = {
  bg: '#0E1726',
  surface: '#16213A',
  surface2: '#27344F',
  border: '#27344F',
  borderStrong: '#7487AB', // control edges (fields, radios, checkboxes, outlined buttons): 3:1 or better on surface, bg and surface2
  title: '#F3F6FB',
  text: '#D9DEE7',
  text2: '#9AA6B8',
  accent: '#8FB0E8',
  accentHover: '#A9C3EE',
  accentWeak: '#1E2D4C',
  onAccent: '#0E1726',
  link: '#8FB0E8',
  sos: '#E5394F',
  sosWeak: '#3A1820',
  sosBorder: '#7F1D1D',
  sosText: '#F87171',
  sosFill: '#C8102E',
  onSafe: '#0E1726',
  warm: '#F5B544',
  warmWeak: '#3A2C12',
  warmBorder: '#78350F',
  safe: '#34D27A',
  safeWeak: '#14301F',
  ok: '#4ADE80',
  okWeak: '#14301F',
  warn: '#FBBF24',
  warnWeak: '#3A2C12',
  bad: '#F87171',
  badWeak: '#3A1820',
  deckBg: '#16213A',
  deckText: '#FFFFFF',
  deckMuted: '#94A3B8',
  deckDanger: '#FCA5A5',
  deckInfo: '#60A5FA',
  deckWarn: '#FCD34D',
  deckOk: '#86EFAC',
  shadow: '#000000',
};

/** Navi Safety palette from the logo: the logo navy does the work (buttons, chips, tiles, links); the logo green is a brand
 * colour only (wordmark, active tab); red stays reserved for incidents nobody owns. Green never sits next to red as a fill. */
const safetyLight: typeof light = {
  bg: '#F5F7FA',
  surface: '#FFFFFF',
  surface2: '#E5EAF0',
  border: '#E2E8F0',
  borderStrong: '#74839A', // control edges (fields, radios, checkboxes, outlined buttons): 3:1 or better on surface, bg and surface2
  title: '#10284C',
  text: '#334155',
  text2: '#475569',
  accent: '#10284C',
  accentHover: '#1B3A66',
  accentWeak: '#E6ECF4',
  onAccent: '#FFFFFF',
  link: '#10284C',
  sos: '#C8102E',
  sosWeak: '#FEF2F2',
  sosBorder: '#FCA5A5',
  sosText: '#C8102E',
  sosFill: '#C8102E',
  onSafe: '#0F172A',
  warm: '#CA6A04',
  warmWeak: '#FFFBEB',
  warmBorder: '#FDE68A',
  safe: '#16A34A',
  safeWeak: '#DCFCE7',
  ok: '#127336',
  okWeak: '#DCFCE7',
  warn: '#A8480A',
  warnWeak: '#FFFBEB',
  bad: '#C8102E',
  badWeak: '#FEF2F2',
  deckBg: '#10284C',
  deckText: '#FFFFFF',
  deckMuted: '#CBD5E1',
  deckDanger: '#FCA5A5',
  deckInfo: '#60A5FA',
  deckWarn: '#FCD34D',
  deckOk: '#86EFAC',
  shadow: '#0F172A',
};

const safetyDark: typeof light = {
  bg: '#090D16',
  surface: '#111827',
  surface2: '#283548',
  border: '#334155',
  borderStrong: '#74869E', // control edges (fields, radios, checkboxes, outlined buttons): 3:1 or better on surface, bg and surface2
  title: '#F8FAFC',
  text: '#E2E8F0',
  text2: '#94A3B8',
  accent: '#2563EB',
  accentHover: '#3B82F6',
  accentWeak: '#172554',
  onAccent: '#FFFFFF',
  link: '#60A5FA',
  sos: '#EF4444',
  sosWeak: '#381418',
  sosBorder: '#7F1D1D',
  sosText: '#F87171',
  sosFill: '#DC2626',
  onSafe: '#090D16',
  warm: '#F59E0B',
  warmWeak: '#3A2807',
  warmBorder: '#78350F',
  safe: '#22C55E',
  safeWeak: '#142E1F',
  ok: '#4ADE80',
  okWeak: '#142E1F',
  warn: '#FBBF24',
  warnWeak: '#3A2807',
  bad: '#F87171',
  badWeak: '#381418',
  deckBg: '#16233A',
  deckText: '#FFFFFF',
  deckMuted: '#94A3B8',
  deckDanger: '#FCA5A5',
  deckInfo: '#60A5FA',
  deckWarn: '#FCD34D',
  deckOk: '#86EFAC',
  shadow: '#000000',
};

export type Colors = typeof light;

/** Navi Safety's logo green: deepened on light surfaces so green text and white-on-green stay readable. Brand use only. */
export const BRAND_GREEN = { light: '#397D36', dark: '#4CA848' } as const;

/** NaviCare's navy palette, shared with the Smart-layout kit (src/smart/m3.ts). */
export const carePalette = { light, dark };

export const font = Platform.OS === 'ios' ? {
  regular: 'System',
  medium: 'System',
  semibold: 'System',
  bold: 'System',
} as const : {
  regular: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
} as const;

// iOS selects system weights; Android's bundled static Inter faces already contain their weight.
export const fontStyle = {
  regular: { fontFamily: font.regular, fontWeight: '400' },
  medium: { fontFamily: font.medium, fontWeight: Platform.OS === 'ios' ? '500' : '400' },
  semibold: { fontFamily: font.semibold, fontWeight: Platform.OS === 'ios' ? '600' : '400' },
  bold: { fontFamily: font.bold, fontWeight: Platform.OS === 'ios' ? '700' : '400' },
} satisfies Record<keyof typeof font, TextStyle>;

/** Type scale from the design system (size/line height). */
export const type = {
  h1: { ...fontStyle.semibold, fontSize: 28, lineHeight: 36 },
  h2: { ...fontStyle.semibold, fontSize: 24, lineHeight: 32 },
  h3: { ...fontStyle.semibold, fontSize: 20, lineHeight: 28 },
  body: { ...fontStyle.regular, fontSize: 16, lineHeight: 24 },
  caption: { ...fontStyle.regular, fontSize: 14, lineHeight: 20 },
} as const;

export const radius = { card: 20, control: 14, pill: 99 } as const;

/** Minimum touch target (48 dp Android / 44 pt iOS). */
export const TOUCH = 48;

function paletteFor(product: ReturnType<typeof getProductVariant>, isDark: boolean): Colors {
  if (product === 'safety') return isDark ? safetyDark : safetyLight;
  return isDark ? dark : light;
}

export function useTheme() {
  const scheme = useColorScheme();
  const appearance = useAppearanceMode();
  const product = getProductVariant();
  const isDark = appearance === 'auto' ? scheme === 'dark' : appearance === 'dark';
  const c = paletteFor(product, isDark);
  return { c, isDark };
}

export const palettes = { light, dark, safetyLight, safetyDark };

/** One soft neutral shadow for panels floating over the map; the shadow colour comes from the theme. */
export const floating = { shadowOffset: { width: 0, height: 2 }, shadowRadius: 8, shadowOpacity: 0.12, elevation: 3 } as const;
