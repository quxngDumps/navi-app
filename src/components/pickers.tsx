// Native time and date pickers: Android's dialog (imperative API), iOS's compact inline picker.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable } from 'react-native';

import { cn } from '@/lib/cn';
import { useTheme } from '@/theme';

import { Txt } from './ui';

const toDate = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
};
const toHHMM = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function TimeButton({ value, onChange, label, disabled }: { value: string; onChange: (v: string) => void; label: string; disabled?: boolean }) {
  const { isDark } = useTheme();
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={toDate(value)}
        mode="time"
        display="compact"
        themeVariant={isDark ? 'dark' : 'light'}
        disabled={disabled}
        accessibilityLabel={label}
        onValueChange={(_e, d) => onChange(toHHMM(d))}
      />
    );
  }
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={() =>
        DateTimePickerAndroid.open({ value: toDate(value), mode: 'time', is24Hour: true, onValueChange: (_e, d) => onChange(toHHMM(d)) })
      }
      className={cn('min-h-touch min-w-[92px] items-center justify-center rounded-control border border-line bg-surface2 px-3.5', disabled && 'opacity-60')}
    >
      <Txt weight="semibold" className="text-[17px]" style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Txt>
    </Pressable>
  );
}

/** Opens a date picker; `onPick` gets local midnight of the chosen day. Android: dialog; iOS: caller shows inline. */
export function pickDate(value: Date, max: Date, onPick: (d: Date) => void) {
  if (Platform.OS === 'android') {
    DateTimePickerAndroid.open({ value, mode: 'date', maximumDate: max, onValueChange: (_e, d) => onPick(d) });
    return true;
  }
  return false;
}

export function InlineDatePicker({ value, max, onPick }: { value: Date; max: Date; onPick: (d: Date) => void }) {
  const { isDark } = useTheme();
  return <DateTimePicker value={value} mode="date" display="compact" themeVariant={isDark ? 'dark' : 'light'} maximumDate={max} onValueChange={(_e, d) => onPick(d)} />;
}
