// One tile of a device over Bluetooth.
// In prod `smart`: fall alarm, ringtone volume and server address can be changed, and verified readout tiles show view-only values.
// In `smart-fake`: all 30 tiles are unlocked over real Bluetooth so every EView setting can be tested on hardware.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  BleBeaconCard, BleContactsCard, BleContinueLocateCard, BleFindCard, BleHomeWifiCard, BleLowBatteryCard,
  BleMeasureIntervalCard, BleMotionCard, BlePhoneSwitchesCard, BleSosCard, BleTimezoneCard, BleVolumeCard, BleWelfareCard,
} from '@/smart/ble/BleEditors';
import {
  BleAlarmClockCard, BleApnCard, BleButtonsCard, BleDeviceInfoCard, BleDndCard, BleHeartbeatCard, BleMedicalIdCard,
  BleNameInSmsCard, BleOverspeedCard, BleSmsPasswordCard, BleSwitchesCard, BleSystemActionCard, BleWorkingModeCard,
} from '@/smart/ble/BleEditorsMore';
import { BLE_KEYS } from '@/smart/ble/codecs';
import {
  decodeServer, describeValue, firmwareVersion, INFO_KEYS, moduleNumber, POWER_OFF_KEY, REBOOT_KEY, RESET_RECORDS_KEY,
  SERVER_KEY, sameServer, validServer, type FallAlarm, type ServerAddress,
} from '@/smart/ble/frame';
import { useLink } from '@/smart/ble/LinkContext';
import { bleSupportFor, hasFullBle, READOUTS, renderSummary } from '@/smart/ble/readouts';
import { backupFor, ourServer, vendorServer } from '@/smart/ble/setup';
import type { CommandOutcome, Outcome } from '@/smart/ble/useBleLink';
import { FormBox, Group, InputRow, LinkText, NoteText, Page, Row, SaveButton, SliderRow, SwitchRow, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { tileByKey, type TileKey } from '@/smart/tiles';

const plain = (v: number) => `${v}`;
const percent = (v: number) => `${v}%`;

/** Exact BLE config keys needed per tile so each tile reads only its own 1-4 keys on demand. */
const TILE_BLE_KEYS: Partial<Record<TileKey, readonly number[]>> = {
  contacts: [BLE_KEYS.contacts, BLE_KEYS.contacts2],
  continueLocate: [BLE_KEYS.continueLocate],
  lowBattery: [BLE_KEYS.powerAlert],
  fall: [BLE_KEYS.fallAlert],
  motion: [BLE_KEYS.motionAlert, BLE_KEYS.noMotionAlert, BLE_KEYS.tiltAlert],
  motionAlarm: [BLE_KEYS.motionAlert, BLE_KEYS.tiltAlert],
  noMotionAlarm: [BLE_KEYS.noMotionAlert],
  timezone: [BLE_KEYS.timezone],
  phoneSwitches: [BLE_KEYS.phoneSwitches],
  sos: [BLE_KEYS.sosOption],
  volume: [BLE_KEYS.ringtone, BLE_KEYS.mic, BLE_KEYS.speaker, BLE_KEYS.promptVolume],
  beacon: [BLE_KEYS.beaconScan, BLE_KEYS.beaconModeTime, BLE_KEYS.beaconUuid, BLE_KEYS.beaconList],
  homeWifi: [BLE_KEYS.homeWifi],
  welfare: [BLE_KEYS.welfare],
  spo2: [BLE_KEYS.spo2],
  heartRate: [BLE_KEYS.heartRate],
  workingMode: [BLE_KEYS.workingMode, BLE_KEYS.timeIntervals],
  nameInSms: [BLE_KEYS.smsPrefix],
  alarmClock: [BLE_KEYS.alarmClock],
  dnd: [BLE_KEYS.dnd],
  overspeed: [BLE_KEYS.overspeed],
  buttons: [BLE_KEYS.sosButton, BLE_KEYS.call1Button, BLE_KEYS.call2Button],
  smsPassword: [BLE_KEYS.smsPassword],
  switches: [BLE_KEYS.switches],
  medicalId: [BLE_KEYS.medicalId],
  internet: [INFO_KEYS.imei, SERVER_KEY, BLE_KEYS.apn, BLE_KEYS.apnUser, BLE_KEYS.apnPass],
  heartbeat: [BLE_KEYS.timeIntervals],
  deviceInfo: [INFO_KEYS.model, INFO_KEYS.firmware, INFO_KEYS.imei, BLE_KEYS.iccid, BLE_KEYS.mac, BLE_KEYS.runTime, BLE_KEYS.battery],
};

// Each card starts from what the device reported when it connected.
function FallCard({ start, busy, save }: { start: FallAlarm; busy: boolean; save: (f: FallAlarm) => void }) {
  const { t } = useTranslation();
  const [fall, setFall] = useState(start);
  return (
    <View style={{ gap: 8 }}>
      <Group>
        <SwitchRow label={t('sm_f_alarm')} value={fall.on} onChange={v => setFall(f => ({ ...f, on: v }))} />
        <SwitchRow label={t('sm_f_dial')} value={fall.call} onChange={v => setFall(f => ({ ...f, call: v }))} />
        <SliderRow label={t('sm_f_sens')} value={fall.level} min={1} max={9} format={plain} ends={[t('sm_f_sens_low'), t('sm_f_sens_high')]} onChange={v => setFall(f => ({ ...f, level: v }))} />
      </Group>
      <SaveButton label={t('sm_save')} busy={busy} onPress={() => save(fall)} />
    </View>
  );
}

function RingtoneCard({ start, busy, save }: { start: number; busy: boolean; save: (n: number) => void }) {
  const { t } = useTranslation();
  const [ring, setRing] = useState(start);
  return (
    <View style={{ gap: 8 }}>
      <T variant="titleMedium" accessibilityRole="header">{t('sm_bl_ringtone')}</T>
      <Group>
        <SliderRow label={t('sm_bl_ringtone_level')} value={ring} min={0} max={100} step={10} format={percent} onChange={setRing} />
      </Group>
      <SaveButton label={t('sm_save')} busy={busy} onPress={() => save(ring)} />
    </View>
  );
}

const show = (s: ServerAddress) => `${s.host}:${s.port} ${s.udp ? 'UDP' : 'TCP'}`;

// The server address the device reports to. Nothing is written until the person confirms the exact address; the old one is
// kept on this phone first so it can be put back.
function ServerCard({
  current, saved, busy, showGprs, save, restore,
}: {
  current: ServerAddress; saved: ServerAddress | null; busy: boolean; showGprs?: boolean;
  save: (s: ServerAddress) => void; restore: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  // NaviCare's own address is never shown: the host field stays empty (placeholder "NaviCare's server") while it is in use.
  const [ours, setOurs] = useState(() => sameServer(current, ourServer()));
  const [host, setHost] = useState(ours ? '' : current.host);
  const [port, setPort] = useState(String(current.port));
  const [udp, setUdp] = useState(current.udp);
  const [gprs, setGprs] = useState(current.gprs);
  const next: ServerAddress = { gprs, udp, host: host.trim() || (ours ? ourServer().host : ''), port: Number(port) };
  const valid = validServer(next);
  const unchanged = sameServer(current, next);
  const fill = (s: ServerAddress) => {
    const mine = sameServer(s, ourServer());
    setOurs(mine);
    setHost(mine ? '' : s.host);
    setPort(String(s.port));
    setUdp(s.udp);
    setGprs(s.gprs);
  };
  const confirm = () => {
    if (!valid || unchanged) return;
    const body = sameServer(next, ourServer()) ? t('sm_add_confirm_navicare') : t('sm_add_confirm_body', { address: `${next.host}:${next.port}` });
    Alert.alert(t('sm_add_confirm_title'), body, [
      { text: t('sm_add_cancel'), style: 'cancel' },
      { text: t('sm_srv_save'), onPress: () => save(next) },
    ]);
  };
  return (
    <View style={{ gap: 12 }}>
      <NoteText>{t('sm_srv_warn')}</NoteText>
      <Group><ReadRow label={t('sm_add_server')} value={sameServer(current, ourServer()) ? t('navicare_server') : show(current)} /></Group>
      <Group>
        <InputRow label={t('sm_srv_host')} value={host} onChange={v => { setOurs(false); setHost(v); }} placeholder={ours ? t('navicare_server') : undefined} />
        <InputRow label={t('sm_srv_port')} value={port} onChange={setPort} keyboardType="numeric" />
        <SwitchRow label={t('sm_srv_udp')} value={udp} onChange={setUdp} />
        {showGprs ? <SwitchRow label={t('sm_bt_srv_gprs')} value={gprs} onChange={setGprs} /> : null}
      </Group>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <LinkText label={t('sm_srv_navicare')} onPress={() => fill(ourServer())} />
        <LinkText label={t('sm_srv_original')} onPress={() => fill(vendorServer())} />
      </View>
      {!valid ? <NoteText><T variant="bodySmall" color={c.error}>{t('sm_srv_invalid')}</T></NoteText> : null}
      <SaveButton label={t('sm_srv_save')} busy={busy} onPress={confirm} />
      {saved ? <SaveButton label={`${t('sm_add_restore')} (${sameServer(saved, ourServer()) ? t('navicare_server') : `${saved.host}:${saved.port}`})`} tone="error" onPress={restore} /> : null}
    </View>
  );
}

// A value the device reported that cannot be changed here: the name above, what it says below, so long text can wrap.
function ReadRow({ label, value }: { label: string; value: string }) {
  const { c } = useM3();
  return (
    <Row minHeight={64}>
      <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, gap: 2 }}>
        <T variant="bodyLarge">{label}</T>
        <T variant="bodyMedium" color={c.onSurfaceVariant}>{value}</T>
      </View>
    </Row>
  );
}

