// Interactive Bluetooth editors for the General section tiles (used in `smart-fake` only).
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { utcLabel } from '@/smart/format';
import { ChoiceRow, Group, InputRow, LinkText, NoteText, Round, Row, SaveButton, SliderRow, StepperRow, StickyFooter, SwitchRow, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';

import {
  BLE_KEYS, decodeBeaconModeTime, decodeBeaconScanConfig, decodeBeaconUuid, decodeByteRange, decodeContact30,
  decodeContact34, decodeContinueLocateConfig, decodeLocationItem, decodeMeasureIntervalConfig, decodeMotionAlert,
  decodeNoMotionAlert, decodePhoneSwitchesConfig, decodePowerAlert, decodeSosOptionConfig, decodeTiltAlert,
  decodeTimezone, decodeWelfare, encodeBeaconModeTime, encodeBeaconScanConfig, encodeBeaconUuid, encodeByteRange,
  encodeContact30, encodeContact34, encodeContinueLocateConfig, encodeLocationItem, encodeMeasureIntervalConfig,
  encodeMotionAlert, encodeNoMotionAlert, encodePhoneSwitchesConfig, encodePowerAlert, encodeSosOptionConfig,
  encodeTiltAlert, encodeTimezone, encodeWelfare, parseMac, type BleContact, type BleLocationItem,
} from './codecs';
import { CONTINUE_LOCATE_ACTION_KEY, dataRequest, findRequest } from './frame';
import type { Link } from './LinkContext';
import type { CommandOutcome, Outcome } from './useBleLink';

const percent = (v: number) => `${v}%`;
const plain = (v: number) => `${v}`;

export type Tell = (o: Outcome) => void;
export type TellCmd = (o: CommandOutcome) => void;

// ---------- 1. Contacts (0x30 / 0x34) ----------

export function BleContactsCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const useExtended = BLE_KEYS.contacts2 in link.lists && !(BLE_KEYS.contacts in link.lists);
  const key = useExtended ? BLE_KEYS.contacts2 : BLE_KEYS.contacts;
  const supported = key in link.lists;
  const rawList = link.lists[key] ?? [];
  const parsed: BleContact[] = rawList
    .map(v => (useExtended ? decodeContact34(v) : decodeContact30(v)))
    .filter((x): x is BleContact => x !== null);
  const [editing, setEditing] = useState<number | null>(null);

  if (!supported) return <NoteText>{t('sm_ro_none')}</NoteText>;
  if (editing !== null) {
    const existing = parsed.find(x => x.slot === editing);
    const others = parsed.filter(x => x.slot !== editing && x.enabled && x.number).length;
    return (
      <ContactSlotEditor
        key={editing}
        slot={editing}
        useExtended={useExtended}
        initial={existing ?? { slot: editing, enabled: true, sms: true, call: true, noSim: false, number: '', name: '', photo: [] }}
        others={others}
        busy={link.busy}
        onBack={() => setEditing(null)}
        onSave={next => {
          const bytes = useExtended ? encodeContact34(next) : encodeContact30(next);
          const clean = next.number.trim();
          const clearing = !clean || !next.enabled;
          void link.writeListItem(key, bytes, items => {
            const list = items.map(v => (useExtended ? decodeContact34(v) : decodeContact30(v))).filter((x): x is BleContact => x !== null);
            const found = list.find(x => x.slot === next.slot);
            if (clearing) return !found || !found.enabled || !found.number;
            return !!found && found.enabled && found.number === clean && found.sms === next.sms && found.call === next.call;
          }).then(o => {
            tell(o);
            if (o === 'saved') setEditing(null);
          });
        }}
      />
    );
  }
  return (
    <Group>
      {Array.from({ length: 10 }, (_, i) => i + 1).map(slot => {
        const x = parsed.find(k => k.slot === slot);
        const set = !!x?.enabled && !!x.number;
        const labelName = x?.name || t('sm_contact_n', { n: slot });
        const flag = (on: boolean) => <T variant="bodySmall" color={on ? c.primary : c.onSurfaceVariant}>{t(on ? 'sm_yes' : 'sm_no')}</T>;
        return (
          <Row key={slot} minHeight={72} label={set ? `${labelName} ${x?.number}` : t('sm_not_set')} onPress={() => setEditing(slot)}>
            <Round icon="user" size={40} iconSize={22} dim={!set} />
            <View style={{ flex: 1 }}>
              {set ? (
                <>
                  <T variant="bodyLarge">{labelName}</T>
                  <T variant="bodyMedium" color={c.onSurfaceVariant}>{x?.number}</T>
                </>
              ) : (
                <T variant="bodyLarge" color={c.onSurfaceVariant}>{t('sm_contact_n', { n: slot })}: {t('sm_not_set')}</T>
              )}
              <T variant="bodySmall" color={c.onSurfaceVariant}>{t('sm_sms')}: {flag(!!x?.sms)}   {t('sm_call')}: {flag(!!x?.call)}</T>
            </View>
            <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
          </Row>
        );
      })}
    </Group>
  );
}

