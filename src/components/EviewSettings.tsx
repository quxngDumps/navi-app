// Cài đặt thiết bị for EView devices (EVIEW.md §4–7). Unlike ReachFar watches, EView devices report their own
// settings: values here are the device's, a change shows "Đã lưu" only after the device accepted it and the server
// read it back, and changes for an offline device wait in the server's queue. A group appears only when the device
// reports it (models differ).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import Slider from '@react-native-community/slider';

import type { CommandArgs, CommandName } from '@/api/client';
import type { DeviceSettings, EviewSettings as Groups, EviewSwitches, QueueDone, QueueEntry } from '@/api/schemas';
import { useSettingCommand } from '@/commands/useCommand';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { GroupCard, Icon, IconBubble, type IconName, Row, Segmented, sliderTrackColor, StatusLine, SwitchRow, TouchSwitch } from '@/components/parts';
import { TimeButton } from '@/components/pickers';
import { toast } from '@/components/Toast';
import { Banner, Button, Chip, Txt, type Tone } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { qk, useDeviceSettings } from '@/hooks/queries';
import type { StringKey } from '@/i18n';
import { ago, errorMessage, type T } from '@/lib/format';
import { type Known } from '@/lib/watchSettings';
import { useApi } from '@/session/session';
import { FALL_PRESETS, fallPreset, LOCATION_PRESETS, locationPreset } from '@/lib/presets';
import { Disclosure } from './Disclosure';
import { EmergencyContacts } from './EmergencyContacts';
import { PresetChoices } from './PresetChoices';
import { TOUCH, useTheme } from '@/theme';

type Props = { id: string };

/** The device's own value of one group, dated by when the device last reported its settings. */
const knownOf = <V,>(v: V | undefined, s: DeviceSettings | undefined): Known<V> | undefined =>
  s ? (v === undefined ? null : { value: v, ts: s.ts, source: 'device' }) : undefined;

export function EviewSettings({ id }: Props) {
  const { t } = useTranslation();
  const policy = getFeaturePolicy();
  const q = useDeviceSettings(id);
  const s = q.data;
  const g: Partial<Groups> = s?.settings ?? {};

  const showNoMotionMain = policy.promoteNoMotionManDown && !!g.no_motion;
  const showTiltMain = policy.showTiltManDown && !!g.tilt;
  const showPowerMain = policy.promotePowerTamper && !!g.power && !!g.low_battery;

  // Four states before any control: loading, never read (the device must report first, otherwise the server answers
  // 409), read but nothing reported, and ready.
  const hasGroups = Object.values(g).some(v => v !== undefined && v !== null);
  const gate = q.isPending ? 'loading' : s && !s.ts ? 'unread' : s && !hasGroups ? 'missing' : 'ready';

  return <>
    {q.error ? <Banner tone="bad" text={t('load_err', { e: errorMessage(t, q.error) })} /> : null}
    {s?.queue.length ? <QueueCard id={id} queue={s.queue} done={[]} /> : null}
    {gate === 'loading' ? <Txt muted>{t('loading')}</Txt> : null}
    {gate === 'unread' ? <Banner tone="info" text={t('ev_not_read')} /> : null}
    {gate === 'missing' ? <Txt muted>{t('safety_settings_missing')}</Txt> : null}
    {gate !== 'ready' ? null : <>

    {/* Section 1: Cài đặt chung (General Settings - SOS, Safety, Man-Down) */}
    <SettingsSectionHeader title={t('smart_general_settings')} icon="shield-check-outline" tone="safe" />

    {/* 1.1 Emergency Contacts (SOS) */}
    {g.contacts ? (
      <EmergencyContacts
        id={id}
        family="eview"
        ready={!!s?.ts}
        queuedSlots={s?.queue.filter(q => q.name === 'set_contact' || q.name === 'clear_contact').map(q => Number(q.args.slot))}
        contacts={g.contacts.map(c => ({ slot: c.slot!, number: c.number, call: c.call, sms: c.sms, name: c.name }))}
      />
    ) : null}

    {/* 1.2 Primary Safety & Man-Down Protection */}
    {g.fall || g.welfare || showNoMotionMain || showTiltMain || showPowerMain ? (
      <GroupCard title={t('g_safety')}>
        {g.fall ? <FallRow id={id} k={knownOf(g.fall, s)} first /> : null}
        {g.welfare ? <WelfareRow id={id} k={knownOf(g.welfare, s)} first={!g.fall} /> : null}
        {showNoMotionMain ? <NoMotionRow id={id} k={knownOf(g.no_motion, s)} first={!g.fall && !g.welfare} /> : null}
        {showTiltMain ? <TiltRow id={id} k={knownOf(g.tilt, s)} first={!g.fall && !g.welfare && !showNoMotionMain} /> : null}
        {showPowerMain ? (
          <PowerTamperRow id={id} power={knownOf(g.power, s)} lowBat={knownOf(g.low_battery, s)} first={!g.fall && !g.welfare && !showNoMotionMain && !showTiltMain} />
        ) : null}
      </GroupCard>
    ) : null}

    {/* Section 2: Chế độ & Tính năng mở rộng (More Settings - Location Mode & Overspeed) */}
    {g.report || (policy.showOverspeedAlert && g.overspeed) ? (
      <>
        <SettingsSectionHeader title={t('smart_more_settings')} icon="tune-variant" tone="info" />
        <ReportPreset id={id} k={knownOf(g.report, s)} overspeed={policy.showOverspeedAlert ? knownOf(g.overspeed, s) : undefined} />
      </>
    ) : null}

    {/* Section 3: Cài đặt nâng cao & Thiết bị (Advanced Settings - Fine calibration, Volume, DND, Switches) */}
    <SettingsSectionHeader title={t('smart_advanced_settings')} icon="cog-outline" tone="neutral" />
    <Disclosure title={t('advanced')}>
      {g.fall ? <FallAdvanced id={id} k={knownOf(g.fall, s)} /> : null}
      {(!policy.promoteNoMotionManDown && g.no_motion) || g.low_battery || (!policy.promotePowerTamper && g.power && g.low_battery) ? (
        <GroupCard title={t('g_safety')}>
          {!policy.promoteNoMotionManDown && g.no_motion ? <NoMotionRow id={id} k={knownOf(g.no_motion, s)} first /> : null}
          {g.low_battery ? <LowBatteryRow id={id} k={knownOf(g.low_battery, s)} first={policy.promoteNoMotionManDown || !g.no_motion} /> : null}
          {!policy.promotePowerTamper && g.power && g.low_battery ? (
            <PowerTamperRow id={id} power={knownOf(g.power, s)} lowBat={knownOf(g.low_battery, s)} first={false} showPowerOn />
          ) : null}
        </GroupCard>
      ) : null}
      {g.report ? <RawReportGroup id={id} k={knownOf(g.report, s)} /> : null}
      {g.volume ? <VolumeGroup id={id} k={knownOf(g.volume, s)} /> : null}
      {g.dnd ? <DndGroup id={id} k={knownOf(g.dnd, s)} /> : null}
      {g.switches ? <HardwareSwitchesGroup id={id} k={knownOf(g.switches, s)} gps={g.gps} /> : null}
    </Disclosure>
    </>}
  </>;
}

