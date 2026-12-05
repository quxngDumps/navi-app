// Navi Safety: single-purpose Bluetooth tool to switch nearby EView devices from the device maker's
// server (vendorServer) to ours (ourServer). Both addresses come from .env through app.config.
// Reuses the tested EView BLE protocol in src/smart/ble/ without exposing any other BLE settings.
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { toast } from '@/components/Toast';
import { PhIcon } from '@/components/safety/PhIcon';
import {
  SafetyCard,
  SafetyScreen,
  SafetyGlyph,
  SafetySectionLabel,
  SafetyStackHeader,
  SafetySymbolBox,
} from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { StateView } from '@/components/safety/StateView';
import { Banner, Txt } from '@/components/ui';
import { useDevices, useWaitingDevices } from '@/hooks/queries';
import { needsSetup } from '@/lib/deviceSetup';
import { useAccount } from '@/session/session';
import { sameServer } from '@/smart/ble/frame';
import {
  backupFor,
  inspect,
  ourServer,
  pointAt,
  restore,
  revertToVendor,
  ringDevice,
  SetupError,
  vendorServer,
  type Inspection,
  type PointOutcome,
} from '@/smart/ble/setup';
import { useBleProbe, type Nearby } from '@/smart/ble/useBleProbe';
import { TOUCH, useTheme } from '@/theme';


type Phase = 'pick' | 'checking' | 'ready' | 'writing' | 'waiting';