function ContactSlotEditor({
  slot, useExtended, initial, others, busy, onBack, onSave,
}: {
  slot: number; useExtended: boolean; initial: BleContact; others: number; busy: boolean;
  onBack: () => void; onSave: (c: BleContact) => void;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  const [name, setName] = useState(initial.name);
  const [number, setNumber] = useState(initial.number);
  const [sms, setSms] = useState(initial.sms);
  const [call, setCall] = useState(initial.call);
  const clean = number.trim();
  const valid = /^\+?[0-9]{0,19}$/.test(clean);

  const save = () => {
    if (!valid) return notify(t('sm_bad_number'));
    if (!clean && others === 0 && initial.enabled && initial.number) return notify(t('sm_contact_min'));
    onSave({ ...initial, slot, enabled: !!clean, number: clean, name, sms, call });
  };
  const remove = () => {
    if (others === 0) return notify(t('sm_contact_min'));
    Alert.alert(t('sm_contact_remove'), t('sm_contact_remove_q'), [
      { text: t('sm_cancel'), style: 'cancel' },
      { text: t('sm_remove'), style: 'destructive', onPress: () => onSave({ ...initial, slot, enabled: false, number: '', name: '', sms: false, call: false }) },
    ]);
  };
  return (
    <View style={{ gap: 12 }}>
      <LinkText label={t('sm_bt_back_list')} onPress={onBack} />
      <T variant="titleMedium" accessibilityRole="header">{t('sm_contact_n', { n: slot })}</T>
      <Group>
        {useExtended ? <InputRow label={t('sm_contact_name')} value={name} onChange={setName} /> : null}
        <InputRow label={t('sm_phone_number')} value={number} onChange={setNumber} keyboardType="phone-pad" />
      </Group>
      <Group>
        <SwitchRow label={t('sm_sms_switch')} value={sms} onChange={setSms} disabled={busy} />
        <SwitchRow label={t('sm_phone_switch')} value={call} onChange={setCall} disabled={busy} />
      </Group>
      <NoteText>{t('sm_contact_note')}</NoteText>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={save} />
      </StickyFooter>
      {initial.enabled && initial.number ? (
        <Button mode="text" textColor={c.error} onPress={remove} disabled={busy} accessibilityLabel={t('sm_contact_remove')}>{t('sm_contact_remove')}</Button>
      ) : null}
    </View>
  );
}

// ---------- 2. Continuous Locate (0x45 + Start command) ----------

export function BleContinueLocateCard({ link, tell, tellCmd }: { link: Link; tell: Tell; tellCmd: TellCmd }) {
  const { t } = useTranslation();
  const decoded = decodeContinueLocateConfig(link.values[BLE_KEYS.continueLocate]);
  const [interval, setInterval] = useState(decoded?.interval ?? 10);
  const [time, setTime] = useState(decoded?.time ?? 600);
  if (!decoded) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <StepperRow label={t('sm_bt_cl_interval')} value={interval} min={10} max={600} step={10} unit="Sec" onChange={setInterval} disabled={link.busy} />
        <StepperRow label={t('sm_bt_cl_duration')} value={time} min={60} max={1800} step={60} unit="Sec" onChange={setTime} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton
          label={t('sm_save')}
          busy={link.busy}
          onPress={() => void link.writeValue(BLE_KEYS.continueLocate, encodeContinueLocateConfig({ interval, time })).then(tell)}
        />
      </StickyFooter>
      <LinkText label={t('sm_bt_cl_start')} busy={link.busy} onPress={() => void link.sendCommand(sid => dataRequest(CONTINUE_LOCATE_ACTION_KEY, sid)).then(tellCmd)} />
    </View>
  );
}

