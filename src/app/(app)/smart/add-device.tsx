// Add device: pick a nearby device, see which server it reports to, point it at NaviCare over Bluetooth, then wait for it
// to show up in My Devices. Nothing is written until the person confirms the address, and the old address is kept for a restore.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { sameServer, type ServerAddress } from '@/smart/ble/frame';
import { backupFor, inspect, ourServer, pointAt, restore, revertToVendor, SetupError, vendorServer, type Inspection, type PointOutcome } from '@/smart/ble/setup';
import { useBleProbe, type Nearby } from '@/smart/ble/useBleProbe';
import { useRing } from '@/smart/ble/useRing';
import { useSmartDevices } from '@/smart/hooks';
import { FormBox, Group, NoteText, Page, Row, SaveButton, T } from '@/smart/kit';
import { NearbyRow } from '@/smart/NearbyRow';
import { useM3 } from '@/smart/m3';
import { notify } from '@/smart/save';
import { SmartIcon } from '@/smart/SmartIcon';

const WAIT_MS = 180_000;

type Phase = 'pick' | 'checking' | 'ready' | 'writing' | 'waiting';

export default function SmartAddDevice() {
  const { t } = useTranslation();
  const { c } = useM3();
  const probe = useBleProbe();
  const ringer = useRing();
  const devices = useSmartDevices();
  const [phase, setPhase] = useState<Phase>('pick');
  const [picked, setPicked] = useState<Nearby | null>(null);
  const [info, setInfo] = useState<Inspection | null>(null);
  const [problem, setProblem] = useState('');
  const [late, setLate] = useState(false);
  const target = ourServer();

  const trouble = probe.trouble === 'denied' ? t('sm_bt_denied') : probe.trouble === 'off' ? t('sm_bt_off') : probe.trouble === 'failed' ? probe.troubleText : null;
  const imei = info?.imei ?? null;
  const arrived = imei ? devices.list.find(d => d.id === imei || d.imei === imei) ?? null : null;
  const saved = imei ? backupFor(imei) : null;
  const ours = !!info && sameServer(info.server, target);
  const serverName = (s: ServerAddress | null | undefined) => (!s ? t('sm_ro_none') : sameServer(s, target) ? t('navicare_server') : t('ble_srv_other_short'));

  useEffect(() => {
    if (phase !== 'waiting' || arrived) return;
    const timer = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(timer);
  }, [phase, arrived]);

  const fail = (e: unknown) => {
    setProblem(e instanceof SetupError ? t(e.problem === 'denied' ? 'sm_bt_denied' : 'sm_bt_off') : e instanceof Error ? e.message : String(e));
    setPhase('pick');
  };

  const choose = (d: Nearby) => {
    setPicked(d);
    setInfo(null);
    setProblem('');
    setLate(false);
    setPhase('checking');
    inspect(d.id).then(found => {
      setInfo(found);
      setPhase(found.server && sameServer(found.server, target) ? 'waiting' : 'ready');
    }, fail);
  };

  const finish = (outcome: PointOutcome) => {
    if (outcome === 'refused') { notify(t('sm_bl_refused')); setPhase('ready'); }
    else if (outcome === 'mismatch') { notify(t('sm_bl_mismatch')); setPhase('ready'); }
    else { setLate(false); setPhase('waiting'); }
  };

  const point = () => {
    if (!picked || !info?.imei) return;
    const { imei: id } = info;
    Alert.alert(t('sm_add_confirm_title'), t('sm_add_confirm_navicare'), [
      { text: t('sm_add_cancel'), style: 'cancel' },
      {
        text: t('sm_add_point'),
        onPress: () => {
          setPhase('writing');
          pointAt(picked.id, id, info.server, target).then(finish, e => { fail(e); setPhase('ready'); });
        },
      },
    ]);
  };

  const undo = () => {
    if (!picked || !imei) return;
    setPhase('writing');
    restore(picked.id, imei).then(outcome => {
      if (outcome === 'saved') { notify(t('sm_add_restored')); setPhase('ready'); setInfo(i => (i ? { ...i, server: saved } : i)); }
      else { notify(t(outcome === null ? 'sm_add_nothing_saved' : 'sm_bl_failed_save')); setPhase('waiting'); }
    }, e => { fail(e); setPhase('waiting'); });
  };

  const back = () => {
    if (!picked || !imei) return;
    const home = vendorServer();
    Alert.alert(t('sm_add_revert_title'), t('sm_add_revert_body'), [
      { text: t('sm_add_cancel'), style: 'cancel' },
      {
        text: t('sm_add_revert'),
        onPress: () => {
          setPhase('writing');
          revertToVendor(picked.id, imei).then(outcome => {
            if (outcome === 'refused') notify(t('sm_bl_refused'));
            else if (outcome === 'mismatch') notify(t('sm_bl_mismatch'));
            else { notify(t('sm_add_reverted')); setLate(false); setInfo(i => (i ? { ...i, server: home } : i)); }
            setPhase('ready');
          }, e => { fail(e); setPhase('ready'); });
        },
      },
    ]);
  };

  const atVendor = !!info && sameServer(info.server, vendorServer());
  const busy = phase === 'checking' || phase === 'writing';
  return (
    <Page title={t('sm_add_device')}>
      <FormBox>
        {phase === 'pick' ? (
          <>
            <NoteText>{t('sm_add_intro')}</NoteText>
            <SaveButton label={probe.scanning ? t('sm_bt_scanning') : t('sm_scan')} busy={probe.scanning} onPress={() => void probe.scan()} />
            {trouble || problem ? <NoteText><T variant="bodySmall" color={c.error}>{trouble ?? problem}</T></NoteText> : null}
            {probe.devices.length ? (
              <Group>
                {probe.devices.map(d => (
                  <NearbyRow key={d.id} device={d} showRing={!probe.scanning} ringing={ringer.ringing} onRing={() => ringer.ring(d)} onOpen={() => choose(d)} />
                ))}
              </Group>
            ) : !probe.scanning && !trouble ? <NoteText>{t('sm_bt_none')}</NoteText> : null}
          </>
        ) : (
          <>
            <T variant="titleMedium" accessibilityRole="header">{picked?.name}</T>
            {busy ? (
              <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={c.primary} />
                <T variant="bodyMedium" color={c.onSurfaceVariant}>{t(phase === 'checking' ? 'sm_add_checking' : 'sm_add_writing')}</T>
              </View>
            ) : null}
            {info ? (
              <Group>
                <Row minHeight={64}>
                  <View accessible accessibilityLabel={`${t('sm_add_imei')}: ${info.imei ?? t('sm_ro_none')}`} style={{ flex: 1, gap: 2 }}>
                    <T variant="bodyLarge">{t('sm_add_imei')}</T>
                    <T variant="bodyMedium" color={c.onSurfaceVariant}>{info.imei ?? t('sm_ro_none')}</T>
                  </View>
                </Row>
                <Row minHeight={64}>
                  <View accessible accessibilityLabel={`${t('sm_add_server')}: ${serverName(info.server)}`} style={{ flex: 1, gap: 2 }}>
                    <T variant="bodyLarge">{t('sm_add_server')}</T>
                    <T variant="bodyMedium" color={c.onSurfaceVariant}>{serverName(info.server)}</T>
                  </View>
                </Row>
              </Group>
            ) : null}
            {phase === 'ready' && info ? (
              <>
                <NoteText>{t(info.server ? 'sm_add_other' : 'sm_add_unknown')}</NoteText>
                {info.imei && !ours ? <SaveButton label={t('sm_add_point')} onPress={point} /> : null}
                {info.imei && info.server && !atVendor ? <SaveButton label={t('sm_add_revert')} tone="error" onPress={back} /> : null}
              </>
            ) : null}
            {phase === 'waiting' ? (
              arrived ? (
                <View style={{ gap: 12 }}>
                  <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <SmartIcon name="check" size={20} color={c.positive} />
                    <T variant="titleMedium" color={c.positive}>{t('sm_add_done')}</T>
                  </View>
                  <SaveButton label={t('sm_add_open')} onPress={() => router.replace({ pathname: '/smart/device/[id]', params: { id: arrived.id } })} />
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {ours ? <NoteText>{t('sm_add_ours')}</NoteText> : null}
                  {late ? (
                    <NoteText><T variant="bodySmall" color={c.error}>{t('sm_add_late')}</T></NoteText>
                  ) : (
                    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <ActivityIndicator size="small" color={c.primary} />
                      <T variant="bodyMedium" color={c.onSurfaceVariant}>{t('sm_add_waiting')}</T>
                    </View>
                  )}
                  <NoteText>{t('sm_add_waiting_hint')}</NoteText>
                  <NoteText>{t('sm_add_admin')}</NoteText>
                  {late ? <SaveButton label={t('sm_add_keep')} onPress={() => setLate(false)} /> : null}
                  {saved ? <SaveButton label={t('sm_add_restore')} tone="error" onPress={undo} /> : null}
                  {imei ? <SaveButton label={t('sm_add_revert')} tone="error" onPress={back} /> : null}
                </View>
              )
            ) : null}
            {phase === 'ready' || phase === 'waiting' ? <SaveButton label={t('sm_add_other_device')} onPress={() => { setPhase('pick'); setPicked(null); setInfo(null); }} /> : null}
          </>
        )}
      </FormBox>
    </Page>
  );
}
