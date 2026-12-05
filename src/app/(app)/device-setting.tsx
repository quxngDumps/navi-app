// One device setting on its own screen, opened from a row on Device settings (Navi Safety).
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { EviewSettingForm, EviewSettingsSync, type SettingKey } from '@/components/EviewSettings';
import { DeviceLoadState } from '@/components/QueryRecovery';
import { RadarSettingForm, type RadarKey } from '@/components/RadarSettings';
import { StagedSaveBar } from '@/components/StagedSaveBar';
import { Screen, TopBar } from '@/components/parts';
import { SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { Banner, Txt } from '@/components/ui';
import { discardStaged, hubIsOpen, useStaged } from '@/commands/staged';
import { isSafetyVariant } from '@/config/variant';
import { useDevices } from '@/hooks/queries';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useWearer } from '@/hooks/useWearer';
import type { StringKey } from '@/i18n';
import { isRadar } from '@/lib/family';
import { useAccount } from '@/session/session';
import { useSelectedWatch } from '@/state/selection';

const RADAR_TITLE: Record<RadarKey, StringKey> = {
  fall_mode: 'dev_tile_fall_mode', buffer: 'dev_tile_buffer', mount: 'dev_tile_mount', heatmap: 'dev_tile_heatmap', restart: 'advanced',
};
const TITLE: Record<SettingKey, StringKey> = {
  fall: 'dev_tile_fall', contacts: 'dev_tile_contacts', no_motion: 'dev_tile_no_motion', tilt: 'dev_tile_tilt',
  welfare: 'dev_tile_welfare', power: 'dev_tile_power', report: 'dev_tile_report', overspeed: 'dev_tile_overspeed',
  volume: 'dev_tile_volume', dnd: 'dev_tile_dnd', switches: 'dev_tile_switches',
};

export default function DeviceSetting() {
  const { t } = useTranslation();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { canConfigure } = useAccount();
  const devices = useDevices();
  const current = useSelectedWatch(devices.data);
  const wearer = useWearer(current ?? null);
  const deviceId = current?.id ?? null;
  // Changes wait for the Lưu bar, which every setting screen shows as well as the overall settings page, and carry over between
  // them. Only a screen opened without that page beneath it (a link) asks before leaving and drops what was not saved.
  const alone = !!deviceId && !hubIsOpen(deviceId);
  const waiting = useStaged(deviceId ?? undefined);
  useDiscardGuard(alone && waiting.length > 0);
  useEffect(() => () => { if (alone && deviceId) discardStaged(deviceId); }, [alone, deviceId]);

  // `in` also matches inherited names such as "toString"; a link with a made-up key must not open a form.
  const radarKey = key && Object.hasOwn(RADAR_TITLE, key) ? (key as RadarKey) : null;
  const settingKey = key && Object.hasOwn(TITLE, key) ? (key as SettingKey) : null;
  const titleText = radarKey ? t(RADAR_TITLE[radarKey]) : settingKey ? t(TITLE[settingKey]) : t('device_settings');

  if (isSafetyVariant()) {
    const header = <SafetyStackHeader title={titleText} subtitle={current ? wearer.name : undefined} />;
    if (!canConfigure) return <SafetyScreen header={header}><Banner text={t('settings_not_allowed')} /></SafetyScreen>;
    if (current && !settingKey && !radarKey) return <SafetyScreen header={header}><Banner text={t('dev_setting_unknown')} /></SafetyScreen>;
    if (!current) {
      return <SafetyScreen header={header}><DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} /></SafetyScreen>;
    }
    if (radarKey && !isRadar(current)) return <SafetyScreen header={header}><Txt muted>{t('safety_radar_only')}</Txt></SafetyScreen>;
    return (
      <SafetyScreen header={header} footer={<StagedSaveBar device={current.id} online={current.online} noBottomSpacer />}>
        <EviewSettingsSync id={current.id} online={current.online} />
        {radarKey ? <RadarSettingForm id={current.id} settingKey={radarKey} online={current.online} /> : <EviewSettingForm id={current.id} settingKey={settingKey!} />}
      </SafetyScreen>
    );
  }

  const header = <TopBar title={titleText} />;
  if (!canConfigure) return <Screen header={header}><Banner text={t('settings_not_allowed')} /></Screen>;
  if (current && !settingKey && !radarKey) return <Screen header={header}><Banner text={t('dev_setting_unknown')} /></Screen>;
  if (!current) return <Screen header={header}><DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} /></Screen>;
  if (radarKey && !isRadar(current)) return <Screen header={header}><Txt muted>{t('safety_radar_only')}</Txt></Screen>;
  return <Screen header={header} footer={<StagedSaveBar device={current.id} />}>
    <EviewSettingsSync id={current.id} online={current.online} />
    {radarKey ? <RadarSettingForm id={current.id} settingKey={radarKey} online={current.online} /> : <EviewSettingForm id={current.id} settingKey={settingKey!} />}
  </Screen>;
}
