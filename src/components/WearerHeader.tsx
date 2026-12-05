import { BottomSheetFlashList } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Device } from '@/api/schemas';
import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { PhIcon } from '@/components/safety/PhIcon';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { isSafetyVariant } from '@/config/variant';
import { isRadar } from '@/lib/family';
import { watchName } from '@/lib/format';
import { matchesSearch } from '@/i18n/search';
import { useServerIncidents } from '@/state/serverIncidents';
import { useProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';

import { Avatar, Empty, Icon, PageTitle, TopBar } from './parts';
import { Field, Txt } from './ui';

export function SettingsButton() {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('app_settings')} onPress={() => router.push('/settings')} className="h-touch w-touch items-center justify-center">
      {isSafetyVariant() ? <PhIcon name="gear" size={24} color={c.title} /> : <Icon name="cog-outline" />}
    </Pressable>
  );
}

/** Persistent, named context on all wearer-scoped destinations. */
export function WearerHeader({ title, devices, current, back = false }: { title: string; devices?: Device[]; current: Device | null; back?: boolean }) {
  return (
    <View className="gap-2">
      {back ? <TopBar title={title} /> : <PageTitle right={<SettingsButton />}>{title}</PageTitle>}
      {current ? <WearerPicker devices={devices ?? [current]} current={current} /> : null}
    </View>
  );
}

/** Compact worker switcher pill for Safety stack headers (device settings, history, activity). */
export function SafetyWorkerSwitcher({ devices, current, onDeck = false }: { devices?: Device[]; current: Device | null; onDeck?: boolean }) {
  if (!current) return null;
  const safetyDevices = (devices ?? [current]).filter(d => !isRadar(d));
  const list = safetyDevices.length ? safetyDevices : [current];
  if (onDeck && list.length <= 1) return null;
  return <WearerPicker devices={list} current={current} pill onDeck={onDeck} />;
}

export function WearerPicker({ devices, current, compact = false, pill = false, onDeck = false }: { devices: Device[]; current: Device; compact?: boolean; pill?: boolean; onDeck?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const wearer = useWearer(current);
  const profiles = useProfiles();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const multiple = devices.length > 1;
  const server = useServerIncidents();
  const safety = isSafetyVariant();
  const found = devices.filter(d => matchesSearch(`${profiles.wearers[d.id]?.nickname ?? ''} ${profiles.wearers[d.id]?.fullName ?? ''} ${watchName(t, d)} ${d.role ?? ''} ${d.site ?? ''} ${d.team ?? ''} ${d.id}`, search));
  // Navi Safety: whoever needs a supervisor first (open incident, offline, low battery), then the rest in server order.
  const openDevices = new Set([...server.rows.values()].filter(r => r.lifecycle !== 'resolved').map(r => r.device));
  const urgency = (d: Device) => openDevices.has(d.id) ? 0 : !d.online ? 1 : d.battery !== null && d.battery < 20 ? 2 : 3;
  const matches = safety ? [...found].sort((a, b) => urgency(a) - urgency(b)) : found;
  const close = () => { setOpen(false); setSearch(''); };
  const avatarRing = useWearerRing(current);

  return (
    <>
      {pill && onDeck ? (
        <Pressable
          disabled={!multiple}
          onPress={() => setOpen(true)}
          accessibilityRole={multiple ? 'button' : undefined}
          accessibilityLabel={t('change_wearer_name', { name: wearer.name })}
          accessibilityState={{ expanded: open }}
          hitSlop={4}
          className="active:opacity-75"
          style={pickerStyles.deckPill}
        >
          <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.deckText, fontSize: 13 }}>
            {t('picker_change')}
          </Txt>
          <PhIcon name="expand" size={13} color={c.deckText} />
        </Pressable>
      ) : pill ? (
        <Pressable
          disabled={!multiple}
          onPress={() => setOpen(true)}
          accessibilityRole={multiple ? 'button' : undefined}
          accessibilityLabel={multiple ? t('change_wearer_name', { name: wearer.name }) : wearer.name}
          accessibilityState={multiple ? { expanded: open } : undefined}
          hitSlop={4}
          className="active:opacity-75"
          style={[pickerStyles.pill, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} size={22} ring={avatarRing} />
          <Txt variant="caption" weight="semibold" numberOfLines={1} style={[pickerStyles.pillName, { color: c.title }]}>
            {wearer.name}
          </Txt>
          {multiple ? <PhIcon name="expand" size={13} color={c.text2} /> : null}
        </Pressable>
      ) : (
        <Pressable
          disabled={!multiple}
          onPress={() => setOpen(true)}
          accessibilityRole={multiple ? 'button' : undefined}
          accessibilityLabel={multiple ? t('change_wearer_name', { name: wearer.name }) : wearer.name}
          accessibilityState={multiple ? { expanded: open } : undefined}
          accessibilityHint={wearer.identity}
          className={compact ? 'min-h-touch flex-row items-center gap-2' : 'min-h-[64px] flex-row items-center gap-3 rounded-card border-hairline border-line bg-surface px-3 py-2'}
        >
          {!compact ? <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} size={40} ring={avatarRing} /> : null}
          <View className="min-w-0 flex-1">
            <Txt variant={compact ? 'h3' : 'body'} weight="semibold" className={compact ? 'text-title' : 'text-title'} numberOfLines={1}>{wearer.name}</Txt>
            {!compact && wearer.identity ? <Txt variant="caption" muted numberOfLines={safety ? 2 : 1}>{wearer.identity}</Txt> : null}
          </View>
          {multiple ? (compact
            ? <Icon name="chevron-down" color={c.accent} size={22} />
            : <View className="min-h-[40px] flex-row items-center gap-1 rounded-full bg-accent-weak pl-3 pr-2"><Txt variant="caption" weight="semibold" className="text-accent">{t('picker_change')}</Txt><Icon name="unfold-more" color={c.accent} size={20} /></View>) : null}
        </Pressable>
      )}
      <AnimatedSheetModal
        visible={open}
        onClose={close}
        dismissLabel={t('cancel')}
        scrollable
        snapPoints={[devices.length >= 6 ? '60%' : '48%', '90%']}
      >
        <View className="flex-1 gap-3 px-5">
          <View className="flex-row items-center">
            <Txt variant="h3" accessibilityRole="header" className="flex-1">{t('choose_wearer')}</Txt>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('picker_close')} className="h-touch w-touch items-center justify-center"><Icon name="close" color={c.title} size={24} /></Pressable>
          </View>
          {devices.length >= (safety ? 4 : 7) ? <Field label={t('search_wearers')} value={search} onChangeText={setSearch} autoCorrect={false} /> : null}
          <View className="flex-1">
            {open ? <BottomSheetFlashList
              data={matches}
              extraData={current.id}
              keyExtractor={d => d.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
              ListEmptyComponent={<Empty text={t('search_wearers_empty')} />}
              renderItem={({ item }) => <WearerOption device={item} selected={item.id === current.id} onPress={() => { selectWatch(item.id); close(); }} />}
            /> : null}
          </View>
        </View>
      </AnimatedSheetModal>
    </>
  );
}

