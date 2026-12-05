import { Pressable, StyleSheet, View } from 'react-native';

import { isSafetyVariant } from '@/config/variant';
import { PhIcon } from '@/components/safety/PhIcon';
import { Icon } from './parts';
import { Txt } from './ui';
import { useTheme } from '@/theme';

export function PresetChoices<V extends string>({ label, value, options, onChange, disabled }: { label: string; value: V | null; options: { value: V; label: string; detail: string }[]; onChange: (value: V) => void; disabled?: boolean }) {
  const { c } = useTheme();
  if (isSafetyVariant()) {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.flatList, { borderColor: c.border, backgroundColor: c.surface }]}>
        {options.map((option, idx) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => { if (!selected) onChange(option.value); }}
              className="active:opacity-80"
              style={[
                styles.flatRow,
                {
                  backgroundColor: selected ? c.accentWeak : c.surface,
                  opacity: disabled ? 0.6 : 1,
                },
              ]}
            >
              <View style={styles.text}>
                <Txt weight={selected ? 'bold' : 'semibold'} style={{ color: c.title, fontSize: 14.5 }}>
                  {option.label}
                </Txt>
                <Txt variant="caption" style={{ color: c.text2, fontSize: 12.5, lineHeight: 17 }}>
                  {option.detail}
                </Txt>
              </View>
              <View
                style={[
                  styles.checkCircle,
                  {
                    borderColor: selected ? c.accent : c.borderStrong,
                    backgroundColor: selected ? c.accent : c.surface,
                  },
                ]}
              >
                {selected ? <PhIcon name="check" size={12} color={c.onAccent} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} className="gap-1">
    {options.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ selected: value === option.value, disabled }} disabled={disabled} onPress={() => { if (option.value !== value) onChange(option.value); }} className="min-h-touch flex-row items-center gap-3 py-2">
      <Icon name={value === option.value ? 'radiobox-marked' : 'radiobox-blank'} color={c.accent} /><View className="flex-1"><Txt weight="semibold">{option.label}</Txt><Txt variant="caption" muted>{option.detail}</Txt></View>
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  flatList: {
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  flatRow: {
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
