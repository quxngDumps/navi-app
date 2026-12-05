// The look of the Smart layout: NaviCare's own navy and SOS red, Inter on Android and NaviCare's cards and spacing.
// The role names (primary, surface, ...) are kept so every Smart screen follows one set of tokens from src/theme.
import { configureFonts, MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';
import { Platform, useColorScheme, type TextStyle } from 'react-native';

import { carePalette, font, fontStyle, radius, type Colors } from '@/theme';

function roles(p: Colors) {
  return {
    primary: p.accent, onPrimary: p.onAccent, primaryContainer: p.accentWeak, onPrimaryContainer: p.title,
    secondary: p.text2, onSecondary: p.surface, secondaryContainer: p.surface2, onSecondaryContainer: p.title,
    error: p.bad, onError: p.onAccent, errorContainer: p.badWeak, onErrorContainer: p.bad,
    /** Page background. */
    surface: p.bg, onSurface: p.text, surfaceVariant: p.surface2, onSurfaceVariant: p.text2,
    /** Headings. */
    title: p.title,
    outline: p.borderStrong, outlineVariant: p.border,
    /** Cards and sheets. */
    surfaceContainerLowest: p.surface, surfaceContainerLow: p.surface, surfaceContainer: p.surface2, surfaceContainerHigh: p.surface, surfaceContainerHighest: p.surface2,
    inverseSurface: p.title, inverseOnSurface: p.bg, inversePrimary: p.accent, scrim: '#000000', shadow: p.shadow,
    /** Online ring and healthy battery. */
    positive: p.ok,
    /** Warnings such as low battery. */
    warn: p.warn,
    /** The solid red of an active alert; white text in both themes. */
    urgent: p.sosFill,
  };
}

const light = roles(carePalette.light);
const dark = roles(carePalette.dark);

export type M3Colors = typeof light;
export const M3_LIGHT = light;
export const M3_DARK = dark;

/** NaviCare's type scale under the role names the Smart screens use. */
export const TYPE = {
  headlineSmall: { ...fontStyle.semibold, fontSize: 24, lineHeight: 32 },
  titleLarge: { ...fontStyle.semibold, fontSize: 20, lineHeight: 28 },
  titleMedium: { ...fontStyle.semibold, fontSize: 16, lineHeight: 24 },
  titleSmall: { ...fontStyle.semibold, fontSize: 14, lineHeight: 20 },
  bodyLarge: { ...fontStyle.regular, fontSize: 16, lineHeight: 24 },
  bodyMedium: { ...fontStyle.regular, fontSize: 14, lineHeight: 20 },
  bodySmall: { ...fontStyle.regular, fontSize: 13, lineHeight: 18 },
  labelLarge: { ...fontStyle.semibold, fontSize: 14, lineHeight: 20 },
  labelMedium: { ...fontStyle.medium, fontSize: 12, lineHeight: 16 },
} satisfies Record<string, TextStyle>;
export type Variant = keyof typeof TYPE;

/** Corner radii (dp): NaviCare's control and card radii. */
export const SHAPE = { xs: 4, sm: 8, md: radius.control, lg: radius.card, xl: 28, full: 999 } as const;

export function useM3() {
  const dk = useColorScheme() === 'dark';
  return { c: dk ? dark : light, dark: dk, paper: smartPaperTheme(dk) };
}

const themes: Partial<Record<'light' | 'dark', MD3Theme>> = {};
export function smartPaperTheme(isDark: boolean): MD3Theme {
  const key = isDark ? 'dark' : 'light';
  if (themes[key]) return themes[key]!;
  const base = isDark ? MD3DarkTheme : MD3LightTheme;
  const c = isDark ? dark : light;
  themes[key] = {
    ...base,
    roundness: 5,
    fonts: configureFonts({ config: Platform.OS === 'ios' ? { fontFamily: font.regular } : { fontFamily: font.regular, fontWeight: '400' } }),
    colors: {
      ...base.colors,
      primary: c.primary, onPrimary: c.onPrimary, primaryContainer: c.primaryContainer, onPrimaryContainer: c.onPrimaryContainer,
      secondary: c.secondary, onSecondary: c.onSecondary, secondaryContainer: c.secondaryContainer, onSecondaryContainer: c.onSecondaryContainer,
      error: c.error, onError: c.onError, errorContainer: c.errorContainer, onErrorContainer: c.onErrorContainer,
      background: c.surface, onBackground: c.onSurface, surface: c.surface, onSurface: c.onSurface,
      surfaceVariant: c.surfaceVariant, onSurfaceVariant: c.onSurfaceVariant, outline: c.outline, outlineVariant: c.outlineVariant,
      inverseSurface: c.inverseSurface, inverseOnSurface: c.inverseOnSurface, inversePrimary: c.inversePrimary,
      shadow: c.shadow, scrim: c.scrim,
      elevation: { level0: 'transparent', level1: c.surfaceContainerLow, level2: c.surfaceContainer, level3: c.surfaceContainerHigh, level4: c.surfaceContainerHigh, level5: c.surfaceContainerHighest },
    },
  };
  return themes[key]!;
}
