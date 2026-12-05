import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Slider from '@react-native-community/slider';
import type { Device } from '@/api/schemas';
import { discardStaged, registerHub, useStaged } from '@/commands/staged';
import { useSettingCommand } from '@/commands/useCommand';
import { BluetoothModeToggle } from '@/components/BluetoothModeToggle';
import { StagedSaveBar } from '@/components/StagedSaveBar';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { ActivitySettings } from '@/components/ActivitySettings';
import { Disclosure } from '@/components/Disclosure';
import { EmergencyContacts } from '@/components/EmergencyContacts';
import { EviewSettings, EviewSettingsSync } from '@/components/EviewSettings';
import { EviewSettingsHub, RadarSettingsHub, TileSection } from '@/components/EviewSettingsHub';
import { isSafetyVariant } from '@/config/variant';
import { ItemEditSheet } from '@/components/ItemEditSheet';
import { PresetChoices } from '@/components/PresetChoices';
import { RadarSettings } from '@/components/RadarSettings';
import { Empty, GroupCard, Icon, IconBubble, ListRow, PageTitle, Row, Screen, Segmented, sliderTrackColor, StaleValue, StatusLine, SwitchRow, Avatar } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { DeviceLoadState, QueryRecovery } from '@/components/QueryRecovery';
import { SettingsButton, WearerHeader } from '@/components/WearerHeader';
import { Banner, Button, Card, Chip, Field, Txt } from '@/components/ui';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { useDevice, useDevices, useDeviceSettings, useWaitingDevices, useWatchState } from '@/hooks/queries';
import { useAccount } from '@/session/session';
import { useWatchActions } from '@/hooks/useWatchActions';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { isEview, isRadar } from '@/lib/family';
import { ago, formatTime } from '@/lib/format';
import { LOCATION_PRESETS, locationPreset } from '@/lib/presets';
import { signalOf } from '@/lib/status';
import { cleanPhone, freeSlot, isPhone, settingsFromState, UPLOAD_PRESETS, type Profile, type WatchSettings } from '@/lib/watchSettings';
import { useSelectedWatch } from '@/state/selection';
import { radius, TOUCH, useTheme } from '@/theme';

