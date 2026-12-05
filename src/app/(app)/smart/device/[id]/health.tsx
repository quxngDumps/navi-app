// What the device reported about the wearer's body: heart rate, blood oxygen and steps. A reading the device never sent is not shown.
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { HealthRow } from '@/api/schemas';
import { useHealth } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { ago } from '@/lib/format';
import { useSmartDevice } from '@/smart/hooks';
import { FormBox, Group, NoData, Page, Round, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';

const heart = (h: HealthRow) => h.kind === 'bphrt' && !!h.v3;
const oxygen = (h: HealthRow) => h.kind === 'spo2' && !!h.v1;

export default function SmartHealth() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const { device } = useSmartDevice(id);
  const query = useHealth(id);
  const rows = query.data ?? [];
  const hr = rows.filter(heart).slice(0, 10);
  const o2 = rows.filter(oxygen).slice(0, 10);
  const steps = device?.steps ?? null;
  const formattedSteps = steps !== null ? steps.toLocaleString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB') : null;
  const section = (title: string, icon: 'heartRate' | 'spo2', list: HealthRow[], value: (h: HealthRow) => string) => list.length ? (
    <View style={{ gap: 8 }}>
      <T variant="titleMedium" accessibilityRole="header">{title}</T>
      <Group>
        {list.map((h, i) => (
          <Row key={h.id} minHeight={56} label={`${value(h)}, ${ago(t, h.ts)}`}>
            {i === 0 ? <Round icon={icon} size={36} iconSize={20} /> : <View style={{ width: 36 }} />}
            <T variant={i === 0 ? 'titleLarge' : 'bodyLarge'} style={{ flex: 1 }}>{value(h)}</T>
            <T variant="bodySmall" color={c.onSurfaceVariant}>{ago(t, h.ts)}</T>
          </Row>
        ))}
      </Group>
    </View>
  ) : null;
  return (
    <Page title={t('sm_health')} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <FormBox>
        {steps && formattedSteps ? (
          <Group>
            <Row minHeight={64} label={`${t('sm_stat_steps')}: ${formattedSteps}`}>
              <Round icon="motion" size={40} iconSize={22} />
              <T variant="bodyLarge" style={{ flex: 1 }}>{t('sm_stat_steps')}</T>
              <T variant="titleLarge">{formattedSteps}</T>
            </Row>
          </Group>
        ) : null}
        {section(t('sm_health_hr'), 'heartRate', hr, h => t('sm_stat_bpm', { n: h.v3 }))}
        {section(t('sm_health_spo2'), 'spo2', o2, h => `${h.v1}%`)}
        {!steps && !hr.length && !o2.length ? <NoData text={query.isLoading ? t('loading') : t('sm_health_empty')} /> : null}
      </FormBox>
    </Page>
  );
}
