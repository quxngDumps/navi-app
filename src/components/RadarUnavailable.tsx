// Screens that need a person or a position (health, history, reminders) say so for a fixed room sensor (RADAR.md).
import type { Device } from '@/api/schemas';
import { useTranslation } from 'react-i18next';

import { Screen } from '@/components/parts';
import { SafetyCard, SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyWorkerSwitcher, WearerHeader } from '@/components/WearerHeader';
import { Card, Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';

export function RadarUnavailable({ title, current, devices }: { title: string; current: Device; devices?: Device[] }) {
  const { t } = useTranslation();
  if (isSafetyVariant()) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={title} right={<SafetyWorkerSwitcher devices={devices} current={current} />} />}>
        <SafetyCard padding={16} style={{ gap: 6 }}>
          <Txt weight="semibold">{t('radar_unavailable')}</Txt>
          <Txt muted>{t('radar_unavailable_d')}</Txt>
        </SafetyCard>
      </SafetyScreen>
    );
  }
  return <Screen header={<WearerHeader title={title} current={current} devices={devices} back />}>
    <Card className="gap-2"><Txt weight="semibold">{t('radar_unavailable')}</Txt><Txt muted>{t('radar_unavailable_d')}</Txt></Card>
  </Screen>;
}