/** `root`: Navi Safety's Vận hành tab. The same page, titled for the tab, with zones and history next to the settings. */
export default function WatchSettingsScreen({ root = false }: { root?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const devices = useDevices();
  const newDevices = useWaitingDevices().data ?? [];
  const { canWrite, canConfigure } = useAccount();
  const current = useSelectedWatch(devices.data);
  // Navi Safety: this page owns the Lưu bar for the device. Changes made in the setting screens wait here; leaving with some
  // waiting asks first, and what was not saved is dropped when the page closes.
  const deviceId = current?.id ?? null;
  const waiting = useStaged(deviceId ?? undefined);
  useDiscardGuard(isSafetyVariant() && !root && waiting.length > 0);
  useEffect(() => (deviceId && !root ? registerHub(deviceId) : undefined), [deviceId, root]);
  useEffect(() => () => { if (deviceId && !root) discardStaged(deviceId); }, [deviceId, root]);
  const radar = isRadar(current);
  const eview = isEview(current) || radar; // a radar reports its own settings like EView does
  const state = useWatchState(eview ? undefined : current?.id);
  const eviewSettings = useDeviceSettings(eview && isSafetyVariant() && !root ? current?.id : undefined);
  const detail = useDevice(current?.id);
  const refresh = () => { void devices.refetch(); void detail.refetch(); if (!eview) void state.refetch(); else void eviewSettings.refetch(); };
  const header = <View className="gap-2"><WearerHeader title={root ? t('tab_care') : t(radar ? 'room_settings' : 'device_settings')} current={current} devices={devices.data} back={!root} />{current ? eview ? (isSafetyVariant() && !root ? null : <EviewSettingsSync id={current.id} online={current.online} />) : <View className="flex-row items-center gap-2"><View className="flex-1"><Txt variant="caption" muted>{state.dataUpdatedAt ? t('settings_sync_at', { time: formatTime(new Date(state.dataUpdatedAt).toISOString()) }) : t('loading')}</Txt><Txt variant="caption" muted>{t('settings_reachfar_source')}</Txt></View><Button small label={t('ev_read_again')} icon={<Icon name="refresh" size={16} color={c.title} />} busy={state.isFetching} onPress={() => void state.refetch()} /></View> : null}</View>;
  const titleOnly = <PageTitle right={<SettingsButton />}>{t('tab_care')}</PageTitle>;

  // Navi Safety Device Settings (Direction C): uncluttered header with sync freshness, accent-hairline
  // worker + hardware telemetry card + Find Device, 2x2 Protection Grid + inline SOS strip + bottom sheets.
  if (isSafetyVariant() && !root) {
    const syncSubtitle = eviewSettings.data?.ts ? t('dev_sync_ago', { ago: ago(t, eviewSettings.data.ts) }) : undefined;
    const safetyHeader = (
      <SafetyStackHeader
        title={t(radar ? 'room_settings' : 'device_settings')}
        subtitle={syncSubtitle}
        right={current && eview && !radar && canConfigure ? <BluetoothModeToggle key={`bt-${current.id}`} device={current.id} /> : undefined}
      />
    );
    if (!current) {
      return (
        <SafetyScreen header={safetyHeader}>
          <DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} />
        </SafetyScreen>
      );
    }
    const id = current.id;
    const imei = radar ? null : eview ? current.id : detail.data?.imei ?? current.imei ?? null;
    return (
      <SafetyScreen
        header={safetyHeader}
        refreshing={detail.isRefetching || state.isRefetching || eviewSettings.isRefetching}
        onRefresh={refresh}
        footer={<StagedSaveBar device={id} online={current.online} noBottomSpacer />}
      >
        <SafetyHardwareCard device={detail.data ?? current} imei={imei} eview={eview} radar={radar} />
        {!current.online && !radar ? <Banner text={t(eview ? 'q_note' : 'watch_offline_note')} /> : null}
        <QueryRecovery error={devices.error || detail.error || (!eview && state.error)} retry={refresh} busy={detail.isFetching || state.isFetching} />
        {radar ? <RadarSettingsHub key={id} id={id} online={current.online} /> : eview ? <EviewSettingsHub key={id} id={id} online={current.online} /> : <Banner text={t('safety_no_settings')} />}
      </SafetyScreen>
    );
  }

  // Navi Safety's Vận hành tab is the team's tools only, and every row fits the first screen: no scrolling, no hidden state.
  // One worker's device settings live behind that worker (profile, then "Cài đặt thiết bị").
  if (root && isSafetyVariant()) {
    return <Screen header={titleOnly} refreshing={devices.isRefetching} onRefresh={() => void devices.refetch()}>
      <GroupCard title={t('dev_sec_team')}>
        <ListRow first icon="groups" label={t('dev_tile_team')} onPress={() => router.push('/team')} />
        <ListRow icon="fence" label={t('dev_tile_zones')} onPress={() => router.push('/zones')} />
        <ListRow icon="history" label={t('dev_tile_history')} onPress={() => router.push('/history')} />
        <ListRow icon="directions-walk" label={t('dev_tile_health')} onPress={() => router.push('/health')} />
        {canWrite ? <ListRow icon="account" label={t('new_devices_title')} value={newDevices.length ? String(newDevices.length) : undefined} onPress={() => router.push('/new-devices')} /> : null}
      </GroupCard>
    </Screen>;
  }
  if (!current) return <Screen header={header}><DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} /></Screen>;
  const s = settingsFromState(state.data), id = current.id;
  const policy = getFeaturePolicy();
  const extra = root ? <TileSection title="dev_sec_work" tiles={[
    { key: 'zones', icon: 'fence', label: 'dev_tile_zones', onPress: () => router.push('/zones') },
    { key: 'history', icon: 'history', label: 'dev_tile_history', onPress: () => router.push('/history') },
  ]} /> : null;
  return <Screen header={header} refreshing={detail.isRefetching || state.isRefetching} onRefresh={refresh} footer={isSafetyVariant() && !root ? <StagedSaveBar device={id} /> : undefined}>
    <DeviceCard compact={isSafetyVariant() && !root} device={detail.data ?? current} imei={radar ? null : eview ? current.id : detail.data?.imei ?? current.imei ?? null} />
    {!current.online && !radar ? <Banner text={t(eview ? 'q_note' : 'watch_offline_note')} /> : null}
    <QueryRecovery error={devices.error || detail.error || (!eview && state.error)} retry={refresh} busy={detail.isFetching || state.isFetching} />
    {radar ? (isSafetyVariant() ? <RadarSettingsHub key={id} id={id} online={current.online} extra={extra} /> : <RadarSettings key={id} id={id} online={current.online} />) : eview ? (isSafetyVariant() ? <EviewSettingsHub key={id} id={id} extra={extra} /> : <EviewSettings key={id} id={id} />) : <>
      <SafetyGroup key={id} id={id} s={s} />
      <EmergencyContacts key={`sos-${id}`} id={id} family="reachfar" ready={state.data !== undefined} contacts={(s.sos?.value ?? []).map((number, i) => ({ slot: i + 1, number, call: true, sms: false }))} />
      <LocationMode key={`location-${id}`} id={id} s={s} />
      {policy.showSedentaryReminder ? <ActivitySettings key={`activity-${id}`} id={id} s={s} /> : null}
      <Disclosure title={t('advanced')}>
        <AdvancedSettings id={id} s={s} />
        <ActivitySettings id={id} s={s} advanced />
        <ContactsGroup id={id} book={s.phonebook} />
      </Disclosure>
      {extra}
    </>}
    {radar ? null : <GroupCard><FindRow id={id} /></GroupCard>}
  </Screen>;
}

