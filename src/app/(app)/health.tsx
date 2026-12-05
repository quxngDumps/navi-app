// Activity / Health readings, compared with typical days.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { measure, type MeasureKind } from '@/commands/flows';
import { jobKey, runJob, useJob } from '@/commands/jobs';
import { commandErrorText } from '@/commands/useCommand';
import { GroupCard, IconBubble, Row, Screen, Segmented, StatusLine, type IconName } from '@/components/parts';
import { DeviceLoadState, QueryRecovery } from '@/components/QueryRecovery';
import { RadarUnavailable } from '@/components/RadarUnavailable';
import { SafetyCard, SafetyScreen, SafetySegmented, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { StepsChart } from '@/components/StepsChart';
import { toast } from '@/components/Toast';
import { Button, Card, Txt, type Tone } from '@/components/ui';
import { SafetyWorkerSwitcher, WearerHeader } from '@/components/WearerHeader';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { isSafetyVariant } from '@/config/variant';
import { qk, useDevices, useHealth, useStepsDaily } from '@/hooks/queries';
import { currentLang } from '@/i18n';
import { dayKey } from '@/lib/days';
import { isEview, isRadar } from '@/lib/family';
import { ago } from '@/lib/format';
import { stepWindow, typicalSteps } from '@/lib/steps';
import { useApi } from '@/session/session';
import { useSelectedWatch } from '@/state/selection';
import { useTheme } from '@/theme';

type Range = 'today' | 'week' | 'month';

function HealthScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const safety = isSafetyVariant();
  const policy = getFeaturePolicy();
  const devices = useDevices();
  const current = useSelectedWatch(devices.data);
  const [range, setRange] = useState<Range>('today');
  const steps = useStepsDaily(current?.id, range === 'month' ? 30 : 15);
  const health = useHealth(current?.id);
  const eview = isEview(current);
  const fmt = (n: number) => n.toLocaleString(currentLang() === 'vi' ? 'vi-VN' : 'en-GB');

  const safetyHeader = (
    <SafetyStackHeader
      title={t('health_title')}
      right={<SafetyWorkerSwitcher devices={devices.data} current={current} />}
    />
  );
  const header = <WearerHeader title={t('health_title')} current={current} devices={devices.data} back />;

  if (!current) {
    if (safety) {
      return (
        <SafetyScreen header={safetyHeader}>
          <DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} />
        </SafetyScreen>
      );
    }
    return <Screen header={header}><DeviceLoadState error={devices.error} loading={devices.isLoading} retry={() => void devices.refetch()} busy={devices.isFetching} /></Screen>;
  }

  const id = current.id;
  const daily = steps.data ?? [];
  const days = stepWindow(daily, new Date(), range === 'month' ? 30 : 7);
  const today = dayKey(new Date());
  const typical = typicalSteps(daily, today);
  const todaySteps = current.steps ?? daily.find(day => day.day === today)?.steps ?? null;
  const values = days.map(day => day.steps).filter((n): n is number => n !== null);
  const shown = range === 'today' ? todaySteps : values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;

  const rows = health.data ?? [];
  const hr = rows.find(h => h.kind === 'bphrt' && (h.v1 || h.v3));
  const temp = rows.find(h => h.kind !== 'bphrt' && h.kind !== 'spo2' && h.v1);
  const spo2 = rows.find(h => h.kind === 'spo2' && h.v1);
  const hrValue = hr ? (hr.v1 ? `${hr.v1}/${hr.v2 ?? 0} mmHg, ${hr.v3 ?? 0} ${t('bpm')}` : `${hr.v3 ?? 0} ${t('bpm')}`) : null;
  const hrAge = hr ? ago(t, hr.ts) : t('no_reading');
  const tempValue = temp ? `${temp.v1} °C` : null;
  const tempAge = temp ? ago(t, temp.ts) : t('no_reading');
  const spo2Row = spo2 ? <Reading first={eview && !hr} icon="water-percent" tone="info" title={t('measure_spo2')} value={`${spo2.v1}%`} age={ago(t, spo2.ts)} /> : null;

  if (safety) {
    return (
      <SafetyScreen
        header={safetyHeader}
        refreshing={steps.isRefetching || health.isRefetching}
        onRefresh={() => {
          void steps.refetch();
          void health.refetch();
        }}
      >
        <QueryRecovery error={devices.error || steps.error || health.error} retry={() => { void devices.refetch(); void steps.refetch(); void health.refetch(); }} busy={devices.isFetching || steps.isFetching || health.isFetching} />
        <SafetySegmented<Range>
          label={t('range')}
          value={range}
          onChange={setRange}
          options={[
            { value: 'today', label: t('today') },
            { value: 'week', label: t('week') },
            { value: 'month', label: t('month') },
          ]}
        />

        <SafetyCard padding={16} style={styles.safetyCard}>
          <View style={styles.head}>
            <SafetySymbolBox icon="walk" tone="ok" size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt variant="h1" style={[styles.numerals, { color: c.title }]}>{shown === null ? '–' : fmt(shown)}</Txt>
              <Txt variant="caption" muted>
                {range === 'today' ? t('steps_unit') : t('steps_avg')}
              </Txt>
            </View>
          </View>
          <View style={[styles.typicalBar, { backgroundColor: c.surface2 }]}>
            <Txt variant="caption" style={{ color: c.text2 }}>
              {typical === null ? t('steps_typical_missing') : t('steps_typical', { n: fmt(typical) })}
            </Txt>
          </View>
          {range !== 'today' ? <StepsChart values={days.map(d => d.steps)} labels={days.map(d => d.day)} typical={typical} format={fmt} /> : null}
        </SafetyCard>
      </SafetyScreen>
    );
  }

  return (
    <Screen
      refreshing={steps.isRefetching || health.isRefetching}
      onRefresh={() => {
        void steps.refetch();
        void health.refetch();
      }}
      header={header}
    >
      <QueryRecovery error={devices.error || steps.error || health.error} retry={() => { void devices.refetch(); void steps.refetch(); void health.refetch(); }} busy={devices.isFetching || steps.isFetching || health.isFetching} />
      <Segmented<Range>
        label={t('range')}
        value={range}
        onChange={setRange}
        options={[
          { value: 'today', label: t('today') },
          { value: 'week', label: t('week') },
          { value: 'month', label: t('month') },
        ]}
      />

      <Card style={{ gap: 16 }}>
        <View style={styles.head}>
          <IconBubble name="run" tone="safe" size={52} />
          <View style={{ flex: 1 }}>
            <Txt variant="h1">{shown === null ? '–' : fmt(shown)}</Txt>
            <Txt variant="caption" muted>
              {range === 'today' ? t('steps_unit') : t('steps_avg')}
            </Txt>
          </View>
        </View>
        <Txt muted>{typical === null ? t('steps_typical_missing') : t('steps_typical', { n: fmt(typical) })}</Txt>
        {range !== 'today' ? <StepsChart values={days.map(d => d.steps)} labels={days.map(d => d.day)} typical={typical} format={fmt} /> : null}
      </Card>

      {!policy.showVitalsMeasurements ? null : eview ? (
        hr || spo2 ? (
          <GroupCard title={t('measurements')}>
            {hr ? <Reading first icon="heart-pulse" tone="danger" title={t('measure_hr')} value={hrValue} age={hrAge} /> : null}
            {spo2Row}
          </GroupCard>
        ) : null
      ) : (
      <GroupCard title={t('measurements')}>
        <MeasureRow
          first
          device={id}
          kind="heart"
          icon="heart-pulse"
          tone="danger"
          title={t('measure_hr')}
          value={hrValue}
          age={hrAge}
        />
        <MeasureRow
          device={id}
          kind="temp"
          icon="thermometer"
          tone="warn"
          title={t('measure_temp')}
          value={tempValue}
          age={tempAge}
        />
        {spo2Row}
      </GroupCard>
      )}
    </Screen>
  );
}