// ---------- 3. Low Battery / Power Alert (0x50) ----------

export function BleLowBatteryCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.powerAlert];
  const decoded = decodePowerAlert(raw);
  const [v, setV] = useState(() => decoded ?? {
    lowThreshold: 15, voiceThreshold: 20, lowAlert: false, voicePrompt: false,
    powerOnAlert: false, powerOffAlert: false, powerOnSms: false, powerOffSms: false,
  });
  if (!decoded || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SwitchRow label={t('sm_lb_pon')} value={v.powerOnAlert} onChange={powerOnAlert => setV(x => ({ ...x, powerOnAlert }))} disabled={link.busy} />
        <SwitchRow label={t('sm_lb_poff')} value={v.powerOffAlert} onChange={powerOffAlert => setV(x => ({ ...x, powerOffAlert }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_lb_pon_sms')} value={v.powerOnSms} onChange={powerOnSms => setV(x => ({ ...x, powerOnSms }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_lb_poff_sms')} value={v.powerOffSms} onChange={powerOffSms => setV(x => ({ ...x, powerOffSms }))} disabled={link.busy} />
        <SliderRow label={t('sm_lb_thr')} value={v.lowThreshold} min={10} max={50} format={percent} onChange={lowThreshold => setV(x => ({ ...x, lowThreshold }))} disabled={link.busy} />
        <SwitchRow label={t('sm_lb_alarm')} value={v.lowAlert} onChange={lowAlert => setV(x => ({ ...x, lowAlert }))} disabled={link.busy} />
        <SliderRow label={t('sm_lb_vthr')} value={v.voiceThreshold} min={10} max={50} format={percent} onChange={voiceThreshold => setV(x => ({ ...x, voiceThreshold }))} disabled={link.busy} />
        <SwitchRow label={t('sm_lb_voice')} value={v.voicePrompt} onChange={voicePrompt => setV(x => ({ ...x, voicePrompt }))} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.powerAlert, encodePowerAlert(v, raw)).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 4. Motion / No-Motion / Tilt Alarms (0x52, 0x53, 0x55) ----------

export function BleMotionCard({
  link,
  tell,
  only,
}: {
  link: Link;
  tell: Tell;
  only?: 'motion' | 'noMotion' | 'tilt';
}) {
  const { t } = useTranslation();
  const mInit = decodeMotionAlert(link.values[BLE_KEYS.motionAlert]);
  const nmInit = decodeNoMotionAlert(link.values[BLE_KEYS.noMotionAlert]);
  const tiltRaw = link.values[BLE_KEYS.tiltAlert];
  const tiltInit = decodeTiltAlert(tiltRaw);
  const [m, setM] = useState(() => mInit ?? { on: false, dial: false, cooldown: 120, active: 3 });
  const [nm, setNm] = useState(() => nmInit ?? { on: false, dial: false, seconds: 300 });
  const [tilt, setTilt] = useState(() => tiltInit ?? { on: false, dial: false, seconds: 30, angle: 45 });

  const showMotion = (!only || only === 'motion') && !!mInit;
  const showNoMotion = (!only || only === 'noMotion') && !!nmInit;
  const showTilt = (!only || only === 'tilt' || only === 'motion') && !!tiltInit;

  if (!showMotion && !showNoMotion && !showTilt) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 20 }}>
      {showMotion ? (
        <View style={{ gap: 8 }}>
          <T variant="titleMedium" accessibilityRole="header">{t('sm_motion_alarm')}</T>
          <Group>
            <StepperRow label={t('sm_mo_static')} value={m.cooldown} min={60} max={36000} step={10} unit="Sec" onChange={cooldown => setM(x => ({ ...x, cooldown }))} disabled={link.busy} />
            <StepperRow label={t('sm_mo_move')} value={m.active} min={1} max={60} unit="Sec" onChange={active => setM(x => ({ ...x, active }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_dial')} value={m.dial} onChange={dial => setM(x => ({ ...x, dial }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_alarm')} value={m.on} onChange={on => setM(x => ({ ...x, on }))} disabled={link.busy} />
          </Group>
          <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.motionAlert, encodeMotionAlert(m)).then(tell)} />
        </View>
      ) : null}
      {showNoMotion ? (
        <View style={{ gap: 8 }}>
          <T variant="titleMedium" accessibilityRole="header">{t('sm_nomotion_alarm')}</T>
          <Group>
            <StepperRow label={t('sm_nm_time')} value={nm.seconds} min={60} max={36000} step={60} unit="Sec" onChange={seconds => setNm(x => ({ ...x, seconds }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_dial')} value={nm.dial} onChange={dial => setNm(x => ({ ...x, dial }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_alarm')} value={nm.on} onChange={on => setNm(x => ({ ...x, on }))} disabled={link.busy} />
          </Group>
          <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.noMotionAlert, encodeNoMotionAlert(nm)).then(tell)} />
        </View>
      ) : null}
      {showTilt ? (
        <View style={{ gap: 8 }}>
          <T variant="titleMedium" accessibilityRole="header">{t('sm_bt_tilt_alarm')}</T>
          <Group>
            <StepperRow label={t('sm_bt_tilt_angle')} value={tilt.angle} min={30} max={90} step={5} unit="°" onChange={angle => setTilt(x => ({ ...x, angle }))} disabled={link.busy} />
            <StepperRow label={t('sm_bt_tilt_time')} value={tilt.seconds} min={10} max={180} step={5} unit="Sec" onChange={seconds => setTilt(x => ({ ...x, seconds }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_dial')} value={tilt.dial} onChange={dial => setTilt(x => ({ ...x, dial }))} disabled={link.busy} />
            <SwitchRow label={t('sm_f_alarm')} value={tilt.on} onChange={on => setTilt(x => ({ ...x, on }))} disabled={link.busy} />
          </Group>
          <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.tiltAlert, encodeTiltAlert(tilt, tiltRaw)).then(tell)} />
        </View>
      ) : null}
    </View>
  );
}

