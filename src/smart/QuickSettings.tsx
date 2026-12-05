// The two most-changed settings, with their current values: on the device page and at the top of Device settings.
import { router } from 'expo-router';
import { View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { useDeviceSettings, useWatchState } from '@/hooks/queries';
import { settingsFromState } from '@/lib/watchSettings';

import { useSmartFamily } from './hooks';
import type { IconName } from './icons';
import { T } from './kit';
import { SHAPE, useM3 } from './m3';
import { SmartIcon } from './SmartIcon';

export function QuickSettings({ id, large }: { id: string; large?: boolean }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const reachfar = useSmartFamily(id) === 'reachfar';
  const settings = useDeviceSettings(id).data?.settings;
  const watch = settingsFromState(useWatchState(id).data);
  const count = reachfar ? watch.sos?.value.filter(Boolean).length : settings?.contacts?.filter(x => x.number).length;
  const contacts = count === undefined ? t('sm_quick_unknown') : count === 0 ? t('sm_quick_contacts_none') : count === 1 ? t('sm_quick_contacts_one') : t('sm_quick_contacts', { n: count });
  const fall = reachfar ? (watch.fall ? { on: watch.fall.value.on, sens: undefined } : undefined) : settings?.fall;
  const fallText = !fall ? t('sm_quick_unknown') : fall.on ? (fall.sens === undefined ? t('sm_quick_on') : t('sm_quick_fall_on', { n: fall.sens ?? '?' })) : t('sm_quick_fall_off');
  const items: { key: 'contacts' | 'fall'; icon: IconName; label: string; value: string }[] = [
    { key: 'contacts', icon: 'contacts', label: t('sm_tile_contacts'), value: contacts },
    { key: 'fall', icon: 'fall', label: t('sm_tile_fall'), value: fallText },
  ];
  const fg = large ? c.onPrimary : c.title;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map(item => (
        <TouchableRipple
          key={item.key}
          borderless
          onPress={() => router.push({ pathname: '/smart/device/[id]/settings/[key]', params: { id, key: item.key } })}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}: ${item.value}`}
          style={{ flex: 1, borderRadius: SHAPE.md, backgroundColor: large ? c.primary : c.primaryContainer }}
        >
          {large ? (
            <View style={{ padding: 14, gap: 8 }}>
              <SmartIcon name={item.icon} size={26} color={fg} filled />
              <View>
                <T variant="titleMedium" color={fg}>{item.label}</T>
                <T variant="bodyMedium" color={fg}>{item.value}</T>
              </View>
            </View>
          ) : (
            <View style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
              <SmartIcon name={item.icon} size={24} color={fg} />
              <View style={{ flex: 1 }}>
                <T variant="titleSmall" color={fg}>{item.label}</T>
                <T variant="bodySmall" color={c.onSurface}>{item.value}</T>
              </View>
            </View>
          )}
        </TouchableRipple>
      ))}
    </View>
  );
}
