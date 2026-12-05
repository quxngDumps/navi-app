// Demo mode only: raise a sample incident (fall, SOS, no motion) for one worker so the whole app reacts live.
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ensureChannels, permissionState, postNotice, requestPermission } from '@/alerts/notify';
import { alarmNotice } from '@/alerts/check';
import { DEFAULT_PREFS } from '@/alerts/prefs';
import type { Alarm } from '@/api/schemas';
import { demoPhotoFor } from '@/api/fake/demoPhotos';
import { FakeApi } from '@/api/fake/fakeApi';
import { Avatar } from '@/components/parts';
import { clockTime } from '@/components/safety/incidentDisplay';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { Banner, Txt } from '@/components/ui';
import { useDevices } from '@/hooks/queries';
import { tr } from '@/i18n';
import { isRadar } from '@/lib/family';
import { wearerName } from '@/lib/wearerIdentity';
import { useSession } from '@/session/session';
import { useProfiles } from '@/state/profiles';
import { useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

const KINDS: { kind: 'FALL' | 'SOS' | 'NO_MOTION' | 'LOW_BATTERY'; label: 'sim_fall' | 'sim_sos' | 'sim_still' | 'sim_lowbat'; icon: PhName }[] = [
  { kind: 'FALL', label: 'sim_fall', icon: 'fall' },
  { kind: 'SOS', label: 'sim_sos', icon: 'siren' },
  { kind: 'NO_MOTION', label: 'sim_still', icon: 'walk' },
  { kind: 'LOW_BATTERY', label: 'sim_lowbat', icon: 'batteryLow' },
];

export default function Simulate() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { session } = useSession();
  const devices = useDevices();
  const profiles = useProfiles();
  const qc = useQueryClient();
  const [who, setWho] = useState<string | null>(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]['kind']>('FALL');
  const [done, setDone] = useState<string | null>(null);
  const [notified, setNotified] = useState<'sent' | 'denied' | null>(null);

  const api = session.status === 'signedIn' && session.api instanceof FakeApi ? session.api : null;
  const people = useMemo(
    () => (devices.data ?? []).filter(d => !isRadar(d)).map(d => ({
      id: d.id,
      name: wearerName(t, d, profiles.wearers),
      team: d.team ?? '',
      photo: profiles.wearers[d.id]?.photo ?? demoPhotoFor(d.id),
    })),
    [devices.data, profiles.wearers, t],
  );
  const chosen = who ?? people[0]?.id ?? null;

  const create = () => {
    if (!api || !chosen) return;
    api.simulateIncident(chosen, kind);
    setDone(people.find(p => p.id === chosen)?.name ?? '');
    void qc.invalidateQueries();
  };

  // Posts only the notification for the chosen kind, as the alert check would, so each sound can be heard without a popup.
  const notifyOnly = async () => {
    const device = devices.data?.find(d => d.id === chosen);
    if (!device) return;
    if ((await permissionState()) !== 'granted' && (await requestPermission(tr)) !== 'granted') return setNotified('denied');
    await ensureChannels(tr);
    const alarm = { id: `sim-${kind}`, device: device.id, ts: new Date().toISOString(), kind, lat: null, lon: null, status: '00000000' } as Alarm;
    const all = { ...DEFAULT_PREFS, sos: true, fall: true, lowbat: true, still: true };
    const notice = alarmNotice(tr, device, alarm, all, ts => clockTime(ts), Date.now());
    if (notice) await postNotice({ ...notice, id: `sim-${kind}` });
    setNotified('sent');
  };

  return (
    <SafetyScreen
      header={<SafetyStackHeader title={t('sim_title')} />}
      footer={
        api ? (
          <View style={styles.footerBtns}>
            <SafetyActionBtn variant="primary" label={t('sim_go')} disabled={!chosen} onPress={create} style={styles.flex} />
            {done ? <SafetyActionBtn variant="outline" label={t('tab_home')} onPress={() => router.navigate('/')} style={styles.flex} /> : null}
          </View>
        ) : undefined
      }
    >
      {!api ? null : (
        <>
          <Banner tone="info" text={t('sim_note')} />

          <View>
            <SafetySectionLabel icon="users" label={t('sim_who')} />
            <SafetyCard>
              {people.map((p, i) => {
                const selected = p.id === chosen;
                return (
                  <Pressable
                    key={p.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={p.name}
                    onPress={() => { setWho(p.id); setDone(null); }}
                    style={[
                      styles.row,
                      selected && { backgroundColor: c.accentWeak },
                    ]}
                    className="active:opacity-75"
                  >
                    <Avatar name={p.name} uri={p.photo} size={38} />
                    <View style={styles.flex}>
                      <Txt weight="semibold" numberOfLines={1} style={{ color: c.title }}>{p.name}</Txt>
                      {p.team ? <Txt variant="caption" style={{ color: c.text2, fontSize: 12.5 }}>{p.team}</Txt> : null}
                    </View>
                    <View style={[styles.radio, { borderColor: selected ? c.accent : c.borderStrong, backgroundColor: selected ? c.accent : c.surface }]}>
                      {selected ? <PhIcon name="check" size={12} color={c.onAccent} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </SafetyCard>
          </View>

          <View>
            <SafetySectionLabel icon="siren" label={t('sim_what')} />
            <View style={styles.kinds}>
              {KINDS.map(k => {
                const selected = k.kind === kind;
                return (
                  <Pressable
                    key={k.kind}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={t(k.label)}
                    onPress={() => { setKind(k.kind); setDone(null); setNotified(null); }}
                    style={[
                      styles.kind,
                      {
                        backgroundColor: selected ? c.sosWeak : c.surface,
                        borderColor: selected ? c.sosFill : c.border,
                      },
                    ]}
                    className="active:opacity-75"
                  >
                    <PhIcon name={k.icon} size={18} color={selected ? c.sosText : c.title} fill={selected && k.icon === 'siren'} />
                    <Txt variant="caption" weight="bold" style={{ color: selected ? c.sosText : c.title, textAlign: 'center', fontSize: 12.5 }}>
                      {t(k.label)}
                    </Txt>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <SafetyActionBtn variant="outline" label={t('sim_notify')} onPress={() => void notifyOnly().catch(() => setNotified('denied'))} />
          {notified ? <Banner tone="info" text={t(notified === 'sent' ? 'sim_notified' : 'sim_notify_denied')} /> : null}
          {done ? <Banner tone="info" text={t('sim_done', { name: done })} /> : null}
        </>
      )}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, minHeight: 58 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: {
    flex: 1,
    minHeight: 68,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 6,
  },
  footerBtns: { flexDirection: 'row', gap: 10 },
});