function SafetyGroup({ id, s }: { id: string; s: WatchSettings }) {
  const { t } = useTranslation();
  const fall = useSettingCommand(id, 'fall', s.fall);
  const removed = useSettingCommand(id, 'remove', s.removed);
  const fallOn = !!fall.value?.on;
  const fallCall = !!fall.value?.call;
  return <GroupCard title={t('g_safety')}>
    <SwitchRow first icon="shield-alert-outline" tone="danger" label={t('fall')} detail={t('fall_d')} value={fallOn} onChange={on => void fall.send('fall', { on: on ? 1 : 0, call: fallCall ? 1 : 0 }, { on, call: fallCall })} status={fall.status} disabled={fall.busy} />
    {fallOn ? <SwitchRow icon="phone-outgoing" label={t('also_call')} value={fallCall} onChange={call => void fall.send('fall', { on: 1, call: call ? 1 : 0 }, { on: true, call })} disabled={fall.busy} /> : null}
    <SwitchRow icon="watch-export" tone="warn" label={t('removed')} detail={t('removed_d')} value={!!removed.value} onChange={on => void removed.send('remove', { on: on ? 1 : 0 }, on)} status={removed.status} disabled={removed.busy} />
  </GroupCard>;
}

function LocationMode({ id, s }: { id: string; s: WatchSettings }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand(id, 'upload', s.upload);
  return <GroupCard title={t('location_mode')}><Row first style={styles.col}>
    <PresetChoices label={t('location_mode')} value={locationPreset(cmd.value)} disabled={cmd.busy} options={LOCATION_PRESETS.map(p => ({ value: p.id, label: t(`location_preset_${p.id}`), detail: t(`location_preset_${p.id}_detail`) }))} onChange={value => { const p = LOCATION_PRESETS.find(p => p.id === value)!; void cmd.send('upload', { seconds: p.upload }, p.upload); }} />
    {cmd.value !== null && !locationPreset(cmd.value) ? <Txt muted>{t('setting_custom_short')}</Txt> : null}
    <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
  </Row></GroupCard>;
}

function AdvancedSettings({ id, s }: { id: string; s: WatchSettings }) {
  const { t } = useTranslation();
  const safe = useSettingCommand(id, 'safe_mode', s.safeMode);
  const profile = useSettingCommand<Profile>(id, 'profile', s.profile);
  const upload = useSettingCommand(id, 'upload', s.upload);
  const labels = Object.fromEntries(UPLOAD_PRESETS.map(n => [
    n,
    n < 60 ? t('every_s', { n }) : n < 3600 ? t('every_min', { n: Math.round(n / 60) }) : t('every_h', { n: Math.round(n / 3600) }),
  ]));
  return <GroupCard>
    <SwitchRow first icon="shield-check-outline" tone="safe" label={t('safe')} detail={t('safe_d')} value={!!safe.value} onChange={on => void safe.send('safe_mode', { on: on ? 1 : 0 }, on)} status={safe.status} disabled={safe.busy} />
    <Row style={styles.col}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconBubble name="volume-high" tone="info" size={36} />
        <Txt weight="semibold" style={{ flex: 1 }}>{t('sound')}</Txt>
      </View>
      <Segmented label={t('sound')} value={profile.value} disabled={profile.busy} onChange={mode => void profile.send('profile', { mode }, mode)} options={([1, 2, 3, 4] as const).map(mode => ({ value: mode, label: t(`p${mode}`) }))} />
      <StatusLine text={profile.status.text} tone={profile.status.tone} />
    </Row>
    <Row style={styles.col}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconBubble name="cloud-upload-outline" tone="info" size={36} />
        <Txt weight="semibold" style={{ flex: 1 }}>{t('upload')}</Txt>
      </View>
      <UploadSlider value={upload.value} labels={labels} disabled={upload.busy} onChange={seconds => void upload.send('upload', { seconds }, seconds)} />
      <StatusLine text={upload.status.text} tone={upload.status.tone} />
    </Row>
  </GroupCard>;
}