// ---------- 5. Timezone (0x0E) ----------

export function BleTimezoneCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const init = decodeTimezone(link.values[BLE_KEYS.timezone]);
  const [minutes, setMinutes] = useState(init ?? 0);
  if (init === null) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <StepperRow label={t('sm_tz')} value={minutes} min={-720} max={840} step={15} format={utcLabel} onChange={setMinutes} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.timezone, encodeTimezone(minutes)).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 6. Phone Switches (0x33) ----------

export function BlePhoneSwitchesCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.phoneSwitches];
  const init = decodePhoneSwitchesConfig(raw);
  const [v, setV] = useState(() => init ?? {
    rings: 10, autoAnswer: true, callWhitelist: false, buttonHangup: true,
    smsWhitelist: false, incomingRing: true, incomingVibrate: true,
  });
  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <StepperRow label={t('sm_bt_ph_rings')} value={v.rings} min={0} max={10} onChange={rings => setV(x => ({ ...x, rings }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_auto')} value={v.autoAnswer} onChange={autoAnswer => setV(x => ({ ...x, autoAnswer }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_callers')} value={v.callWhitelist} onChange={callWhitelist => setV(x => ({ ...x, callWhitelist }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_hangup')} value={v.buttonHangup} onChange={buttonHangup => setV(x => ({ ...x, buttonHangup }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_sms')} value={v.smsWhitelist} onChange={smsWhitelist => setV(x => ({ ...x, smsWhitelist }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_ring')} value={v.incomingRing} onChange={incomingRing => setV(x => ({ ...x, incomingRing }))} disabled={link.busy} />
        <SwitchRow label={t('sm_bt_ph_vibrate')} value={v.incomingVibrate} onChange={incomingVibrate => setV(x => ({ ...x, incomingVibrate }))} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.phoneSwitches, encodePhoneSwitchesConfig(v, raw)).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 7. SOS Option (0x32) ----------

export function BleSosCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const raw = link.values[BLE_KEYS.sosOption];
  const init = decodeSosOptionConfig(raw);
  const [v, setV] = useState(() => init ?? { talk: 600, ring: 20, cycles: 1, cycleInterval: null });
  if (!init || !raw) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <StepperRow label={t('sm_bt_sos_talk')} value={v.talk} min={0} max={Math.max(3600, init.talk)} step={30} unit="Sec" onChange={talk => setV(x => ({ ...x, talk }))} disabled={link.busy} />
        <StepperRow label={t('sm_bt_sos_ring')} value={v.ring} min={1} max={60} unit="Sec" onChange={ring => setV(x => ({ ...x, ring }))} disabled={link.busy} />
        <StepperRow label={t('sm_bt_sos_cycles')} value={v.cycles} min={0} max={10} format={n => (n === 0 ? t('sm_bt_sos_infinite') : String(n))} onChange={cycles => setV(x => ({ ...x, cycles }))} disabled={link.busy} />
        {v.cycleInterval !== null ? (
          <StepperRow label={t('sm_bt_sos_cycle_gap')} value={v.cycleInterval} min={0} max={600} step={5} unit="Sec" onChange={cycleInterval => setV(x => ({ ...x, cycleInterval }))} disabled={link.busy} />
        ) : null}
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.sosOption, encodeSosOptionConfig(v, raw)).then(tell)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 8. Volume (0x10 Ring, 0x11 Mic, 0x12 Speaker, 0x1C Prompt) ----------

export function BleVolumeCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const ringInit = link.ringtone ?? decodeByteRange(link.values[BLE_KEYS.ringtone], 100);
  const micInit = decodeByteRange(link.values[BLE_KEYS.mic], 15);
  const spkInit = decodeByteRange(link.values[BLE_KEYS.speaker], 100);
  const prmInit = decodeByteRange(link.values[BLE_KEYS.promptVolume], 100);
  const [ring, setRing] = useState(ringInit ?? 100);
  const [mic, setMic] = useState(micInit ?? 10);
  const [speaker, setSpeaker] = useState(spkInit ?? 100);
  const [prompt, setPrompt] = useState(prmInit ?? 100);

  if (ringInit === null && micInit === null && spkInit === null && prmInit === null) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const save = () => {
    const writes: { key: number; bytes: number[] }[] = [];
    if (ringInit !== null && ring !== ringInit) writes.push({ key: BLE_KEYS.ringtone, bytes: encodeByteRange(ring, 100) });
    if (micInit !== null && mic !== micInit) writes.push({ key: BLE_KEYS.mic, bytes: encodeByteRange(mic, 15) });
    if (spkInit !== null && speaker !== spkInit) writes.push({ key: BLE_KEYS.speaker, bytes: encodeByteRange(speaker, 100) });
    if (prmInit !== null && prompt !== prmInit) writes.push({ key: BLE_KEYS.promptVolume, bytes: encodeByteRange(prompt, 100) });
    if (!writes.length) {
      if (ringInit !== null) writes.push({ key: BLE_KEYS.ringtone, bytes: encodeByteRange(ring, 100) });
      else if (prmInit !== null) writes.push({ key: BLE_KEYS.promptVolume, bytes: encodeByteRange(prompt, 100) });
      else if (spkInit !== null) writes.push({ key: BLE_KEYS.speaker, bytes: encodeByteRange(speaker, 100) });
      else if (micInit !== null) writes.push({ key: BLE_KEYS.mic, bytes: encodeByteRange(mic, 15) });
    }
    void link.writeMany(writes).then(tell);
  };
  return (
    <View style={{ gap: 12 }}>
      <Group>
        {ringInit !== null ? <SliderRow label={t('sm_vol_ring')} value={ring} min={0} max={100} step={5} format={percent} onChange={setRing} disabled={link.busy} /> : null}
        {micInit !== null ? <SliderRow label={t('sm_vol_mic')} value={mic} min={0} max={15} step={1} format={plain} onChange={setMic} disabled={link.busy} /> : null}
        {spkInit !== null ? <SliderRow label={t('sm_vol_speaker')} value={speaker} min={0} max={100} step={5} format={percent} onChange={setSpeaker} disabled={link.busy} /> : null}
        {prmInit !== null ? <SliderRow label={t('sm_vol_voice')} value={prompt} min={0} max={100} step={5} format={percent} onChange={setPrompt} disabled={link.busy} /> : null}
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

// ---------- 9. Find Device (CMD_SYSTEM 0x13) ----------

export function BleFindCard({ link, tellCmd }: { link: Link; tellCmd: TellCmd }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 12 }}>
      <NoteText>{t('sm_bt_find_hint')}</NoteText>
      <StickyFooter>
        <SaveButton label={t('sm_bt_find_btn')} busy={link.busy} onPress={() => void link.sendCommand(findRequest).then(tellCmd)} />
      </StickyFooter>
    </View>
  );
}

// ---------- 10 & 11. Beacon (0x70, 0x71, 0x72, 0x73) & Home Wi-Fi (0x62) ----------

function LocationWhitelistEditor({
  title, keyId, maxIndex, link, tell,
}: {
  title: string; keyId: number; maxIndex: number; link: Link; tell: Tell;
}) {
  const { t } = useTranslation();
  const { c } = useM3();
  const supported = keyId in link.lists;
  const items = (link.lists[keyId] ?? []).map(decodeLocationItem).filter((x): x is BleLocationItem => x !== null);
  const [editing, setEditing] = useState<BleLocationItem | null>(null);

  if (!supported) return null;
  if (editing) {
    return (
      <LocationItemForm
        key={editing.index}
        initial={editing}
        maxIndex={maxIndex}
        busy={link.busy}
        onCancel={() => setEditing(null)}
        onSave={next => {
          const bytes = encodeLocationItem(next, maxIndex);
          void link.writeListItem(keyId, bytes, list => {
            const decoded = list.map(decodeLocationItem).filter((x): x is BleLocationItem => x !== null);
            const match = decoded.find(x => x.index === next.index);
            if (!next.enabled) return !match || !match.enabled;
            return !!match && match.mac === next.mac.toUpperCase() && match.enabled === next.enabled;
          }).then(o => {
            tell(o);
            if (o === 'saved') setEditing(null);
          });
        }}
      />
    );
  }
  const nextFreeIndex = () => {
    const used = new Set(items.map(i => i.index));
    for (let i = 0; i <= maxIndex; i++) if (!used.has(i)) return i;
    return 0;
  };
  return (
    <View style={{ gap: 8 }}>
      <T variant="titleMedium" accessibilityRole="header">{title}</T>
      {items.length ? (
        <Group>
          {items.map(item => (
            <ChoiceRow
              key={item.index}
              label={item.description || t('sm_bt_slot_n', { n: item.index + 1 })}
              value={`${item.mac} (${t(item.enabled ? 'sm_ro_in_on' : 'sm_ro_in_off')})`}
              onPress={() => setEditing(item)}
            />
          ))}
        </Group>
      ) : (
        <NoteText>{t('sm_bt_loc_empty')}</NoteText>
      )}
      <Button
        mode="outlined"
        onPress={() => setEditing({ index: nextFreeIndex(), enabled: true, mac: '', lat: 0, lon: 0, description: '' })}
        disabled={link.busy}
        textColor={c.primary}
      >
        {t('sm_bt_loc_add')}
      </Button>
    </View>
  );
}

function LocationItemForm({
  initial, maxIndex, busy, onCancel, onSave,
}: {
  initial: BleLocationItem; maxIndex: number; busy: boolean; onCancel: () => void; onSave: (item: BleLocationItem) => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(initial.index);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [mac, setMac] = useState(initial.mac);
  const [description, setDescription] = useState(initial.description);
  const [lat, setLat] = useState(String(initial.lat));
  const [lon, setLon] = useState(String(initial.lon));
  const save = () => {
    if (!parseMac(mac)) return notify(t('sm_bt_loc_bad_mac'));
    const latN = Number(lat.trim() || '0');
    const lonN = Number(lon.trim() || '0');
    if (!Number.isFinite(latN) || !Number.isFinite(lonN) || Math.abs(latN) > 90 || Math.abs(lonN) > 180) {
      return notify(t('sm_bt_loc_bad_coords'));
    }
    onSave({ index, enabled, mac: mac.trim().toUpperCase(), lat: latN, lon: lonN, description: description.trim() });
  };
  return (
    <View style={{ gap: 12 }}>
      <LinkText label={t('sm_bt_back_list')} onPress={onCancel} />
      <T variant="titleMedium" accessibilityRole="header">{t('sm_bt_loc_edit', { n: index + 1 })}</T>
      <Group>
        <StepperRow label={t('sm_bt_slot_n', { n: index + 1 })} value={index} min={0} max={maxIndex} format={n => String(n + 1)} onChange={setIndex} disabled={busy} />
        <SwitchRow label={t('sm_bt_loc_enabled')} value={enabled} onChange={setEnabled} disabled={busy} />
        <InputRow label={t('sm_bt_loc_mac')} value={mac} onChange={setMac} placeholder="AA:BB:CC:DD:EE:FF" />
        <InputRow label={t('sm_bt_loc_desc')} value={description} onChange={setDescription} />
        <InputRow label={t('sm_bt_loc_lat')} value={lat} onChange={setLat} keyboardType="numeric" />
        <InputRow label={t('sm_bt_loc_lon')} value={lon} onChange={setLon} keyboardType="numeric" />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={busy} onPress={save} />
      </StickyFooter>
    </View>
  );
}

export function BleBeaconCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const scanInit = decodeBeaconScanConfig(link.values[BLE_KEYS.beaconScan]);
  const modeInit = decodeBeaconModeTime(link.values[BLE_KEYS.beaconModeTime]);
  const uuidInit = decodeBeaconUuid(link.values[BLE_KEYS.beaconUuid]);
  const hasList = BLE_KEYS.beaconList in link.lists;

  const [scan, setScan] = useState(scanInit?.scan ?? 5);
  const [sleep, setSleep] = useState(scanInit?.sleep ?? 55);
  const [modeTime, setModeTime] = useState(modeInit ?? 5);
  const [uuidOn, setUuidOn] = useState(uuidInit?.on ?? true);
  const [company, setCompany] = useState(uuidInit ? uuidInit.companyId.toString(16).padStart(4, '0').toUpperCase() : '004C');
  const [uuid, setUuid] = useState(uuidInit?.uuid ?? '');
  const [major, setMajor] = useState(uuidInit?.major !== null && uuidInit?.major !== undefined ? String(uuidInit.major) : '');
  const [minor, setMinor] = useState(uuidInit?.minor !== null && uuidInit?.minor !== undefined ? String(uuidInit.minor) : '');

  if (!scanInit && modeInit === null && !uuidInit && !hasList) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return (
    <View style={{ gap: 20 }}>
      {scanInit ? (
        <View style={{ gap: 8 }}>
          <Group>
            <StepperRow label={t('sm_bt_beacon_scan')} value={scan} min={1} max={300} unit="Sec" onChange={setScan} disabled={link.busy} />
            <StepperRow label={t('sm_bt_beacon_sleep')} value={sleep} min={1} max={3600} step={5} unit="Sec" onChange={setSleep} disabled={link.busy} />
          </Group>
          <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.beaconScan, encodeBeaconScanConfig({ scan, sleep })).then(tell)} />
        </View>
      ) : null}
      {modeInit !== null ? (
        <View style={{ gap: 8 }}>
          <Group>
            <StepperRow label={t('sm_bt_beacon_mode_time')} value={modeTime} min={1} max={300} unit="Sec" onChange={setModeTime} disabled={link.busy} />
          </Group>
          <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(BLE_KEYS.beaconModeTime, encodeBeaconModeTime(modeTime)).then(tell)} />
        </View>
      ) : null}
      {uuidInit ? (
        <View style={{ gap: 8 }}>
          <Group>
            <SwitchRow label={t('sm_bt_beacon_uuid_on')} value={uuidOn} onChange={setUuidOn} disabled={link.busy} />
            <InputRow label={t('sm_bt_beacon_company')} value={company} onChange={setCompany} />
            <InputRow label={t('sm_bt_beacon_uuid')} value={uuid} onChange={setUuid} />
            {uuidInit.major !== null ? <InputRow label={t('sm_bt_beacon_major')} value={major} onChange={setMajor} keyboardType="numeric" /> : null}
            {uuidInit.minor !== null ? <InputRow label={t('sm_bt_beacon_minor')} value={minor} onChange={setMinor} keyboardType="numeric" /> : null}
          </Group>
          <SaveButton
            label={t('sm_save')}
            busy={link.busy}
            onPress={() => {
              const companyId = parseInt(company.trim(), 16);
              if (!Number.isFinite(companyId) || companyId < 0 || companyId > 0xffff) return tell('invalid');
              try {
                const bytes = encodeBeaconUuid({
                  on: uuidOn,
                  companyId,
                  uuid,
                  major: uuidInit.major !== null ? Number(major || 0) : null,
                  minor: uuidInit.minor !== null ? Number(minor || 0) : null,
                });
                void link.writeValue(BLE_KEYS.beaconUuid, bytes).then(tell);
              } catch {
                tell('invalid');
              }
            }}
          />
        </View>
      ) : null}
      <LocationWhitelistEditor title={t('sm_bt_beacon_list')} keyId={BLE_KEYS.beaconList} maxIndex={19} link={link} tell={tell} />
    </View>
  );
}