function ReadingText({ title, value, age, status }: { title: string; value: string | null; age: string; status?: { text: string; tone: 'busy' | 'ok' | 'warn' } | null }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt variant="caption" muted>{title}</Txt>
      <Txt weight="semibold" style={styles.value}>{value ?? '–'}</Txt>
      {status ? <StatusLine text={status.text} tone={status.tone} /> : <Txt variant="caption" muted>{age}</Txt>}
    </View>
  );
}

function Reading({ icon, tone, title, value, age, first }: { icon: IconName; tone: Tone; title: string; value: string | null; age: string; first?: boolean }) {
  return (
    <Row first={first}>
      <IconBubble name={icon} tone={tone} />
      <ReadingText title={title} value={value} age={age} />
    </Row>
  );
}

function MeasureRow({ device, kind, icon, tone, title, value, age, first }: { device: string; kind: MeasureKind; icon: IconName; tone: Tone; title: string; value: string | null; age: string; first?: boolean }) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const key = jobKey(device, `measure_${kind}`);
  const job = useJob(key);

  const start = () =>
    runJob(key, () => measure(api, device, kind), { keepMs: 15_000, onDone: () => void qc.invalidateQueries({ queryKey: qk.health(device) }) }).catch(e =>
      e instanceof Error && e.message === 'busy' ? undefined : toast(commandErrorText(t, e), true),
    );

  const status =
    job?.state === 'running'
      ? { text: t('measure_wait'), tone: 'busy' as const }
      : job?.state === 'done'
        ? job.result === 'result'
          ? { text: t('measure_ok'), tone: 'ok' as const }
          : { text: t('measure_none'), tone: 'warn' as const }
        : null;

  return (
    <Row first={first}>
      <IconBubble name={icon} tone={tone} />
      <ReadingText title={title} value={value} age={age} status={status} />
      <Button small label={t('measure')} onPress={() => void start()} busy={job?.state === 'running'} />
    </Row>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  numerals: { fontVariant: ['tabular-nums'] },
  safetyCard: { gap: 14 },
  typicalBar: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderCurve: 'continuous' },
  value: { fontSize: 18, lineHeight: 24, fontVariant: ['tabular-nums'] },
});

export default function Health() {
  const { t } = useTranslation();
  const devices = useDevices();
  const current = useSelectedWatch(devices.data);
  if (current && isRadar(current)) return <RadarUnavailable title={t('health_title')} current={current} devices={devices.data} />;
  return <HealthScreen />;
}