const SLIDER = [...UPLOAD_PRESETS].sort((a, b) => b - a); // 21600 … 55

function UploadSlider({ value, disabled, onChange, labels }: { value: number | null; disabled: boolean; onChange: (s: number) => void; labels: Record<number, string> }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const idx = value !== null && SLIDER.includes(value as (typeof SLIDER)[number]) ? SLIDER.indexOf(value as (typeof SLIDER)[number]) : null;
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? idx;
  return (
    <View>
      <Txt weight="semibold" style={{ color: c.link, textAlign: 'center' }}>
        {shown !== null ? labels[SLIDER[shown]!] : value !== null ? t('setting_custom', { n: value }) : t('unknown')}
      </Txt>
      <Slider
        minimumValue={0}
        maximumValue={SLIDER.length - 1}
        step={1}
        value={idx ?? 1}
        disabled={disabled}
        onValueChange={v => setDrag(Math.round(v))}
        onSlidingComplete={v => {
          setDrag(null);
          const i = Math.round(v);
          if (i !== idx) onChange(SLIDER[i]!);
        }}
        minimumTrackTintColor={c.link}
        maximumTrackTintColor={sliderTrackColor(c)}
        thumbTintColor={c.link}
        accessibilityLabel={t('upload')}
        style={{ height: TOUCH }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt variant="caption" muted>
          {t('battery_saving')}
        </Txt>
        <Txt variant="caption" muted>
          {t('frequent')}
        </Txt>
      </View>
    </View>
  );
}

function FindRow({ id }: { id: string }) {
  const devices = useDevices();
  const d = devices.data?.find(x => x.id === id);
  return d ? <FindRowFor device={d} /> : null;
}

// Split from FindRow so the actions hook always receives a real device and is called on every render.
function FindRowFor({ device: d }: { device: Device }) {
  const { t } = useTranslation();
  const actions = useWatchActions(d);
  return <ListRow icon="watch-vibrate" label={t('find_device')} detail={actions.ringing ? t('saving') : t('find_device_d')} onPress={() => void actions.ring()} />;
}

/** Accent-hairline worker + hardware telemetry card with inline Find Device trigger. */
function SafetyHardwareCard({ device, imei, eview, radar }: { device: Device; imei: string | null; eview: boolean; radar: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const detail = useDevice(device.id);
  const wearer = useWearer(device);
  const ring = useWearerRing(device);
  const actions = useWatchActions(device);
  const signal = signalOf(detail.data);
  const low = device.battery !== null && device.battery < 20;
  const metaLine = [device.role, device.site].filter(Boolean).join(', ');
  const signalColor = !device.online || signal === 'unknown' ? c.text2 : signal === 'weak' ? c.warn : c.ok;
  const signalLabel = !device.online ? t('offline_short') : signal !== 'unknown' || !eview ? `4G ${t(`signal_${signal}`)}` : t('online_short');

  return (
    <View style={[styles.hwCard, { backgroundColor: c.surface, borderColor: c.accent }]}>
      <View style={styles.hwTop}>
        <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} size={40} ring={ring} />
        <View style={styles.hwIdentity}>
          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 16, lineHeight: 21 }}>
            {wearer.name}
          </Txt>
          {metaLine ? (
            <Txt variant="caption" numberOfLines={1} style={{ color: c.text2, fontSize: 12.5, lineHeight: 17 }}>
              {metaLine}
            </Txt>
          ) : null}
        </View>
      </View>

      <View style={[styles.hwBottom, { borderTopColor: c.border }]}>
        <View style={styles.hwTelemetry}>
          <View style={styles.hwStatRow}>
            <View style={styles.hwStatItem}>
              <PhIcon name={device.online ? 'wifi' : 'offline'} size={15} color={signalColor} />
              <Txt variant="caption" weight="semibold" style={{ color: device.online ? c.title : c.text2, fontSize: 13 }}>
                {signalLabel}
              </Txt>
            </View>
            {!radar ? (
              <View style={styles.hwStatItem}>
                <PhIcon name={low ? 'batteryLow' : 'batteryFull'} size={15} color={low ? c.sosText : c.text2} />
                <Txt variant="caption" weight="semibold" style={[styles.numerals, { color: low ? c.sosText : c.title, fontSize: 13 }]}>
                  {t('battery')} {device.battery === null ? '–' : `${device.battery}%`}
                </Txt>
              </View>
            ) : null}
          </View>
          <View style={styles.hwIdRow}>
            {device.model ? (
              <Txt variant="caption" muted style={{ fontSize: 12 }}>
                {device.model}
              </Txt>
            ) : null}
            {imei ? (
              <Txt variant="caption" muted numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.numerals, { fontSize: 12 }]}>
                IMEI: {imei}
              </Txt>
            ) : null}
          </View>
        </View>

        {!radar ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('find_device')}
            onPress={() => void actions.ring()}
            disabled={actions.ringing}
            className="active:opacity-75"
            style={[styles.hwRingBtn, { backgroundColor: c.accentWeak }]}
          >
            <PhIcon name="watch" size={15} color={c.title} />
            <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 12.5 }}>
              {actions.ringing ? t('saving') : t('find_device')}
            </Txt>
          </Pressable>
        ) : null}
      </View>

      {eview || radar ? <EviewSettingsSync id={device.id} online={device.online} /> : null}
    </View>
  );
}

