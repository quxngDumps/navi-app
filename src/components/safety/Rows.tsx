// The calm rows of the Overview and (next) the Team list: a plain avatar, one name, one status line, the age on the right.
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/parts';
import { Txt } from '@/components/ui';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { PhIcon } from './PhIcon';

export const PersonRow = memo(function PersonRow({ name, photo, sub, subIcon, subLines = 1, age, tint, tone, faded, trailing, first, accessibilityLabel, onPress, onCall, callLabel, onSettings, settingsLabel, onIncident, incidentLabel }: {
  name: string;
  photo?: string;
  sub: string;
  /** Optional Phosphor status symbol inline before the subtitle. */
  subIcon?: PhName;
  subLines?: number;
  age: string;
  /** Red wash: nobody has accepted this. */
  tint?: boolean;
  /** Colour of the status line; red is implied by tint. */
  tone?: 'warn' | 'muted';
  /** Offline: the person is dimmed, not decorated. */
  faded?: boolean;
  /** Replaces the age on the right (an "Add number" tag). */
  trailing?: ReactNode;
  first?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  onCall?: () => void;
  callLabel?: string;
  /** Device settings, one tap away. Only for accounts that may change settings. */
  onSettings?: () => void;
  settingsLabel?: string;
  onIncident?: () => void;
  incidentLabel?: string;
}) {
  const { c } = useTheme();
  const subColor = tint ? c.sosText : tone === 'warn' ? c.warn : c.text2;
  return (
    <View style={[styles.row, tint ? { backgroundColor: c.sosWeak } : null]}>
      <View style={styles.flex}>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.main} className="active:opacity-70">
        <View style={faded ? styles.faded : null}><Avatar name={name} uri={photo} size={40} /></View>
        <View style={styles.flex}>
          <Txt weight="bold" numberOfLines={1} style={[styles.name, { color: faded ? c.text2 : c.title }]}>{name}</Txt>
          {!onIncident ? <View style={styles.subRow}>
            {subIcon ? <View style={styles.subIcon}><PhIcon name={subIcon} fill={tint} size={14} color={subColor} /></View> : null}
            <Txt weight={tint || tone === 'warn' ? 'semibold' : 'regular'} numberOfLines={subLines} style={[styles.sub, styles.flex, { color: subColor }]}>{sub}</Txt>
          </View> : null}
        </View>
        {trailing ?? <Txt style={[styles.age, { color: c.text2 }]}>{age}</Txt>}
        {onCall || onSettings ? null : <PhIcon name="next" size={18} color={c.text2} />}
      </Pressable>
      {onIncident ? <Pressable accessibilityRole="button" accessibilityLabel={incidentLabel} onPress={onIncident} style={styles.incidentLink} className="active:opacity-70">
        <PhIcon name="siren" fill={tint} size={14} color={subColor} />
        <Txt weight="semibold" numberOfLines={subLines} style={[styles.sub, styles.flex, { color: subColor }]}>{sub}</Txt>
        <PhIcon name="next" size={14} color={subColor} />
      </Pressable> : null}
      </View>
      {onSettings ? (
        <Pressable accessibilityRole="button" accessibilityLabel={settingsLabel} onPress={onSettings} style={[styles.call, { backgroundColor: c.surface2 }]} className="active:opacity-70">
          <PhIcon name="gear" size={19} color={c.title} />
        </Pressable>
      ) : null}
      {onCall ? (
        <Pressable accessibilityRole="button" accessibilityLabel={callLabel} onPress={onCall} style={[styles.call, { backgroundColor: tint ? c.surface : c.surface2 }]} className="active:opacity-70">
          <PhIcon name="phone" size={18} color={c.title} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { paddingLeft: 14, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  main: { flex: 1, minWidth: 0, minHeight: 62, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 15, lineHeight: 20 },
  faded: { opacity: 0.55 },
  subRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 1 },
  subIcon: { marginTop: 2 },
  sub: { fontSize: 13, lineHeight: 18 },
  age: { maxWidth: '34%', textAlign: 'right', flexShrink: 1, fontSize: 12.5, lineHeight: 18, fontVariant: ['tabular-nums'] },
  call: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  incidentLink: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 5 },
});