export function BleHomeWifiCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  if (!(BLE_KEYS.homeWifi in link.lists)) return <NoteText>{t('sm_ro_none')}</NoteText>;
  return <LocationWhitelistEditor title={t('sm_bt_wifi_list')} keyId={BLE_KEYS.homeWifi} maxIndex={9} link={link} tell={tell} />;
}

// ---------- 12. Welfare Check (0x57) ----------

export function BleWelfareCard({ link, tell }: { link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const { c } = useM3();
  const init = decodeWelfare(link.values[BLE_KEYS.welfare]);
  const [on, setOn] = useState(init?.on ?? false);
  const [minutes, setMinutes] = useState(init ? Math.max(10, Math.round(init.intervalSec / 60)) : 60);
  const [warning, setWarning] = useState(init?.warningSec ?? 300);
  const [call, setCall] = useState(init?.call ?? false);

  if (!init) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const hasExtended = init.warningSec !== null;
  const bad = on && hasExtended && minutes * 60 - warning < 120;
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SwitchRow label={t('sm_wf_on')} value={on} onChange={setOn} disabled={link.busy} />
        <StepperRow label={t('sm_wf_interval')} value={minutes} min={10} max={6000} step={10} unit="Min" onChange={setMinutes} disabled={link.busy} />
        {hasExtended ? <StepperRow label={t('sm_wf_warning')} value={warning} min={120} max={600} step={30} unit="Sec" onChange={setWarning} disabled={link.busy} /> : null}
        {hasExtended ? <SwitchRow label={t('sm_f_dial')} value={call} onChange={setCall} disabled={link.busy} /> : null}
      </Group>
      {bad ? <NoteText><T variant="bodySmall" color={c.error}>{t('sm_wf_invalid')}</T></NoteText> : null}
      <StickyFooter>
        <SaveButton
          label={t('sm_save')}
          busy={link.busy}
          onPress={() => {
            if (bad) return notify(t('sm_wf_invalid'));
            void link.writeValue(
              BLE_KEYS.welfare,
              encodeWelfare({ on, intervalSec: minutes * 60, warningSec: hasExtended ? warning : null, call: hasExtended ? call : null }),
            ).then(tell);
          }}
        />
      </StickyFooter>
    </View>
  );
}