/** The design's device card: watch, name, IMEI, battery and signal. */
function DeviceCard({ device, imei, compact = false }: { device: Device; imei: string | null; compact?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const wearer = useWearer(device);
  const detail = useDevice(device.id);
  const signal = signalOf(detail.data);
  const eview = isEview(device);
  const radar = isRadar(device);
  const low = device.battery !== null && device.battery < 20;
  // Navi Safety: one short card. The worker is already named by the picker above, so it is the device (model and the whole IMEI on
  // one line), its battery, signal and connection, and when its settings were last read.
  if (compact) {
    return (
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[styles.deviceIconBox, { backgroundColor: c.accentWeak }]}>
            <PhIcon name={radar ? 'warning' : 'watch'} size={22} color={c.title} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt weight="semibold" numberOfLines={1}>{device.model ?? (radar ? 'AeroSense' : t('title'))}</Txt>
            {imei ? <Txt variant="caption" muted numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>IMEI: {imei}</Txt> : null}
          </View>
          <Chip icon={<PhIcon name={device.online ? 'wifi' : 'offline'} size={14} color={device.online ? c.safe : c.text2} />} label={device.online ? t('online_short') : t('offline_short')} tone={device.online ? 'safe' : 'neutral'} />
        </View>
        {radar ? null : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <PhIcon name={low ? 'batteryLow' : 'batteryFull'} size={17} color={low ? c.sosText : c.ok} />
              <StaleValue value={`${t('battery')} ${device.battery === null ? '–' : `${device.battery}%`}`} ts={device.last_seen} online={device.online} />
            </View>
            {signal !== 'unknown' || !eview ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <PhIcon name={!device.online || signal === 'unknown' ? 'offline' : 'wifi'} size={17} color={!device.online || signal === 'unknown' ? c.text2 : signal === 'weak' ? c.warn : c.ok} />
                <StaleValue value={`4G ${t(`signal_${signal}`)}`} ts={detail.data?.last_report?.ts ?? device.last_seen} online={device.online} />
              </View>
            ) : null}
          </View>
        )}
        {eview || radar ? <EviewSettingsSync id={device.id} online={device.online} /> : null}
      </Card>
    );
  }
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
      <IconBubble name={radar ? 'motion-sensor' : eview ? 'necklace' : 'watch-variant'} tone="info" size={72} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="h3" style={{ fontSize: 20 }}>
          {device.name ?? wearer.name}
        </Txt>
        {(eview || radar) && (device.model || radar) ? (
          <Txt variant="caption" muted>
            {device.model ?? 'AeroSense'}{radar && device.firmware ? `, ${device.firmware}` : ''}
          </Txt>
        ) : null}
        {imei ? (
          <Txt variant="caption" muted>
            IMEI: {imei}
          </Txt>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {radar ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name={low ? 'battery-alert-variant-outline' : 'battery-outline'} size={18} color={low ? c.sosText : c.ok} />
              <StaleValue value={`${t('battery')} ${device.battery === null ? '–' : `${device.battery}%`}`} ts={device.last_seen} online={device.online} />
            </View>
          )}
          {!radar && (signal !== 'unknown' || !eview) ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="signal-cellular-outline" size={18} color={!device.online || signal === 'unknown' ? c.text2 : signal === 'weak' ? c.warn : c.ok} />
              <StaleValue value={`4G ${t(`signal_${signal}`)}`} ts={detail.data?.last_report?.ts ?? device.last_seen} online={device.online} />
            </View>
          ) : null}
          <Chip icon={<Icon name={device.online ? 'access-point' : 'access-point-off'} size={14} color={device.online ? c.safe : c.text2} />} label={device.online ? t('online_short') : t('offline_short')} tone={device.online ? 'safe' : 'neutral'} />
        </View>
      </View>
    </Card>
  );
}