function SettingsSectionHeader({ title, icon, tone = 'neutral' }: { title: string; icon: IconName; tone?: Tone }) {
  const { c } = useTheme();
  return (
    <View style={styles.sectionHeaderRow}>
      <IconBubble name={icon} tone={tone} size={28} />
      <Txt weight="bold" style={[styles.sectionHeaderTitle, { color: c.title }]}>
        {title}
      </Txt>
    </View>
  );
}

// ---- "Đồng bộ từ thiết bị 2 phút trước" + Tải lại ----
// Navi Safety shows nothing here: while the screen is open and the device is online the settings are read again by
// themselves whenever they are older than AUTO_READ_MS, so nobody has to press a button to see the current values.
const AUTO_READ_MS = 90_000;
const AUTO_CHECK_MS = 30_000;

export function EviewSettingsSync({ id, online = true }: { id: string; online?: boolean }) {
  const settings = useDeviceSettings(id);
  const s = settings.data;
  const { t } = useTranslation();
  const { c } = useTheme();
  const read = useSettingCommand<null>(id, 'config_read', undefined, 'eview');
  const auto = isSafetyVariant();
  const loaded = !!s;
  const sendRead = useRef(read.send);
  const latest = useRef(s);
  useEffect(() => { sendRead.current = read.send; latest.current = s; });
  useEffect(() => {
    if (!auto || !online || !loaded) return;
    const check = () => {
      const data = latest.current;
      if (!data || data.queue.length) return;
      if (!data.ts || Date.now() - Date.parse(data.ts) > AUTO_READ_MS) void sendRead.current('config_read', {});
    };
    check();
    const timer = setInterval(check, AUTO_CHECK_MS);
    return () => clearInterval(timer);
  }, [auto, online, loaded, id]);
  if (auto) return null;
  const line = read.busy ? t('ev_reading') : s?.ts ? t('ev_read_at', { ago: ago(t, s.ts) }) : s ? t('ev_not_read') : t('loading');
  const doneText = read.status.text && !read.busy ? read.status : null;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.saveRow}>
        <View style={{ flex: 1 }}>
          <Txt weight="semibold">{line}</Txt>
          {doneText ? <StatusLine text={doneText.text} tone={doneText.tone} /> : null}
        </View>
        <Button small label={t('ev_read_again')} icon={<Icon name="refresh" size={16} color={c.title} />} busy={read.busy} onPress={() => void read.send('config_read', {})} />
      </View>
    </View>
  );
}

// ---- Thay đổi đang chờ (EVIEW.md §7) ----
export function QueueCard({ id, queue, done }: { id: string; queue: QueueEntry[]; done: QueueDone[] }) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const [cancelling, setCancelling] = useState<string | null>(null);

  const cancel = async (key: string) => {
    setCancelling(key);
    try {
      toast((await api.queueCancel(id, key)) ? t('q_cancelled') : t('q_gone'));
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      setCancelling(null);
      void qc.invalidateQueries({ queryKey: qk.settings(id) });
    }
  };

  return (
    <GroupCard title={queue.length ? t('q_title') : t('q_recent')} note={queue.length ? t('q_note') : undefined}>
      {queue.map((e, i) => (
        <Row key={e.key} first={i === 0}>
          <View style={{ flex: 1 }}>
            <Txt weight="semibold">{settingName(t, e.name)}</Txt>
            <Txt variant="caption" muted>
              {t('setting_pending')}, {t('q_set_at', { ago: ago(t, e.at) })}
            </Txt>
          </View>
          <Button small variant="danger" label={t('cancel')} busy={cancelling === e.key} onPress={() => void cancel(e.key)} />
        </Row>
      ))}
      {done.slice(0, 5).map((e, i) => (
        <Row key={`${e.key}-${e.done_at ?? i}`} first={!queue.length && i === 0}>
          <View style={{ flex: 1 }}>
            <Txt weight="semibold">{settingName(t, e.name)}</Txt>
            <Txt variant="caption" muted>
              {resultText(t, e.result)}, {ago(t, e.done_at)}
            </Txt>
          </View>
        </Row>
      ))}
    </GroupCard>
  );
}

const SETTING_NAMES: Partial<Record<CommandName, StringKey>> = {
  set_fall: 'sn_set_fall',
  set_no_motion: 'sn_set_no_motion',
  set_tilt: 'sn_set_tilt',
  set_motion: 'sn_set_motion',
  set_overspeed: 'sn_set_overspeed',
  set_low_battery: 'sn_set_low_battery',
  set_report: 'sn_set_report',
  set_volume: 'sn_set_volume',
  set_dnd: 'sn_set_dnd',
  set_switches: 'sn_set_switches',
  set_clock: 'sn_set_clock',
  set_contact: 'sn_set_contact',
  clear_contact: 'sn_clear_contact',
  set_welfare: 'sn_set_welfare',
};

const settingName = (t: T, name: string | null) => {
  const k = SETTING_NAMES[name as CommandName];
  return k ? t(k) : name ?? '';
};

function resultText(t: T, r: number | string | null) {
  if (r === 0) return t('qr_ok');
  if (typeof r === 'number') return t('qr_refused', { code: r });
  if (r === 'timeout') return t('qr_timeout');
  if (r === 'expired') return t('qr_expired');
  if (r === 'cancelled') return t('qr_cancelled');
  return String(r ?? '');
}