export default function SmartBluetoothTile() {
  const { key, name } = useLocalSearchParams<{ id: string; key: string; name?: string }>();
  const { t } = useTranslation();
  const { c } = useM3();
  const link = useLink();
  const tile = tileByKey(key ?? '');
  const title = tile ? t(`sm_tile_${tile.key}`) : name ?? t('sm_peripherals');
  const fullBle = hasFullBle();
  const tileKeys = tile ? (TILE_BLE_KEYS[tile.key] ?? []) : [];

  useEffect(() => {
    if (link.state === 'connected' && tileKeys.length > 0) {
      void link.readKeys?.(tileKeys);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link.state, tile?.key]);
  const tell = (o: Outcome) =>
    notify(t(o === 'saved' ? 'sm_bl_saved' : o === 'refused' ? 'sm_bl_refused' : o === 'mismatch' ? 'sm_bl_mismatch' : o === 'invalid' ? 'sm_srv_invalid' : 'sm_bl_failed_save'));
  const tellCmd = (o: CommandOutcome) =>
    notify(t(o === 'ok' ? 'sm_bt_cmd_ok' : o === 'sent' ? 'sm_bt_cmd_sent' : o === 'refused' ? 'sm_bt_cmd_refused' : 'sm_bt_cmd_failed'));
  const none = t('sm_ro_none');

  if (!tile || !bleSupportFor(tile.key)) return <Page title={title}><FormBox><NoteText>{t('sm_tile_bt_na')}</NoteText></FormBox></Page>;
  if (link.state !== 'connected') {
    return (
      <Page title={title}>
        <FormBox>
          <NoteText>{t(link.state === 'connecting' ? 'sm_bl_connecting' : 'sm_bl_failed')}</NoteText>
          {link.state === 'failed' ? <SaveButton label={t('sm_bl_retry')} onPress={link.retry} /> : null}
        </FormBox>
      </Page>
    );
  }

  const rows = READOUTS.filter(r => r.tile === tile.key);
  const server = decodeServer(link.values[SERVER_KEY]);
  const imeiBytes = link.values[INFO_KEYS.imei];
  const saved = imeiBytes ? backupFor(describeValue(imeiBytes)) : null;
  const value = (k: number) => link.values[k];
  const shown = (r: (typeof READOUTS)[number]) => {
    const raw = value(r.key);
    const summary = raw ? r.read(raw) : null;
    return summary ? renderSummary(t, summary) : none;
  };

  const renderFakeTile = (k: TileKey) => {
    switch (k) {
      case 'contacts': return <BleContactsCard link={link} tell={tell} />;
      case 'continueLocate': return <BleContinueLocateCard link={link} tell={tell} tellCmd={tellCmd} />;
      case 'lowBattery': return <BleLowBatteryCard link={link} tell={tell} />;
      case 'fall': return link.fall ? <FallCard start={link.fall} busy={link.busy} save={f => void link.saveFall(f).then(tell)} /> : <NoteText>{none}</NoteText>;
      case 'motion': return <BleMotionCard link={link} tell={tell} />;
      case 'motionAlarm': return <BleMotionCard link={link} tell={tell} only="motion" />;
      case 'noMotionAlarm': return <BleMotionCard link={link} tell={tell} only="noMotion" />;
      case 'timezone': return <BleTimezoneCard link={link} tell={tell} />;
      case 'phoneSwitches': return <BlePhoneSwitchesCard link={link} tell={tell} />;
      case 'sos': return <BleSosCard link={link} tell={tell} />;
      case 'volume': return <BleVolumeCard link={link} tell={tell} />;
      case 'find': return <BleFindCard link={link} tellCmd={tellCmd} />;
      case 'beacon': return <BleBeaconCard link={link} tell={tell} />;
      case 'homeWifi': return <BleHomeWifiCard link={link} tell={tell} />;
      case 'welfare': return <BleWelfareCard link={link} tell={tell} />;
      case 'spo2': return <BleMeasureIntervalCard keyId={BLE_KEYS.spo2} link={link} tell={tell} />;
      case 'heartRate': return <BleMeasureIntervalCard keyId={BLE_KEYS.heartRate} link={link} tell={tell} />;
      case 'workingMode': return <BleWorkingModeCard link={link} tell={tell} />;
      case 'nameInSms': return <BleNameInSmsCard link={link} tell={tell} />;
      case 'alarmClock': return <BleAlarmClockCard link={link} tell={tell} />;
      case 'dnd': return <BleDndCard link={link} tell={tell} />;
      case 'overspeed': return <BleOverspeedCard link={link} tell={tell} />;
      case 'buttons': return <BleButtonsCard link={link} tell={tell} />;
      case 'smsPassword': return <BleSmsPasswordCard link={link} tell={tell} />;
      case 'switches': return <BleSwitchesCard link={link} tell={tell} />;
      case 'medicalId': return <BleMedicalIdCard link={link} tell={tell} />;
      case 'internet':
        return (
          <View style={{ gap: 20 }}>
            {server ? (
              <ServerCard key={show(server)} current={server} saved={saved} busy={link.busy} showGprs save={s => void link.saveServer(s).then(tell)} restore={() => void link.restoreServer().then(tell)} />
            ) : <NoteText>{t('sm_add_unknown')}</NoteText>}
            <BleApnCard link={link} tell={tell} />
          </View>
        );
      case 'heartbeat': return <BleHeartbeatCard link={link} tell={tell} />;
      case 'clearGps':
        return <BleSystemActionCard cmdKey={RESET_RECORDS_KEY} warnKey="sm_bt_clear_gps_warn" confirmKey="sm_bt_clear_gps_confirm" buttonKey="sm_tile_clearGps" link={link} tellCmd={tellCmd} />;
      case 'reboot':
        return <BleSystemActionCard cmdKey={REBOOT_KEY} warnKey="sm_bt_reboot_warn" confirmKey="sm_bt_reboot_confirm" buttonKey="sm_tile_reboot" link={link} tellCmd={tellCmd} />;
      case 'shutdown':
        return <BleSystemActionCard cmdKey={POWER_OFF_KEY} warnKey="sm_bt_shutdown_warn" confirmKey="sm_bt_shutdown_confirm" buttonKey="sm_tile_shutdown" link={link} tellCmd={tellCmd} />;
      case 'deviceInfo': return <BleDeviceInfoCard link={link} />;
    }
  };

  const readyForTile = tileKeys.length === 0 || (link.isLoaded ? link.isLoaded(tileKeys) : !link.reading);
  const waitingForTile = !readyForTile;

  return (
    <Page title={title}>
      <FormBox>
        {waitingForTile ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ActivityIndicator size="small" color={c.primary} />
            <T variant="bodyMedium" color={c.onSurfaceVariant}>{t('sm_ro_reading')}</T>
          </View>
        ) : null}
        {fullBle ? (
          readyForTile ? renderFakeTile(tile.key) : null
        ) : (
          <>
            {tile.key === 'fall' ? (
              link.fall ? <FallCard start={link.fall} busy={link.busy} save={f => void link.saveFall(f).then(tell)} /> : !link.reading ? <NoteText>{none}</NoteText> : null
            ) : null}
            {tile.key === 'volume' ? (
              <>
                {link.ringtone !== null ? <RingtoneCard start={link.ringtone} busy={link.busy} save={n => void link.saveRingtone(n).then(tell)} /> : !link.reading ? <NoteText>{none}</NoteText> : null}
                {!link.reading ? <Group>{rows.map(r => <ReadRow key={r.key} label={t(r.label)} value={shown(r)} />)}</Group> : null}
              </>
            ) : null}
            {tile.key === 'deviceInfo' && !link.reading ? (
              <Group>
                <ReadRow label={t('sm_model')} value={value(INFO_KEYS.model) ? moduleNumber(value(INFO_KEYS.model)!) : none} />
                <ReadRow label={t('sm_firmware')} value={value(INFO_KEYS.firmware) ? firmwareVersion(value(INFO_KEYS.firmware)!) : none} />
                <ReadRow label={t('sm_imei')} value={value(INFO_KEYS.imei) ? describeValue(value(INFO_KEYS.imei)!) : none} />
              </Group>
            ) : null}
            {tile.key === 'internet' && !link.reading ? (
              server ? (
                <ServerCard key={show(server)} current={server} saved={saved} busy={link.busy} save={s => void link.saveServer(s).then(tell)} restore={() => void link.restoreServer().then(tell)} />
              ) : <NoteText>{t('sm_add_unknown')}</NoteText>
            ) : null}
            {tile.key !== 'fall' && tile.key !== 'volume' && tile.key !== 'deviceInfo' && tile.key !== 'internet' && !link.reading ? (
              <>
                <Group>{rows.map(r => <ReadRow key={r.key} label={t(rows.length > 1 ? r.label : `sm_tile_${tile.key}`)} value={shown(r)} />)}</Group>
                <NoteText>{t('sm_ro_hint')}</NoteText>
              </>
            ) : null}
          </>
        )}
      </FormBox>
    </Page>
  );
}
