import { Text } from 'react-native';

import { ICONS, type IconName } from './icons';

/**
 * Decorative icon (labels carry the meaning), drawn from the bundled Phosphor font. `filled` uses the solid style.
 * Font scaling is off so a glyph always fits its box when the system text size is enlarged.
 */
export function SmartIcon({ name, size = 24, color, filled = false }: { name: IconName; size?: number; color: string; filled?: boolean }) {
  return (
    <Text
      allowFontScaling={false}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ fontFamily: filled ? 'Phosphor-Fill' : 'Phosphor', fontWeight: '400', fontSize: size, lineHeight: size, width: size, height: size, textAlign: 'center', color, includeFontPadding: false }}
    >
      {ICONS[name]}
    </Text>
  );
}