export default function BleServerScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { canConfigure, canSetupDevices } = useAccount();
  const probe = useBleProbe();
  // "None found" only after a scan has run; before that the intro banner says what to do.
  const [scanned, setScanned] = useState(false);
  const scan = () => {
    setScanned(true);
    void probe.scan();
  };
  const waiting = useWaitingDevices();
  const allDevices = useDevices();

  const [phase, setPhase] = useState<Phase>('pick');
  const [picked, setPicked] = useState<Nearby | null>(null);
  const [info, setInfo] = useState<Inspection | null>(null);
  const [problem, setProblem] = useState('');
  const [ringingId, setRingingId] = useState<string | null>(null);
  const [unconfirmedWrite, setUnconfirmedWrite] = useState(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const target = ourServer();
  const oem = vendorServer();

  // Poll the waiting list while waiting for the newly pointed device to report in.
  const waitingRefetch = waiting.refetch;
  const allRefetch = allDevices.refetch;
  useEffect(() => {
    if (phase !== 'waiting') return;
    const timer = setInterval(() => {
      void waitingRefetch();
      void allRefetch();
    }, 10_000);
    return () => clearInterval(timer);
  }, [phase, waitingRefetch, allRefetch]);

  if (!canConfigure) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('ble_srv_header')} />}>
        <StateView icon="lock" title={t('ble_srv_title')} text={t('settings_not_allowed')} />
      </SafetyScreen>
    );
  }

  const probeError =
    probe.trouble === 'denied'
      ? t('ble_srv_denied')
      : probe.trouble === 'off'
        ? t('ble_srv_off')
        : probe.trouble === 'failed'
          ? probe.troubleText
          : null;

  const imei = info?.imei ?? null;
  const waitingMatch = imei ? (waiting.data ?? []).find(d => d.id === imei) ?? null : null;
  const assignedMatch = imei ? (allDevices.data ?? []).find(d => d.id === imei) ?? null : null;
  const arrived = waitingMatch ?? assignedMatch;
  const savedBackup = imei ? backupFor(imei) : null;
  const alreadyOurs = !!info && sameServer(info.server, target);
  const onOem = !!info && sameServer(info.server, oem);
  const busy = phase === 'checking' || phase === 'writing';

  const errorText = (e: unknown) =>
    e instanceof SetupError
      ? t(e.problem === 'denied' ? 'ble_srv_denied' : 'ble_srv_off')
      : e instanceof Error
        ? e.message
        : String(e);

  const handleRing = (device: Nearby) => {
    if (ringingId || busy) return;
    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
    setRingingId(device.id);
    ringDevice(device.id)
      .then(
        outcome => {
          if (!mounted.current) return;
          toast(
            t(
              outcome === 'ringing'
                ? 'ble_srv_ring_sent'
                : outcome === 'sent'
                  ? 'ble_srv_ring_unconfirmed'
                  : 'ble_srv_ring_refused',
              { name: device.name },
            ),
            outcome === 'refused',
          );
        },
        e => {
          if (!mounted.current) return;
          toast(
            e instanceof SetupError
              ? t(e.problem === 'denied' ? 'ble_srv_denied' : 'ble_srv_off')
              : t('ble_srv_ring_failed', { name: device.name }),
            true,
          );
        },
      )
      .finally(() => {
        if (mounted.current) setRingingId(null);
      });
  };

  const handlePick = (device: Nearby) => {
    void Promise.resolve(Haptics.selectionAsync()).catch(() => undefined);
    setPicked(device);
    setInfo(null);
    setProblem('');
    setUnconfirmedWrite(false);
    setPhase('checking');
    inspect(device.id).then(
      found => {
        if (!mounted.current) return;
        setInfo(found);
        setPhase(found.server && sameServer(found.server, target) ? 'waiting' : 'ready');
      },
      e => {
        if (!mounted.current) return;
        setProblem(errorText(e));
        setPhase('pick');
      },
    );
  };

  const finishWrite = (outcome: PointOutcome) => {
    if (!mounted.current) return;
    if (outcome === 'refused') {
      toast(t('ble_srv_refused'), true);
      setPhase('ready');
      return;
    }
    if (outcome === 'mismatch') {
      toast(t('ble_srv_mismatch'), true);
      setPhase('ready');
      return;
    }
    void Promise.resolve(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => undefined);
    setUnconfirmedWrite(outcome === 'unconfirmed');
    setInfo(prev => (prev ? { ...prev, server: target } : prev));
    toast(t(outcome === 'unconfirmed' ? 'ble_srv_unconfirmed' : 'ble_srv_saved'));
    setPhase('waiting');
  };

  const handleSwitch = () => {
    if (!picked || !info?.imei) return;
    const deviceImei = info.imei;
    Alert.alert(t('ble_srv_confirm_title'), t('ble_srv_confirm_body'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('ble_srv_switch'),
        onPress: () => {
          setProblem('');
          setPhase('writing');
          pointAt(picked.id, deviceImei, info.server, target).then(finishWrite, e => {
            if (!mounted.current) return;
            setProblem(errorText(e));
            setPhase('ready');
          });
        },
      },
    ]);
  };

  const handleRestore = () => {
    if (!picked || !imei) return;
    setProblem('');
    setPhase('writing');
    restore(picked.id, imei).then(
      outcome => {
        if (!mounted.current) return;
        if (outcome === 'saved') {
          toast(t('ble_srv_restored'));
          setInfo(prev => (prev ? { ...prev, server: savedBackup } : prev));
          setPhase('ready');
        } else {
          toast(t('ble_srv_failed_save'), true);
          setPhase('waiting');
        }
      },
      e => {
        if (!mounted.current) return;
        setProblem(errorText(e));
        setPhase('waiting');
      },
    );
  };

  const handleRevertOem = () => {
    if (!picked || !imei) return;
    Alert.alert(t('ble_srv_revert_title'), t('ble_srv_revert_body'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('ble_srv_revert'),
        style: 'destructive',
        onPress: () => {
          setProblem('');
          setPhase('writing');
          revertToVendor(picked.id, imei).then(
            outcome => {
              if (!mounted.current) return;
              if (outcome === 'refused') toast(t('ble_srv_refused'), true);
              else if (outcome === 'mismatch') toast(t('ble_srv_mismatch'), true);
              else {
                toast(t('ble_srv_reverted'));
                setInfo(prev => (prev ? { ...prev, server: oem } : prev));
              }
              setPhase('ready');
            },
            e => {
              if (!mounted.current) return;
              setProblem(errorText(e));
              setPhase('ready');
            },
          );
        },
      },
    ]);
  };

  const resetToPick = () => {
    setPhase('pick');
    setPicked(null);
    setInfo(null);
    setProblem('');
    setUnconfirmedWrite(false);
  };

  return (
    <SafetyScreen
      header={
        <SafetyStackHeader
          title={t('ble_srv_header')}
          right={
            phase === 'pick' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('ble_srv_scan')}
                disabled={probe.scanning}
                onPress={scan}
                style={[styles.headerBtn, { backgroundColor: c.surface, borderColor: c.border }]}
                className="active:opacity-75"
              >
                <PhIcon name="refresh" size={18} color={c.title} />
              </Pressable>
            ) : undefined
          }
        />
      }
    >
      {/* Target Server Reference Card */}
      <SafetyCard padding={14} style={styles.targetCard}>
        <SafetySymbolBox icon="bluetooth" tone="navy" size={38} />
        <View style={styles.flex}>
          <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>
            {t('ble_srv_target_label')}
          </Txt>
          <Txt weight="bold" numberOfLines={1} style={[styles.numerals, { color: c.title, fontSize: 15 }]}>
            {t('navicare_server')}
          </Txt>
        </View>
      </SafetyCard>

      {phase === 'pick' ? (
        <>
          <Banner tone="info" text={t('ble_srv_intro')} />

          <SafetyActionBtn
            variant="primary"
            icon="bluetooth"
            label={probe.scanning ? t('ble_srv_scanning') : t('ble_srv_scan')}
            busy={probe.scanning}
            onPress={scan}
          />

          {probeError || problem ? <Banner tone="warn" text={probeError ?? problem} /> : null}

          {probe.devices.length ? (
            <View>
              <SafetySectionLabel icon="watch" label={`${t('ble_srv_header')} (${probe.devices.length})`} />
              <SafetyCard>
                {probe.devices.map((d, idx) => {
                  const isRinging = ringingId === d.id;
                  return (
                    <View
                      key={d.id}
                      style={[styles.deviceRow]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${d.name}, ${d.rssi} dBm`}
                        onPress={() => handlePick(d)}
                        className="active:opacity-75"
                        style={styles.deviceMain}
                      >
                        <SafetyGlyph icon="watch" tone="navy" width={32} size={24} />
                        <View style={styles.flex}>
                          <Txt weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 15 }}>
                            {d.name}
                          </Txt>
                          <Txt variant="caption" style={[styles.numerals, { color: c.text2 }]}>
                            {`${d.rssi} dBm`}
                          </Txt>
                        </View>
                        <PhIcon name="next" size={16} color={c.text2} />
                      </Pressable>
                      {!probe.scanning ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t('ble_srv_ring')} ${d.name}`}
                          disabled={!!ringingId}
                          onPress={() => handleRing(d)}
                          className="active:opacity-75"
                          style={[styles.ringBtn, { backgroundColor: c.surface2, borderColor: c.borderStrong }]}
                        >
                          {isRinging ? (
                            <ActivityIndicator size="small" color={c.accent} />
                          ) : (
                            <PhIcon name="bell" size={16} color={c.title} />
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </SafetyCard>
            </View>
          ) : scanned && !probe.scanning && !probeError ? (
            <StateView icon="bluetooth" title={t('ble_srv_none')} />
          ) : null}
        </>
      ) : (
        <>
          <SafetyCard padding={16} style={styles.inspectCard}>
            <View style={styles.inspectHead}>
              <SafetySymbolBox icon="watch" tone={alreadyOurs ? 'ok' : 'navy'} size={40} />
              <View style={styles.flex}>
                <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 16 }}>
                  {picked?.name}
                </Txt>
                {busy ? (
                  <View style={styles.busyLine} accessibilityLiveRegion="polite">
                    <ActivityIndicator size="small" color={c.accent} />
                    <Txt variant="caption" style={{ color: c.text2 }}>
                      {t(phase === 'checking' ? 'ble_srv_checking' : 'ble_srv_writing')}
                    </Txt>
                  </View>
                ) : info ? (
                  <Txt
                    variant="caption"
                    weight="medium"
                    style={{ color: alreadyOurs ? c.ok : onOem ? c.warn : c.text2 }}
                  >
                    {alreadyOurs ? t('ble_srv_already') : onOem ? t('ble_srv_oem') : t('ble_srv_other')}
                  </Txt>
                ) : null}
              </View>
            </View>

            {info ? (
              <View style={[styles.metaBox, { borderTopColor: c.surface2 }]}>
                <View style={styles.metaRow}>
                  <Txt variant="caption" style={{ color: c.text2 }}>
                    {t('ble_srv_imei')}
                  </Txt>
                  <Txt weight="semibold" style={[styles.numerals, { color: c.title, fontSize: 14 }]}>
                    {info.imei ?? t('ble_srv_unknown')}
                  </Txt>
                </View>
                <View style={styles.metaRow}>
                  <Txt variant="caption" style={{ color: c.text2 }}>
                    {t('ble_srv_current')}
                  </Txt>
                  <Txt
                    weight="semibold"
                    numberOfLines={1}
                    style={[styles.numerals, { color: alreadyOurs ? c.ok : c.title, fontSize: 14 }]}
                  >
                    {onOem ? t('ble_srv_status_default') : info.server ? (alreadyOurs ? t('navicare_server') : t('ble_srv_other_short')) : t('ble_srv_unknown')}
                  </Txt>
                </View>
              </View>
            ) : null}
          </SafetyCard>

          {problem ? <Banner tone="warn" text={problem} /> : null}

          {phase === 'ready' && info ? (
            <View style={styles.actions}>
              {info.imei && !alreadyOurs ? (
                <SafetyActionBtn
                  variant="primary"
                  icon="bluetooth"
                  label={t('ble_srv_switch')}
                  onPress={handleSwitch}
                />
              ) : null}
              {info.imei && info.server && !onOem ? (
                <SafetyActionBtn variant="dangerSoft" label={t('ble_srv_revert')} onPress={handleRevertOem} />
              ) : null}
            </View>
          ) : null}

          {phase === 'waiting' ? (
            arrived ? (
              <View style={styles.actions}>
                <SafetyCard padding={14} style={[styles.statusCard, { borderColor: c.ok }]}>
                  <SafetySymbolBox icon="check" tone="ok" size={36} />
                  <View style={styles.flex}>
                    <Txt weight="bold" style={{ color: c.ok, fontSize: 15 }}>
                      {t('ble_srv_arrived')}
                    </Txt>
                    <Txt variant="caption" style={[styles.numerals, { color: c.text2 }]}>
                      {arrived.id}
                    </Txt>
                  </View>
                </SafetyCard>
                {waitingMatch && canSetupDevices && needsSetup(waitingMatch) ? (
                  <SafetyActionBtn
                    variant="primary"
                    icon="watch"
                    label={t('ble_srv_open_setup')}
                    onPress={() => router.replace({ pathname: '/device-setup', params: { device: waitingMatch.id } })}
                  />
                ) : waitingMatch ? (
                  <SafetyActionBtn
                    variant="primary"
                    icon="watch"
                    label={t('ble_srv_open_new')}
                    onPress={() => router.replace('/new-devices')}
                  />
                ) : (
                  <SafetyActionBtn
                    variant="primary"
                    icon="user"
                    label={t('ble_srv_open_worker')}
                    onPress={() => router.replace({ pathname: '/worker', params: { id: arrived.id } })}
                  />
                )}
              </View>
            ) : (
              <View style={styles.actions}>
                <SafetyCard padding={14} style={styles.statusCard}>
                  <ActivityIndicator size="small" color={c.accent} />
                  <View style={styles.flex}>
                    <Txt weight="semibold" style={{ color: c.title, fontSize: 14 }}>
                      {t('ble_srv_waiting')}
                    </Txt>
                    <Txt variant="caption" style={{ color: c.text2 }}>
                      {unconfirmedWrite ? t('ble_srv_unconfirmed') : t('ble_srv_waiting_hint')}
                    </Txt>
                  </View>
                </SafetyCard>
                {savedBackup ? (
                  <SafetyActionBtn variant="outline" label={t('ble_srv_restore')} onPress={handleRestore} />
                ) : null}
                {imei ? (
                  <SafetyActionBtn variant="dangerSoft" label={t('ble_srv_revert')} onPress={handleRevertOem} />
                ) : null}
              </View>
            )
          ) : null}

          {phase === 'ready' || phase === 'waiting' ? (
            <SafetyActionBtn variant="outline" label={t('ble_srv_another')} onPress={resetToPick} />
          ) : null}
        </>
      )}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  deviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 12,
  },
  deviceMain: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH + 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  ringBtn: {
    borderWidth: 1,
    width: 40,
    height: 40,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectCard: { gap: 14 },
  inspectHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  busyLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  metaBox: { paddingTop: 12, gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { gap: 10 },
});
