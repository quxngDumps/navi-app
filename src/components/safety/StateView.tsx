// Navi Safety empty and error states: a round icon, a title, an optional line of help and an optional action.
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { Button, Txt } from '../ui';
import { PhIcon } from './PhIcon';
import type { PhName } from '@/theme/phosphor';

export function StateView({ icon, title, text, action }: {
  icon: PhName;
  title: string;
  text?: string;
  action?: { label: string; onPress: () => void; busy?: boolean };
}) {
  const { c } = useTheme();
  return (
    <View style={styles.wrap} accessibilityRole="summary">
      <View style={[styles.circle, { backgroundColor: c.surface2 }]}>
        <PhIcon name={icon} size={36} color={c.title} />
      </View>
      <Txt variant="h3" weight="bold" style={[styles.title, { color: c.title }]}>{title}</Txt>
      {text ? <Txt muted style={styles.text}>{text}</Txt> : null}
      {action ? <Button variant="primary" label={action.label} onPress={action.onPress} busy={action.busy} style={styles.action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 56, paddingBottom: 24, gap: 12 },
  circle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  title: { textAlign: 'center', marginTop: 4 },
  text: { textAlign: 'center' },
  action: { marginTop: 8, alignSelf: 'center' },
});
