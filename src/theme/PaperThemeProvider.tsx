import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { configureFonts, MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';

import { font, useTheme } from '@/theme';
import { ReducedMotionContext } from '@/theme/motion';

// Share the same tokens with NativeWind layouts so both systems change theme together.
export function PaperThemeProvider({ children }: { children: ReactNode }) {
  const { c, isDark } = useTheme();
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    let changed = false;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !changed) setReduceMotion(value);
    }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      changed = true;
      setReduceMotion(value);
    });
    return () => { active = false; subscription.remove(); };
  }, []);
  const theme = useMemo(() => {
    const base = isDark ? MD3DarkTheme : MD3LightTheme;
    return {
      ...base,
      roundness: 5,
      animation: { scale: reduceMotion ? 0 : 1 },
      fonts: configureFonts({ config: Platform.OS === 'ios' ? { fontFamily: font.regular } : { fontFamily: font.regular, fontWeight: '400' } }),
      colors: {
        ...base.colors,
        primary: c.accent, onPrimary: c.onAccent,
        primaryContainer: c.accentWeak, onPrimaryContainer: c.title,
        secondary: c.ok, onSecondary: c.surface,
        secondaryContainer: c.surface2, onSecondaryContainer: c.title,
        tertiary: c.warn, tertiaryContainer: c.warmWeak, onTertiaryContainer: c.warn,
        background: c.bg, onBackground: c.text,
        surface: c.surface, onSurface: c.title,
        surfaceVariant: c.surface2, onSurfaceVariant: c.text2,
        outline: c.borderStrong, outlineVariant: c.border,
        error: c.bad, onError: isDark ? c.bg : '#FFFFFF', errorContainer: c.badWeak, onErrorContainer: c.bad,
        shadow: c.shadow,
        // MD3 tints raised surfaces with the primary colour; this app raises with its own surface steps instead.
        elevation: { ...base.colors.elevation, level1: c.surface, level2: c.surface, level3: c.surface2, level4: c.surface2, level5: c.surface2 },
      },
    };
  }, [c, isDark, reduceMotion]);
  return <ReducedMotionContext.Provider value={reduceMotion}><PaperProvider theme={theme} settings={settings}>{children}</PaperProvider></ReducedMotionContext.Provider>;
}

// Reuse the Expo icon font already bundled in NaviCare on both platforms.
const settings = {
  icon: ({ name, ...props }: { name: string; color?: string; size: number }) => (
    <MaterialCommunityIcons {...props} name={name as ComponentProps<typeof MaterialCommunityIcons>['name']} />
  ),
};