// ---------- 13. Heart Rate (0x46) & SpO2 (0x7A) ----------

export function BleMeasureIntervalCard({ keyId, link, tell }: { keyId: number; link: Link; tell: Tell }) {
  const { t } = useTranslation();
  const init = decodeMeasureIntervalConfig(link.values[keyId]);
  const [on, setOn] = useState(init?.on ?? false);
  const [seconds, setSeconds] = useState(init?.seconds ?? 600);
  if (!init) return <NoteText>{t('sm_ro_none')}</NoteText>;
  const fmt = (s: number) => (s % 60 === 0 ? t('sm_ro_every_min', { n: s / 60 }) : t('sm_ro_every_sec', { n: s }));
  return (
    <View style={{ gap: 12 }}>
      <Group>
        <SwitchRow label={t('sm_bt_meas_enable')} value={on} onChange={setOn} disabled={link.busy} />
        <StepperRow label={t('sm_bt_meas_interval')} value={seconds} min={60} max={86400} step={60} format={fmt} onChange={setSeconds} disabled={link.busy} />
      </Group>
      <StickyFooter>
        <SaveButton label={t('sm_save')} busy={link.busy} onPress={() => void link.writeValue(keyId, encodeMeasureIntervalConfig({ on, seconds })).then(tell)} />
      </StickyFooter>
    </View>
  );
}
