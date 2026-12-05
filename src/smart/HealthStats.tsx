// Health readings on the device page. Only what the device has actually reported is shown; a missing reading is left
// out rather than drawn as zero.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { useHealth } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { ago } from '@/lib/format';

import type { IconName } from './icons';
import { T } from './kit';
import { SHAPE, useM3 } from './m3';
import { SmartIcon } from './SmartIcon';

export function HealthStats({ device }: { device: Device }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const rows = useHealth(device.id).data ?? [];
  const heart = rows.find(h => h.kind === 'bphrt' && h.v3);
  const oxygen = rows.find(h => h.kind === 'spo2' && h.v1);
  const locale = currentLang() === 'vi' ? 'vi-VN' : 'en-GB';
  const stats: { icon: IconName; value: string; label: string }[] = [
    ...(device.steps ? [{ icon: 'motion' as const, value: device.steps.toLocaleString(locale), label: t('sm_stat_steps') }] : []),
    ...(heart ? [{ icon: 'heartRate' as const, value: t('sm_stat_bpm', { n: heart.v3 }), label: ago(t, heart.ts) }] : []),
    ...(oxygen ? [{ icon: 'spo2' as const, value: `${oxygen.v1}%`, label: ago(t, oxygen.ts) }] : []),
  ];
  if (!stats.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {stats.map(s => (
        <View key={s.icon} accessible accessibilityLabel={`${s.value}, ${s.label}`} style={{ flex: 1, gap: 2, paddingHorizontal: 10, paddingVertical: 8, borderRadius: SHAPE.md, backgroundColor: c.surfaceContainerLow }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <SmartIcon name={s.icon} size={20} color={c.title} />
            <T variant="titleSmall" numberOfLines={1} style={{ flexShrink: 1 }}>{s.value}</T>
          </View>
          <T variant="labelMedium" color={c.onSurfaceVariant} numberOfLines={1}>{s.label}</T>
        </View>
      ))}
    </View>
  );
}