// ---- Danh bạ ----
const NAME_OK = /^[^,[\]*]{1,16}$/;

function ContactsGroup({ id, book }: { id: string; book: WatchSettings['phonebook'] }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const cmd = useSettingCommand(id, 'phonebook');
  const [edit, setEdit] = useState<{ slot: number; name: string; number: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!edit) return;
    const name = edit.name.trim(), number = cleanPhone(edit.number);
    if (!NAME_OK.test(name)) { setError(t('name_err')); return; }
    if (!isPhone(number)) { setError(t('phone_err')); return; }
    const result = await cmd.send('phonebook_set', { slot: edit.slot, name, number });
    if (result === 'ok' || result === 'wait') setEdit(null);
  };

  const remove = (slot: number, who: string) =>
    Alert.alert(t('del'), t('del_confirm', { name: who }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('del'), style: 'destructive', onPress: () => void cmd.send('phonebook_del', { slot }) },
    ]);

  return (
    <GroupCard title={t('g_contacts')} note={t('contacts_d')}>
      {book.length ? (
        book.map((c, i) => (
          <Row key={c.slot} first={i === 0}>
            <IconBubble name="account-outline" tone="info" size={36} />
            <View style={{ flex: 1 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('phonebook_edit', { name: c.name })} onPress={() => { setError(null); setEdit(c); }} className="min-h-touch justify-center"><Txt weight="semibold">{c.name}</Txt></Pressable>
              <Txt muted style={{ fontSize: 14 }}>
                {c.number}
              </Txt>
            </View>
            <Button small label={t('del')} variant="ghost" onPress={() => remove(c.slot, c.name)} disabled={cmd.busy} />
          </Row>
        ))
      ) : (
        <Empty text={t('book_empty')} />
      )}
      <Row><Button small label={t('add')} icon={<Icon name="plus" size={16} color={c.accent} />} disabled={cmd.busy || book.length >= 10} onPress={() => { const slot = freeSlot(book); if (slot) { setError(null); setEdit({ slot, name: '', number: '' }); } }} /><StatusLine text={cmd.status.text} tone={cmd.status.tone} /></Row>
      {edit ? <ItemEditSheet title={t('g_contacts')} error={error} busy={cmd.busy} onClose={() => setEdit(null)} onSave={() => void save()}>
        <Field label={t('name')} editable={!cmd.busy} value={edit.name} onChangeText={name => setEdit({ ...edit, name })} maxLength={16} />
        <Field label={t('phone')} editable={!cmd.busy} value={edit.number} onChangeText={number => setEdit({ ...edit, number })} keyboardType="phone-pad" maxLength={20} />
      </ItemEditSheet> : null}
    </GroupCard>
  );
}

const styles = StyleSheet.create({
  col: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  numerals: { fontVariant: ['tabular-nums'] },
  hwCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    gap: 12,
  },
  hwTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  hwIdentity: { flex: 1, minWidth: 0, gap: 2 },
  hwBottom: {
    paddingTop: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  hwTelemetry: { flex: 1, minWidth: 165, gap: 4 },
  hwStatRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  hwStatItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  hwIdRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  hwRingBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  deviceIconBox: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  alarmLine: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { minWidth: 44, minHeight: TOUCH - 4, paddingHorizontal: 8, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