// ---- An toàn ----
type Fall = NonNullable<Groups['fall']>;
type Welfare = NonNullable<Groups['welfare']>;
type NoMotion = NonNullable<Groups['no_motion']>;
type Tilt = NonNullable<Groups['tilt']>;
type Overspeed = NonNullable<Groups['overspeed']>;
type LowBattery = NonNullable<Groups['low_battery']>;
type Power = NonNullable<Groups['power']>;

function WelfareRow({ id, k, first }: { id: string; k: Known<Welfare> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const cmd = useSettingCommand<Welfare>(id, 'set_welfare', k, 'eview');
  const v = cmd.value;
  const intervalMin = v?.interval_s != null ? Math.round(v.interval_s / 60) : 60;
  const warningMin = v?.warning_s != null ? Math.round(v.warning_s / 60) : 2;
  const [intervalDraft, setIntervalDraft] = useState<string | null>(null);
  const [warningDraft, setWarningDraft] = useState<string | null>(null);

  if (!v) return null;

  const send = (next: Welfare) => void cmd.send('set_welfare', welfareArgs(next), next);
  const hasWarning = v.warning_s !== undefined;
  const hasCall = v.call !== undefined;

  const commitInterval = (raw: string) => {
    setIntervalDraft(null);
    const parsed = parseInt(raw.replace(/[^0-9]/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed < 10) return;
    const clampedMin = Math.min(1440, Math.max(10, parsed));
    const interval_s = clampedMin * 60;
    let warning_s = v.warning_s;
    if (warning_s !== undefined && warning_s !== null && interval_s - warning_s < 120) {
      warning_s = Math.max(120, Math.min(600, interval_s - 120));
    }
    send({ ...v, interval_s, warning_s: warning_s ?? undefined });
  };

  const commitWarning = (raw: string) => {
    setWarningDraft(null);
    const parsed = parseInt(raw.replace(/[^0-9]/g, ''), 10);
    const maxWarnMin = Math.max(2, Math.min(10, Math.floor(((v.interval_s ?? 3600) - 120) / 60)));
    if (!Number.isFinite(parsed) || parsed < 2) return;
    const clampedMin = Math.min(maxWarnMin, Math.max(2, parsed));
    send({ ...v, warning_s: clampedMin * 60 });
  };

  return (
    <>
      <SwitchRow
        first={first}
        icon="calendar-check"
        tone="info"
        label={isSafetyVariant() ? t('welfare_on') : t('welfare_feature')}
        detail={t('welfare_feature_d')}
        value={v.on}
        onChange={on => send(welfareSwitched(v, on))}
        status={cmd.status}
        disabled={cmd.busy}
      />
      {v.on ? (
        <>
          <Row style={styles.numRow}>
            <View style={styles.numTextCol}>
              <Txt weight="semibold" style={{ color: c.title, fontSize: 15 }}>
                {t('welfare_interval')}
              </Txt>
            </View>
            <View style={[styles.numInputBox, { backgroundColor: c.surface, borderColor: c.borderStrong }]}>
              <TextInput
                value={intervalDraft ?? String(intervalMin)}
                onChangeText={setIntervalDraft}
                onEndEditing={() => commitInterval(intervalDraft ?? String(intervalMin))}
                onSubmitEditing={() => commitInterval(intervalDraft ?? String(intervalMin))}
                keyboardType="number-pad"
                returnKeyType="done"
                editable={!cmd.busy}
                accessibilityLabel={t('welfare_interval')}
                style={[styles.numInput, { color: c.title }]}
              />
              <Txt muted style={{ fontSize: 14 }}>
                {t('unit_min')}
              </Txt>
            </View>
          </Row>
          {hasWarning ? (
            <Row style={styles.numRow}>
              <View style={styles.numTextCol}>
                <Txt weight="semibold" style={{ color: c.title, fontSize: 15 }}>
                  {t('welfare_warning')}
                </Txt>
              </View>
              <View style={[styles.numInputBox, { backgroundColor: c.surface, borderColor: c.borderStrong }]}>
                <TextInput
                  value={warningDraft ?? String(warningMin)}
                  onChangeText={setWarningDraft}
                  onEndEditing={() => commitWarning(warningDraft ?? String(warningMin))}
                  onSubmitEditing={() => commitWarning(warningDraft ?? String(warningMin))}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  editable={!cmd.busy}
                  accessibilityLabel={t('welfare_warning')}
                  style={[styles.numInput, { color: c.title }]}
                />
                <Txt muted style={{ fontSize: 14 }}>
                  {t('unit_min')}
                </Txt>
              </View>
            </Row>
          ) : null}
          {hasCall ? (
            <SwitchRow
              icon="phone-outgoing"
              tone="info"
              label={t('welfare_call')}
              detail={t('welfare_call_d')}
              value={!!v.call}
              onChange={call => send({ ...v, call })}
              disabled={cmd.busy}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

// The command arguments of each alarm, shared by its own screen and by the quick switch on the overall page.
const fallArgs = (n: Fall) => ({ on: n.on, sens: n.sens ?? 5, call: n.call });
const noMotionArgs = (n: NoMotion) => ({ on: n.on, minutes: n.minutes ?? 30, call: n.call });
const tiltArgs = (n: Tilt) => ({ on: n.on, dial: n.dial, angle: n.angle ?? 45, seconds: n.seconds ?? 30 });
const overspeedArgs = (n: Overspeed) => ({ on: n.on, kmh: n.kmh ?? 80 });
const welfareArgs = (next: Welfare): CommandArgs['set_welfare'] => {
  const payload: CommandArgs['set_welfare'] = { on: next.on };
  if (next.interval_s != null) payload.interval_s = next.interval_s;
  if (next.warning_s != null) payload.warning_s = next.warning_s;
  if (next.call !== undefined) payload.call = next.call;
  return payload;
};
/** Turning welfare check-ins on never leaves a too-short interval behind. */
const welfareSwitched = (v: Welfare, on: boolean): Welfare => ({ ...v, on, interval_s: on && (!v.interval_s || v.interval_s < 600) ? 3600 : v.interval_s });
const dndArgs = (n: Dnd) => ({ on: n.on, start: n.start ?? '22:00', end: n.end ?? '06:00' });

function FallRow({ id, k, first, withCall }: { id: string; k: Known<Fall> | undefined; first?: boolean; withCall?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Fall>(id, 'set_fall', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: Fall) => void cmd.send('set_fall', fallArgs(next), next);
  return <>
    <SwitchRow first={first} icon="shield-alert-outline" tone="danger" label={t('fall')} detail={t('fall_d')} value={v.on} onChange={on => send({ ...v, on })} status={cmd.status} disabled={cmd.busy} />
    {v.on ? <Row style={styles.col}><PresetChoices label={t('fall_sens')} value={fallPreset(v.sens)} disabled={cmd.busy} onChange={value => send({ ...v, sens: FALL_PRESETS.find(p => p.id === value)!.sens })} options={FALL_PRESETS.map(p => ({ value: p.id, label: t(`fall_preset_${p.id}`), detail: t(`fall_preset_${p.id}_detail`) }))} />{v.sens !== null && !fallPreset(v.sens) ? <Txt muted>{t('setting_custom_short')}</Txt> : null}</Row> : null}
    {v.on && withCall ? <SwitchRow icon="phone-outgoing" tone="info" label={t('also_call')} value={v.call} onChange={call => send({ ...v, call })} disabled={cmd.busy} /> : null}
  </>;
}

function FallAdvanced({ id, k, slim }: { id: string; k: Known<Fall> | undefined; slim?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Fall>(id, 'set_fall', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: Fall) => void cmd.send('set_fall', fallArgs(next), next);
  if (slim) return <GroupCard><NumberSlider first icon="tune-variant" tone="info" label={t('fall_fine')} detail={t('fall_fine_d')} value={v.sens ?? 5} min={1} max={9} step={1} format={n => fallPreset(n) ? `${n}` : t('setting_custom', { n })} disabled={cmd.busy} onCommit={sens => send({ ...v, sens })} /></GroupCard>;
  return <GroupCard title={t('fall_sens')}><NumberSlider first icon="tune-variant" tone="info" label={t('fall_sens')} detail={t('fall_sens_d')} value={v.sens ?? 5} min={1} max={9} step={1} format={n => fallPreset(n) ? `${n}` : t('setting_custom', { n })} disabled={cmd.busy} onCommit={sens => send({ ...v, sens })} /><SwitchRow icon="phone-outgoing" tone="info" label={t('also_call')} value={v.call} onChange={call => send({ ...v, call })} disabled={cmd.busy} /></GroupCard>;
}

const MINUTES = [5, 15, 30, 60, 120];

function NoMotionRow({ id, k, first }: { id: string; k: Known<NoMotion> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<NoMotion>(id, 'set_no_motion', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: NoMotion) => void cmd.send('set_no_motion', noMotionArgs(next), next);
  const options = withCurrent(MINUTES, v.minutes);
  return (
    <>
      <SwitchRow first={first} icon="motion-sensor-off" tone="warn" label={t('no_motion')} detail={t('no_motion_d')} value={v.on} onChange={on => send({ ...v, on })} status={cmd.status} disabled={cmd.busy} />
      {v.on ? (
        <>
          <Row style={styles.col}>
            <Segmented<number>
              showLabel
              label={t('no_motion_after')}
              value={v.minutes}
              disabled={cmd.busy}
              onChange={minutes => send({ ...v, minutes })}
              options={options.map(m => ({ value: m, label: m >= 60 && m % 60 === 0 ? t('h_n', { n: m / 60 }) : t('minutes_n', { n: m }) }))}
            />
          </Row>
          <SwitchRow icon="phone-outgoing" tone="info" label={t('also_call_still')} value={v.call} onChange={call => send({ ...v, call })} disabled={cmd.busy} />
        </>
      ) : null}
    </>
  );
}

const TILT_ANGLES = [30, 45, 60, 75];
const TILT_SECONDS = [15, 30, 60, 120];

function TiltRow({ id, k, first }: { id: string; k: Known<Tilt> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Tilt>(id, 'set_tilt', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: Tilt) => void cmd.send('set_tilt', tiltArgs(next), next);
  return (
    <>
      <SwitchRow first={first} icon="screen-rotation" tone="warn" label={t('tilt')} detail={t('tilt_d')} value={v.on} onChange={on => send({ ...v, on })} status={cmd.status} disabled={cmd.busy} />
      {v.on ? (
        <>
          <Row style={styles.col}>
            <Txt weight="semibold">{t('tilt_angle')}</Txt>
            <Segmented<number>
              label={t('tilt_angle')}
              value={v.angle}
              disabled={cmd.busy}
              onChange={angle => send({ ...v, angle })}
              options={withCurrent(TILT_ANGLES, v.angle).map(a => ({ value: a, label: t('deg_n', { n: a }) }))}
            />
          </Row>
          <Row style={styles.col}>
            <Txt weight="semibold">{t('tilt_seconds')}</Txt>
            <Segmented<number>
              label={t('tilt_seconds')}
              value={v.seconds}
              disabled={cmd.busy}
              onChange={seconds => send({ ...v, seconds })}
              options={withCurrent(TILT_SECONDS, v.seconds).map(s => ({ value: s, label: t('seconds_n', { n: s }) }))}
            />
          </Row>
          <SwitchRow icon="phone-outgoing" tone="info" label={t('also_call_tilt')} value={v.dial} onChange={dial => send({ ...v, dial })} disabled={cmd.busy} />
        </>
      ) : null}
    </>
  );
}

function PowerTamperRow({
  id,
  power,
  lowBat,
  first,
  showPowerOn,
}: {
  id: string;
  power: Known<Power> | undefined;
  lowBat: Known<LowBattery> | undefined;
  first?: boolean;
  showPowerOn?: boolean;
}) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Power>(id, 'set_low_battery', power, 'eview');
  const v = cmd.value;
  const lb = lowBat?.value;
  if (!v || !lb) return null;
  const send = (next: Power) =>
    void cmd.send(
      'set_low_battery',
      {
        on: lb.on,
        level: lb.level ?? 20,
        alert_on: next.alert_on,
        alert_off: next.alert_off,
        sms_on: next.sms_on,
        sms_off: next.sms_off,
        voice: next.voice,
      },
      next,
    );
  return (
    <>
      <SwitchRow
        first={first}
        icon="power-plug-off"
        tone="danger"
        label={t('power_off_alert')}
        detail={t('power_off_alert_d')}
        value={v.alert_off}
        onChange={alert_off => send({ ...v, alert_off })}
        status={cmd.status}
        disabled={cmd.busy}
      />
      {showPowerOn ? (
        <SwitchRow
          icon="power-plug"
          tone="info"
          label={t('power_on_alert')}
          detail={t('power_on_alert_d')}
          value={v.alert_on}
          onChange={alert_on => send({ ...v, alert_on })}
          disabled={cmd.busy}
        />
      ) : null}
    </>
  );
}

const LEVELS = [10, 15, 20, 30, 50];

function LowBatteryPowerGroup({
  id,
  lowBat,
  power,
}: {
  id: string;
  lowBat: Known<LowBattery> | undefined;
  power: Known<Power> | undefined;
}) {
  const { t } = useTranslation();
  const cmdLb = useSettingCommand<LowBattery>(id, 'set_low_battery', lowBat, 'eview');
  const cmdPow = useSettingCommand<Power>(id, 'set_low_battery', power, 'eview');
  const lb = cmdLb.value;
  const pow = cmdPow.value;
  if (!lb) return null;

  const busy = cmdLb.busy || cmdPow.busy;
  const sendCombined = (nextLb: LowBattery, nextPow?: Power) => {
    const p = nextPow ?? pow;
    void cmdLb.send(
      'set_low_battery',
      {
        on: nextLb.on,
        level: nextLb.level ?? 20,
        ...(p
          ? {
              alert_on: p.alert_on,
              alert_off: p.alert_off,
              sms_on: p.sms_on,
              sms_off: p.sms_off,
              voice: p.voice,
            }
          : {}),
      },
      nextLb,
    );
    if (nextPow) {
      void cmdPow.send(
        'set_low_battery',
        {
          on: nextLb.on,
          level: nextLb.level ?? 20,
          alert_on: nextPow.alert_on,
          alert_off: nextPow.alert_off,
          sms_on: nextPow.sms_on,
          sms_off: nextPow.sms_off,
          voice: nextPow.voice,
        },
        nextPow,
      );
    }
  };

  return (
    <GroupCard>
      {pow ? (
        <SwitchRow
          first
          icon="power-plug"
          tone="info"
          label={t('power_on_alert')}
          value={pow.alert_on}
          onChange={alert_on => sendCombined(lb, { ...pow, alert_on })}
          disabled={busy}
        />
      ) : null}
      {pow ? (
        <SwitchRow
          icon="power-plug-off"
          tone="info"
          label={t('power_off_alert')}
          value={pow.alert_off}
          onChange={alert_off => sendCombined(lb, { ...pow, alert_off })}
          disabled={busy}
        />
      ) : null}
      <NumberSlider
        first={!pow}
        icon="battery-alert-variant-outline"
        tone="info"
        label={t('lb_threshold')}
        value={lb.level ?? 20}
        min={10}
        max={50}
        step={5}
        format={n => `${n}%`}
        disabled={busy}
        onCommit={level => sendCombined({ ...lb, level })}
      />
      <SwitchRow
        icon="battery-alert"
        tone="info"
        label={t('low_battery')}
        value={lb.on}
        onChange={on => sendCombined({ ...lb, on })}
        status={cmdLb.status}
        disabled={busy}
      />
      <NumberSlider
        icon="account-voice"
        tone="info"
        label={t('lb_voice_threshold')}
        value={15}
        min={0}
        max={100}
        step={5}
        format={() => '—'}
        disabled
        onCommit={() => {}}
      />
      {pow ? (
        <SwitchRow
          icon="volume-high"
          tone="info"
          label={t('lb_voice_prompt')}
          value={pow.voice}
          onChange={voice => sendCombined(lb, { ...pow, voice })}
          disabled={busy}
        />
      ) : null}
    </GroupCard>
  );
}

function WorkingModeGroup({ id, k }: { id: string; k: Known<Report> | undefined }) {
  const { t } = useTranslation();
  const cmdMode = useSettingCommand<Report>(id, 'set_mode', k, 'eview');
  const v = cmdMode.value;
  if (!v) return null;
  const activeMode = v.mode === 1 ? 1 : 6;
  return (
    <GroupCard title={t('wm_title')}>
      <Row first style={styles.col}>
        <Segmented<number>
          label={t('wm_title')}
          value={activeMode}
          disabled={cmdMode.busy}
          onChange={mode => void cmdMode.send('set_mode', { mode: mode as 1 | 6 }, { ...v, mode })}
          options={[
            { value: 6, label: t('wm_mode_6') },
            { value: 1, label: t('wm_mode_1') },
          ]}
        />
        <Txt variant="caption" muted>
          {activeMode === 6 ? t('wm_mode_6_d') : t('wm_mode_1_d')}
        </Txt>
        <StatusLine text={cmdMode.status.text} tone={cmdMode.status.tone} />
      </Row>
    </GroupCard>
  );
}

function LowBatteryRow({ id, k, first }: { id: string; k: Known<LowBattery> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<LowBattery>(id, 'set_low_battery', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: LowBattery) => void cmd.send('set_low_battery', { on: next.on, level: next.level ?? 20 }, next);
  return (
    <>
      <SwitchRow
        first={first}
        icon="battery-alert-variant-outline"
        tone="warn"
        label={t('low_battery')}
        detail={t('low_battery_d', { n: v.level ?? '–' })}
        value={v.on}
        onChange={on => send({ ...v, on })}
        status={cmd.status}
        disabled={cmd.busy}
      />
      {v.on ? (
        <Row style={styles.col}>
          <Segmented<number>
            label={t('low_battery')}
            value={v.level}
            disabled={cmd.busy}
            onChange={level => send({ ...v, level })}
            options={withCurrent(LEVELS, v.level).map(n => ({ value: n, label: `${n}%` }))}
          />
        </Row>
      ) : null}
    </>
  );
}

// ---- Báo cáo vị trí & Tốc độ ----
type Report = NonNullable<Groups['report']>;
const MOVING = [60, 300, 600, 1800, 3600];
const STILL = [600, 1800, 3600, 3 * 3600, 6 * 3600];
const HEARTBEAT = [180, 300, 600, 1800, 3600];
const SPEEDS = [60, 80, 100, 120];

const everyText = (t: T, s: number) => (s >= 3600 && s % 3600 === 0 ? t('every_h', { n: s / 3600 }) : s % 60 === 0 ? t('every_min', { n: s / 60 }) : t('every_s', { n: s }));

function ReportPreset({ id, k, overspeed }: { id: string; k: Known<Report> | undefined; overspeed?: Known<Overspeed> }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Report>(id, 'set_report', k, 'eview');
  const v = cmd.value;
  if (!v && !overspeed?.value) return null;
  return (
    <GroupCard title={isSafetyVariant() ? undefined : t('location_mode')}>
      {v ? (
        <Row first style={styles.col}>
          <PresetChoices label={t('location_mode')} value={locationPreset(v)} disabled={cmd.busy} onChange={value => { const p = LOCATION_PRESETS.find(p => p.id === value)!; void cmd.send('set_report', { moving_s: p.moving_s, still_s: p.still_s }, { ...v, moving_s: p.moving_s, still_s: p.still_s }); }} options={LOCATION_PRESETS.map(p => ({ value: p.id, label: t(`location_preset_${p.id}`), detail: t(`location_preset_${p.id}_detail`) }))} />
          {!locationPreset(v) ? <Txt variant="caption" muted>{isSafetyVariant() ? t('dev_report_custom_hint') : t('setting_custom_short')}</Txt> : null}
          {v.mode !== null && ![1, 2, 3, 6].includes(v.mode) ? <Txt muted>{t('report_mode_note')}</Txt> : null}
          <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
        </Row>
      ) : null}
      {overspeed?.value ? <OverspeedRow id={id} k={overspeed} first={!v} /> : null}
    </GroupCard>
  );
}

function OverspeedRow({ id, k, first }: { id: string; k: Known<Overspeed> | undefined; first?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Overspeed>(id, 'set_overspeed', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const send = (next: Overspeed) => void cmd.send('set_overspeed', overspeedArgs(next), next);
  return (
    <>
      <SwitchRow
        first={first}
        icon="speedometer"
        tone="warn"
        label={t('overspeed')}
        detail={t('overspeed_d', { n: v.kmh ?? 80 })}
        value={v.on}
        onChange={on => send({ ...v, on })}
        status={cmd.status}
        disabled={cmd.busy}
      />
      {v.on ? (
        <Row style={styles.col}>
          <Segmented<number>
            label={t('overspeed')}
            value={v.kmh}
            disabled={cmd.busy}
            onChange={kmh => send({ ...v, kmh })}
            options={withCurrent(SPEEDS, v.kmh).map(n => ({ value: n, label: t('kmh_n', { n }) }))}
          />
        </Row>
      ) : null}
    </>
  );
}

function RawReportGroup({ id, k }: { id: string; k: Known<Report> | undefined }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Report>(id, 'set_report', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const usesIntervals = v.mode === null || [1, 2, 3, 6].includes(v.mode);
  const send = (moving: number, still: number, heartbeat_s?: number) => {
    if (still < moving) return toast(t('report_err'), true);
    const hb = heartbeat_s ?? v.heartbeat_s ?? 600;
    void cmd.send(
      'set_report',
      { moving_s: moving, still_s: still, heartbeat_on: v.heartbeat_on, heartbeat_s: hb },
      { ...v, moving_s: moving, still_s: still, heartbeat_s: hb },
    );
  };
  return (
    <GroupCard title={t('g_report')}>
      {!usesIntervals ? (
        <Row first>
          <Banner text={t('report_mode_note')} />
        </Row>
      ) : null}
      {(
        [
          ['report_moving', 'moving_s', MOVING, 'walk'],
          ['report_still', 'still_s', STILL, 'sleep'],
        ] as const
      ).map(([label, field, presets, icon], i) => (
        <Row key={field} first={usesIntervals && i === 0} style={styles.col}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconBubble name={icon} tone="info" size={36} />
            <Txt weight="semibold" style={{ flex: 1 }}>{t(label)}</Txt>
          </View>
          <Segmented<number>
            label={t(label)}
            value={v[field]}
            disabled={cmd.busy}
            onChange={n => send(field === 'moving_s' ? n : v.moving_s ?? n, field === 'still_s' ? n : v.still_s ?? n)}
            options={withCurrent(presets, v[field]).map(n => ({ value: n, label: everyText(t, n) }))}
          />
        </Row>
      ))}
      {v.heartbeat_s !== null ? (
        <Row style={styles.col}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconBubble name="heart-pulse" tone="info" size={36} />
            <Txt weight="semibold" style={{ flex: 1 }}>{t('heartbeat')}</Txt>
          </View>
          <Segmented<number>
            label={t('heartbeat')}
            value={v.heartbeat_s}
            disabled={cmd.busy}
            onChange={hb => send(v.moving_s ?? 600, v.still_s ?? 3600, hb)}
            options={withCurrent(HEARTBEAT, v.heartbeat_s).map(n => ({ value: n, label: everyText(t, n) }))}
          />
        </Row>
      ) : null}
      <Row>
        <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
      </Row>
    </GroupCard>
  );
}

// ---- Âm lượng ----
type Volume = NonNullable<Groups['volume']>;

function VolumeGroup({ id, k }: { id: string; k: Known<Volume> | undefined }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Volume>(id, 'set_volume', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  // Always send all three writable channels; Voice Prompt (key 0x1C) is shown read-only to mirror Smart Locator.
  const send = (next: Volume) => void cmd.send('set_volume', { ring: next.ring ?? 100, speaker: next.speaker ?? 100, mic: next.mic ?? 10 }, next);
  return (
    <GroupCard title={isSafetyVariant() ? undefined : t('g_volume')}>
      <NumberSlider first icon="bell-ring-outline" tone="info" label={t('vol_ring')} value={v.ring ?? 100} min={0} max={100} step={5} format={n => `${n}`} disabled={cmd.busy} onCommit={ring => send({ ...v, ring })} />
      <NumberSlider icon="microphone" tone="info" label={t('vol_mic')} value={v.mic ?? 15} min={0} max={15} step={1} format={n => `${n}`} disabled={cmd.busy} onCommit={mic => send({ ...v, mic })} />
      <NumberSlider icon="volume-high" tone="info" label={t('vol_speaker')} value={v.speaker ?? 100} min={0} max={100} step={5} format={n => `${n}`} disabled={cmd.busy} onCommit={speaker => send({ ...v, speaker })} />
      <NumberSlider icon="account-voice" tone="info" label={t('vol_voice')} value={100} min={0} max={100} step={5} format={() => '—'} disabled onCommit={() => {}} />
      <Row>
        <StatusLine text={cmd.status.text} tone={cmd.status.tone} />
      </Row>
    </GroupCard>
  );
}

// ---- Không làm phiền (Unified under Advanced) ----
type Dnd = NonNullable<Groups['dnd']>;

function DndGroup({ id, k }: { id: string; k: Known<Dnd> | undefined }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<Dnd>(id, 'set_dnd', k, 'eview');
  const v = cmd.value;
  if (!v) return null;
  const start = v.start ?? '22:00';
  const end = v.end ?? '06:00';
  const send = (next: Dnd) => void cmd.send('set_dnd', dndArgs(next), next);
  return (
    <GroupCard title={isSafetyVariant() ? undefined : t('g_dnd')}>
      <SwitchRow first icon="moon-waning-crescent" tone="info" label={isSafetyVariant() ? t('dnd_on') : t('g_dnd')} detail={t('dnd_d')} value={v.on} onChange={on => send({ ...v, on })} status={cmd.status} disabled={cmd.busy} />
      {v.on ? (
        <Row style={{ ...styles.saveRow, flexWrap: 'wrap' }}>
          <Txt style={{ flex: 1 }}>{t('dnd_from')}</Txt>
          <TimeButton label={t('dnd_from')} value={start} disabled={cmd.busy} onChange={s => send({ ...v, start: s })} />
          <Txt>{t('dnd_to')}</Txt>
          <TimeButton label={t('dnd_to')} value={end} disabled={cmd.busy} onChange={e => send({ ...v, end: e })} />
        </Row>
      ) : null}
    </GroupCard>
  );
}

// ---- Tính năng phần cứng (Hardware Switches under Advanced) ----
function HardwareSwitchesGroup({ id, k, gps }: { id: string; k: Known<EviewSwitches> | undefined; gps?: boolean }) {
  const { t } = useTranslation();
  const cmd = useSettingCommand<EviewSwitches>(id, 'set_switches', k, 'eview');
  const v = cmd.value;
  if (!v) return null;

  const toggle = (field: keyof EviewSwitches, nextVal: boolean) => {
    const next = { ...v, [field]: nextVal };
    void cmd.send('set_switches', next, next);
  };

  // Mirrors Eview Smart Locator's "More Function Switch" list in vendor order.
  const items: { key: keyof EviewSwitches; label: StringKey; detail?: StringKey; icon: IconName }[] = [
    { key: 'wifi_loc', label: 'sw_wifi_loc', icon: 'wifi' },
    { key: 'home_wifi', label: 'sw_home_wifi', icon: 'home-outline' },
    { key: 'home_beacon', label: 'sw_home_beacon', icon: 'access-point' },
    { key: 'cell_loc', label: 'sw_cell_loc', icon: 'signal-cellular-3' },
    { key: 'ble_loc', label: 'sw_ble_loc', icon: 'bluetooth' },
    { key: 'ble_stay', label: 'sw_ble_stay', icon: 'bluetooth-connect' },
    { key: 'led', label: 'sw_led', detail: 'sw_led_d', icon: 'led-on' },
    { key: 'voice', label: 'sw_voice', detail: 'sw_voice_d', icon: 'account-voice' },
    { key: 'vibration', label: 'sw_vibration', detail: 'sw_vibration_d', icon: 'vibrate' },
    { key: 'sos_speaker', label: 'sw_sos_speaker', detail: 'sw_sos_speaker_d', icon: 'bullhorn-outline' },
    { key: 'side_speaker', label: 'sw_side_speaker', icon: 'volume-high' },
    { key: 'ble_always', label: 'sw_ble_always', icon: 'bluetooth-settings' },
  ];
  const supported = items.filter(item => v[item.key] !== undefined);
  if (!supported.length && gps === undefined) return null;

  return (
    <GroupCard title={isSafetyVariant() ? undefined : t('g_hw_switches')}>
      {supported.map((item, idx) => (
        <SwitchRow
          key={item.key}
          first={idx === 0}
          icon={item.icon}
          label={t(item.label)}
          detail={item.detail ? t(item.detail) : undefined}
          value={!!v[item.key]}
          onChange={on => toggle(item.key, on)}
          status={idx === 0 ? cmd.status : undefined}
          disabled={cmd.busy}
        />
      ))}
      {gps !== undefined ? (
        <Row first={supported.length === 0}>
          <IconBubble name="satellite-variant" tone="info" size={36} />
          <Txt weight="semibold" style={{ flex: 1 }}>{t('gps_chip_label')}</Txt>
          <Chip label={gps ? t('on') : t('off')} tone={gps ? 'safe' : 'neutral'} />
        </Row>
      ) : null}
    </GroupCard>
  );
}

// ---- helpers ----
/** Presets plus the device's current value when it is not one of them, sorted. */
export function withCurrent(presets: readonly number[], current: number | null) {
  return current !== null && !presets.includes(current) ? [...presets, current].sort((a, b) => a - b) : [...presets];
}

export function NumberSlider({
  label,
  detail,
  value,
  min,
  max,
  step,
  format,
  disabled,
  onCommit,
  first,
  icon,
  tone = 'info',
}: {
  label: string;
  detail?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  disabled?: boolean;
  onCommit: (n: number) => void;
  first?: boolean;
  icon?: IconName;
  tone?: Tone;
}) {
  const { c } = useTheme();
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <Row first={first} style={[styles.col, { gap: 2 }]}>
      <View style={styles.saveRow}>
        {icon ? <IconBubble name={icon} tone={tone} size={36} /> : null}
        <View style={{ flex: 1 }}>
          <Txt weight="semibold">{label}</Txt>
          {detail ? (
            <Txt muted style={{ fontSize: 14 }}>
              {detail}
            </Txt>
          ) : null}
        </View>
        <Txt weight="semibold" style={{ color: c.link }}>
          {format(drag ?? value)}
        </Txt>
      </View>
      <Slider
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value}
        disabled={disabled}
        onValueChange={n => setDrag(Math.round(n))}
        onSlidingComplete={n => {
          setDrag(null);
          const r = Math.round(n);
          if (r !== value) onCommit(r);
        }}
        minimumTrackTintColor={c.link}
        maximumTrackTintColor={sliderTrackColor(c)}
        thumbTintColor={c.link}
        accessibilityLabel={label}
        style={{ height: TOUCH }}
      />
    </Row>
  );
}

const styles = StyleSheet.create({
  col: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  numRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  numTextCol: { flex: 1, minWidth: 0 },
  numInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    height: 40,
    minWidth: 108,
  },
  numInput: {
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    minWidth: 44,
    paddingVertical: 0,
  },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  sectionHeaderTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
});

// ---- Quick switches on the overall page's tiles (Navi Safety). Same command and arguments as the alarm's own screen; the change
// waits for Lưu like any other. ----
function QuickSwitchView({ value, busy, label, onChange }: { value: boolean; busy: boolean; label: string; onChange: (on: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ marginRight: -6 }}>
      <TouchSwitch value={value} disabled={busy} onChange={onChange} label={t('tile_toggle', { name: label })} />
    </View>
  );
}
function FallQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<Fall>(id, 'set_fall', knownOf(s?.settings.fall, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => void cmd.send('set_fall', fallArgs({ ...v, on }), { ...v, on })} /> : null;
}
function NoMotionQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<NoMotion>(id, 'set_no_motion', knownOf(s?.settings.no_motion, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => void cmd.send('set_no_motion', noMotionArgs({ ...v, on }), { ...v, on })} /> : null;
}
function TiltQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<Tilt>(id, 'set_tilt', knownOf(s?.settings.tilt, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => void cmd.send('set_tilt', tiltArgs({ ...v, on }), { ...v, on })} /> : null;
}
function WelfareQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<Welfare>(id, 'set_welfare', knownOf(s?.settings.welfare, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => { const next = welfareSwitched(v, on); void cmd.send('set_welfare', welfareArgs(next), next); }} /> : null;
}
function OverspeedQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<Overspeed>(id, 'set_overspeed', knownOf(s?.settings.overspeed, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => void cmd.send('set_overspeed', overspeedArgs({ ...v, on }), { ...v, on })} /> : null;
}
function DndQuick({ id, label }: { id: string; label: string }) {
  const s = useDeviceSettings(id).data;
  const cmd = useSettingCommand<Dnd>(id, 'set_dnd', knownOf(s?.settings.dnd, s), 'eview');
  const v = cmd.value;
  return v ? <QuickSwitchView value={v.on} busy={cmd.busy} label={label} onChange={on => void cmd.send('set_dnd', dndArgs({ ...v, on }), { ...v, on })} /> : null;
}

export type QuickKind = 'fall' | 'no_motion' | 'tilt' | 'welfare' | 'overspeed' | 'dnd';
export const QUICK_KINDS: readonly string[] = ['fall', 'no_motion', 'tilt', 'welfare', 'overspeed', 'dnd'];
/** The on/off switch shown on a hub tile. */
export function QuickSwitch({ id, kind, label }: { id: string; kind: QuickKind; label: string }) {
  switch (kind) {
    case 'fall': return <FallQuick id={id} label={label} />;
    case 'no_motion': return <NoMotionQuick id={id} label={label} />;
    case 'tilt': return <TiltQuick id={id} label={label} />;
    case 'welfare': return <WelfareQuick id={id} label={label} />;
    case 'overspeed': return <OverspeedQuick id={id} label={label} />;
    case 'dnd': return <DndQuick id={id} label={label} />;
  }
}

// ---- Safety: one form per tile (the hub lists them, see EviewSettingsHub) ----
export type SettingKey = 'no_motion' | 'tilt' | 'welfare' | 'power' | 'report' | 'overspeed' | 'volume' | 'dnd' | 'switches' | 'fall' | 'contacts';

/** The single form behind a hub tile. Same rows, same send-confirm-read-back flow as the long page. */
export function EviewSettingForm({ id, settingKey }: { id: string; settingKey: SettingKey }) {
  const { t } = useTranslation();
  const s = useDeviceSettings(id).data;
  const g: Partial<Groups> = s?.settings ?? {};
  const k = <V,>(v: V | undefined) => knownOf(v, s);
  switch (settingKey) {
    case 'contacts':
      return g.contacts ? <EmergencyContacts id={id} family="eview" ready={!!s?.ts}
        queuedSlots={s?.queue.filter(q => q.name === 'set_contact' || q.name === 'clear_contact').map(q => Number(q.args.slot))}
        contacts={g.contacts.map(c => ({ slot: c.slot!, number: c.number, call: c.call, sms: c.sms, name: c.name }))} /> : null;
    case 'fall':
      return g.fall ? <><GroupCard><FallRow id={id} k={k(g.fall)} first withCall /></GroupCard><Disclosure title={t('advanced')}><FallAdvanced id={id} k={k(g.fall)} slim /></Disclosure></> : null;
    case 'no_motion':
      return g.no_motion ? <GroupCard><NoMotionRow id={id} k={k(g.no_motion)} first /></GroupCard> : null;
    case 'tilt':
      return g.tilt ? <GroupCard><TiltRow id={id} k={k(g.tilt)} first /></GroupCard> : null;
    case 'welfare':
      return g.welfare ? <GroupCard><WelfareRow id={id} k={k(g.welfare)} first /></GroupCard> : null;
    case 'power':
      return g.low_battery ? <LowBatteryPowerGroup id={id} lowBat={k(g.low_battery)} power={g.power ? k(g.power) : undefined} /> : null;
    case 'report':
      return g.report ? <>
        <WorkingModeGroup id={id} k={k(g.report)} />
        <ReportPreset id={id} k={k(g.report)} />
        {isSafetyVariant() ? <Disclosure title={t('report_custom')}><RawReportGroup id={id} k={k(g.report)} /></Disclosure> : <RawReportGroup id={id} k={k(g.report)} />}
      </> : null;
    case 'overspeed':
      return g.overspeed ? <GroupCard><OverspeedRow id={id} k={k(g.overspeed)} first /></GroupCard> : null;
    case 'volume':
      return g.volume ? <VolumeGroup id={id} k={k(g.volume)} /> : null;
    case 'dnd':
      return g.dnd ? <DndGroup id={id} k={k(g.dnd)} /> : null;
    case 'switches':
      return g.switches ? <HardwareSwitchesGroup id={id} k={k(g.switches)} gps={g.gps} /> : null;
  }
}