function WearerOption({ device, selected, onPress }: { device: Device; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const { t } = useTranslation();
  const wearer = useWearer(device);
  const ring = useWearerRing(device);
  const low = device.battery !== null && device.battery < 20;
  // One plain-words status per person, worst first: it is what a supervisor scans a list for.
  const status = ring === 'sos' ? { text: t('incident_open'), color: c.sosText, icon: 'error' as const }
    : !device.online ? { text: t('offline_short'), color: c.text2, icon: 'portable-wifi-off' as const }
    : low ? { text: t('safety_status_lowbat', { n: device.battery }), color: c.warn, icon: 'battery-alert' as const }
    : { text: t('picker_status_ok'), color: c.text2, icon: 'check-circle' as const };
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${wearer.name}, ${device.id.slice(-4)}${wearer.profile.fullName ? `, ${wearer.profile.fullName}` : ''}`} accessibilityHint={status.text}
      className="mb-1 min-h-[64px] flex-row items-center gap-3 rounded-control px-2 py-2 active:opacity-70" style={selected ? { backgroundColor: c.accentWeak } : undefined}>
      <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} ring={ring} size={44} />
      <View className="min-w-0 flex-1">
        <Txt weight="semibold" numberOfLines={1}>{wearer.name}</Txt>
        {wearer.identity ? <Txt variant="caption" muted numberOfLines={1}>{wearer.identity}</Txt> : null}
        <View className="flex-row items-center gap-1"><Icon name={status.icon} size={14} color={status.color} /><Txt variant="caption" weight="medium" style={{ color: status.color }}>{status.text}</Txt></View>
      </View>
      {selected ? <Icon name="check-circle" color={c.accent} size={24} /> : null}
    </Pressable>
  );
}

const pickerStyles = StyleSheet.create({
  pill: {
    minHeight: 44,
    maxWidth: 165,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillName: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  deckPill: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.13)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
});
