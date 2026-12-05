import { useTranslation } from 'react-i18next';

import { useSettingCommand } from '@/commands/useCommand';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { SEDENTARY_PRESETS, type WatchSettings } from '@/lib/watchSettings';

import { GroupCard, Row, Segmented, SwitchRow } from './parts';
import { Txt } from './ui';

export function ActivitySettings({ id, s, advanced = false }: { id: string; s: WatchSettings; advanced?: boolean }) {
  const { t } = useTranslation();
  const policy = getFeaturePolicy();
  const pedo = useSettingCommand(id, 'pedo', s.pedo);
  const sed = useSettingCommand(id, 'sedentary', s.sedentary);
  const minutes = sed.value?.minutes ?? 60;
  return <GroupCard title={t('activity')}>
    {advanced ? (
      <SwitchRow first icon="walk" tone="safe" label={t('pedo')} detail={t('pedo_d')} value={!!pedo.value} onChange={on => void pedo.send('pedo', { on: on ? 1 : 0 }, on)} status={pedo.status} disabled={pedo.busy} />
    ) : (
      <SwitchRow first icon="seat-passenger" tone="info" label={t('sedentary')} detail={t('sedentary_d')} value={!!sed.value?.on} onChange={on => void sed.send('sedentary', { on: on ? 1 : 0, minutes }, { on, minutes })} status={sed.status} disabled={sed.busy} />
    )}
    {advanced && policy.showSedentaryReminder ? <Row style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}><Txt weight="semibold">{t('sedentary')}</Txt><Segmented label={t('sedentary')} value={minutes} disabled={sed.busy} onChange={m => void sed.send('sedentary', { on: sed.value?.on ? 1 : 0, minutes: m }, { on: !!sed.value?.on, minutes: m })} options={[...new Set([...SEDENTARY_PRESETS, minutes])].sort((a, b) => a - b).map(m => ({ value: m, label: t('min_n', { n: m }) }))} /></Row> : null}
  </GroupCard>;
}
