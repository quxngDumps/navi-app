import { Text } from 'react-native';

import { PH, type PhName } from '@/theme/phosphor';

/** A Phosphor glyph. Decorative: the control around it carries the accessibility label. */
export function PhIcon({ name, size = 24, color, fill }: { name: PhName; size?: number; color?: string; fill?: boolean }) {
  return (
    <Text
      accessible={false}
      allowFontScaling={false}
      style={{ fontFamily: fill ? 'Phosphor-Fill' : 'Phosphor', fontSize: size, lineHeight: size + 2, color, includeFontPadding: false }}
    >
      {PH[name]}
    </Text>
  );
}
