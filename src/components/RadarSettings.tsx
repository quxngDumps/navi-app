// Cài đặt cho cảm biến phòng AeroSense (RADAR.md). Like EView, the radar reports its own settings: a change shows
// "Đã lưu" only after the radar accepted it and the server read it back. Commands are never queued, so an offline
// radar refuses them. Install height, range and restart are set-up-once and live under Nâng cao.
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useSettingCommand } from '@/commands/useCommand';
import { Disclosure } from '@/components/Disclosure';
import { NumberSlider, withCurrent } from '@/components/EviewSettings';
import { GroupCard, Row, Segmented, StatusLine, SwitchRow } from '@/components/parts';
import { PresetChoices } from '@/components/PresetChoices';
import { HoldToConfirm } from '@/components/HoldToConfirm';
import { Banner, Txt } from '@/components/ui';
import { useDeviceSettings } from '@/hooks/queries';
import { errorMessage } from '@/lib/format';
import { type Known } from '@/lib/watchSettings';

const BUFFER_SECONDS = [30, 60, 120, 300] as const;

/** Fall mode on the radar: 0 = high sensitivity, 1 = fewer false alerts. */
const FALL_MODES = [{ id: 'sensitive', value: 0 }, { id: 'quiet', value: 1 }] as const;

export function RadarSettings({ id, online }: { id: string; online: boolean }) {
  const { t } = useTranslation();
  const q = useDeviceSettings(id);
  const s = q.data;
  const g = s?.radar;
  const known = <V,>(v: V): Known<V> | undefined => (s ? { value: v, ts: s.ts, source: 'device' } : undefined);
  return <>
    {q.error ? <Banner tone="bad" text={t('load_err', { e: errorMessage(t, q.error) })} /> : null}
    {!online ? <Banner text={t('radar_offline_note')} /> : null}
    {s && !g ? <Banner text={t('radar_not_read')} /> : null}
    {g ? <>
      <FallModeGroup id={id} k={known(g.fall_mode)} />
      <BufferGroup id={id} k={known(g.fall_timer)} />
      <MountGroup id={id} height={known(g.install_height)} range={known(g.work_range)} />
      <Disclosure title={t('advanced')}>
        <GroupCard>
          <HeatmapRow id={id} k={known(g.heatmap_enable)} first />
        </GroupCard>
        <RestartGroup id={id} />
      </Disclosure>
    </> : null}
  </>;
}

function FallModeGroup({ id, k }: { id: string; k: Known<number | null> | undefined }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<number | null>(id, 'set_fall_mode', k, 'radar');
  const current = FALL_MODES.find(m => m.value === cmd.value)?.id ?? null;
  return <GroupCard title={t('radar_fall_mode')}><Row first style={styles.col}>
    <PresetChoices label={t('radar_fall_mode')} value={current} disabled={cmd.busy} options={FALL_MODES.map(m => ({ value: m.id, label: t(`fall_preset_${m.id}`), detail: t(`fall_preset_${m.id}_detail`) }))} onChange={value => { const m = FALL_MODES.find(x => x.id === value)!; void cmd.send('set_fall_mode', { value: m.value }, m.value); }} />
    <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
  </Row></GroupCard>;
}

function BufferGroup({ id, k }: { id: string; k: Known<number | null> | undefined }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<number | null>(id, 'set_fall_timer', k, 'radar');
  return <GroupCard title={t('radar_buffer')} note={t('radar_buffer_d')}><Row first style={styles.col}>
    <Segmented<number> label={t('radar_buffer')} value={cmd.value} disabled={cmd.busy} onChange={value => void cmd.send('set_fall_timer', { value }, value)} options={withCurrent(BUFFER_SECONDS, cmd.value).map(n => ({ value: n, label: t('radar_sec_n', { n }) }))} />
    <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
  </Row></GroupCard>;
}

function HeatmapRow({ id, k, first }: { id: string; k: Known<boolean> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<boolean>(id, 'set_heatmap_enable', k, 'radar');
  return <SwitchRow first={first} icon="grid" tone="info" label={t('radar_heatmap')} detail={t('radar_heatmap_d')} value={!!cmd.value} onChange={on => void cmd.send('set_heatmap_enable', { on }, on)} status={cmd.status} disabled={cmd.busy} />;
}

/** Installation (reference layout: two sliders with the current value on top). The server takes metres; the slider counts cm. */
function MountGroup({ id, height, range }: { id: string; height: Known<number | null> | undefined; range: Known<number | null> | undefined }) {
  const { t } = useTranslation();
  const h = useSettingCommand<number | null>(id, 'set_install_height', height, 'radar');
  const r = useSettingCommand<number | null>(id, 'set_work_range', range, 'radar');
  return <GroupCard title={t('radar_mount')} note={t('radar_mount_d')}>
    {h.value === null ? null : <NumberSlider first icon="ruler" tone="info" label={t('radar_height')} detail={t('radar_height_d')} value={Math.round(h.value * 100)} min={140} max={220} step={10} format={n => t('radar_cm_n', { n })} disabled={h.busy} onCommit={cm => void h.send('set_install_height', { meters: cm / 100 }, cm / 100)} />}
    <Row><StatusLine text={h.status.text} tone={h.status.tone} /></Row>
    {r.value === null ? null : <NumberSlider icon="arrow-expand-horizontal" tone="info" label={t('radar_range')} detail={t('radar_range_d')} value={r.value} min={1} max={7} step={1} format={n => t('radar_m_n', { n })} disabled={r.busy} onCommit={meters => void r.send('set_work_range', { meters }, meters)} />}
    <Row><StatusLine text={r.status.text} tone={r.status.tone} /></Row>
  </GroupCard>;
}

function RestartGroup({ id }: { id: string }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<null>(id, 'reboot', undefined, 'radar');
  // A restart pauses monitoring for a few seconds, so it is held, not tapped (same guard as closing an incident).
  return <GroupCard><Row first style={styles.col}>
    <Txt weight="semibold">{t('radar_restart')}</Txt>
    <Txt variant="caption" muted>{t('radar_restart_confirm')}</Txt>
    <HoldToConfirm tone="danger" label={t('radar_restart')} disabled={cmd.busy} onConfirm={() => void cmd.send('reboot', {})} />
    <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
  </Row></GroupCard>;
}

export type RadarKey = 'fall_mode' | 'buffer' | 'mount' | 'heatmap' | 'restart';

/** One radar setting on its own screen (Navi Safety tiles). Same rows and read-back as the long page. */
export function RadarSettingForm({ id, settingKey, online }: { id: string; settingKey: RadarKey; online: boolean }) {
  const { t } = useTranslation();
  const s = useDeviceSettings(id).data;
  const g = s?.radar;
  const known = <V,>(v: V): Known<V> | undefined => (s ? { value: v, ts: s.ts, source: 'device' } : undefined);
  if (!g) return <Banner text={t('radar_not_read')} />;
  return <>
    {!online ? <Banner text={t('radar_offline_note')} /> : null}
    {settingKey === 'fall_mode' ? <FallModeGroup id={id} k={known(g.fall_mode)} /> : null}
    {settingKey === 'buffer' ? <BufferGroup id={id} k={known(g.fall_timer)} /> : null}
    {settingKey === 'mount' ? <MountGroup id={id} height={known(g.install_height)} range={known(g.work_range)} /> : null}
    {settingKey === 'heatmap' ? <GroupCard><HeatmapRow id={id} k={known(g.heatmap_enable)} first /></GroupCard> : null}
    {settingKey === 'restart' ? <RestartGroup id={id} /> : null}
  </>;
}

const styles = StyleSheet.create({
  col: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
});
