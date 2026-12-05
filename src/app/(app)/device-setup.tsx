// Navi Safety, stage 1 of the two-stage onboarding: a platform administrator gives a new device to a company.
// One screen, one decision: the device card and a company picker. The company assigns the wearer when it signs in
// (stage 2, /assign-wearer). Several waiting devices run one after another ("Thiết bị i/n").
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { DeviceLoadState } from '@/components/QueryRecovery';
import { toast } from '@/components/Toast';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { impactLight, notifyError, notifySuccess, OptionGrid, RingButton, SetupInput } from '@/components/safety/SetupParts';
import { StateView } from '@/components/safety/StateView';
import { Banner, Txt } from '@/components/ui';
import { qk, useCompanies, useDevicesToSetup } from '@/hooks/queries';
import { useRingDevice } from '@/hooks/useRingDevice';
import { ago, errorMessage } from '@/lib/format';
import { useAccount, useApi } from '@/session/session';
import { getSetupWhere, rememberSetupWhere } from '@/state/setupWhere';
import { TOUCH, useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

const HAIR = StyleSheet.hairlineWidth;

export default function DeviceSetup() {
  const { t } = useTranslation();
  const { canSetupDevices } = useAccount();
  const { device: only } = useLocalSearchParams<{ device?: string }>();
  const pending = useDevicesToSetup();
  // Devices put off with "Để sau" during this visit; they come back the next time the screen opens.
  const [later, setLater] = useState<string[]>([]);
  const [given, setGiven] = useState(0);
  const list = pending.data ?? [];
  const queue = only ? list.filter(d => d.id === only) : list.filter(d => !later.includes(d.id));
  const current = queue[0];
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!canSetupDevices) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('nd_title')} />}>
        <StateView icon="lock" title={t('nd_title')} text={t('nd_admins_only')} />
      </SafetyScreen>
    );
  }
  if (pending.isLoading) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('nd_title')} />}>
        <DeviceLoadState loading error={null} retry={() => void pending.refetch()} busy />
      </SafetyScreen>
    );
  }
  // A failed load is not "all done": say it failed and offer to try again.
  if (pending.isError && !pending.data) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('nd_title')} />}>
        <DeviceLoadState loading={false} error={pending.error} retry={() => void pending.refetch()} busy={pending.isFetching} />
      </SafetyScreen>
    );
  }
  if (!current) {
    return (
      <SafetyScreen
        header={<SafetyStackHeader title={t('nd_title')} />}
        footer={<SafetyActionBtn variant="primary" label={t('back')} onPress={leave} />}
      >
        <StateView icon="check" title={t('nd_all_done')} />
      </SafetyScreen>
    );
  }
  const handled = given + later.length;
  return (
    <GiveForm
      key={current.id}
      device={current}
      index={handled + 1}
      total={handled + queue.length}
      onLater={() => {
        if (only || queue.length <= 1) leave();
        else setLater(l => [...l, current.id]);
      }}
      onDone={() => {
        setGiven(n => n + 1);
        if (only) leave();
      }}
    />
  );
}

function GiveForm({
  device,
  index,
  total,
  onLater,
  onDone,
}: {
  device: Device;
  index: number;
  total: number;
  onLater: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const api = useApi();
  const qc = useQueryClient();
  const companies = useCompanies();
  const ringer = useRingDevice(device.id);
  const [chosen, setChosen] = useState<number | null>(getSetupWhere().companyId ?? null);
  const [newCompany, setNewCompany] = useState('');
  const [busy, setBusy] = useState(false);

  const companyList = companies.data ?? [];
  // Exactly one company leaves nothing to choose; a remembered company that no longer exists falls back to "none".
  const companyId = companyList.some(x => x.id === chosen) ? chosen : companyList.length === 1 ? companyList[0]!.id : null;
  const companyName = companyList.find(x => x.id === companyId)?.name ?? '';

  const refresh = async () => {
    await Promise.all([qk.devices, qk.people, qk.teams, qk.companies].map(key => qc.invalidateQueries({ queryKey: key })));
  };

  const createCompany = async () => {
    if (busy || !newCompany.trim()) return;
    setBusy(true);
    try {
      const id = await api.companySave(newCompany.trim());
      await qc.invalidateQueries({ queryKey: qk.companies });
      setChosen(id);
      setNewCompany('');
      notifySuccess();
    } catch (e) {
      notifyError();
      toast(e instanceof Error && e.message === 'name_taken' ? t('nd_company_taken') : errorMessage(t, e), true);
    } finally {
      setBusy(false);
    }
  };

  // device_company moves the device, and its holder and the holder's other devices if it has one: the company gives it a
  // wearer when somebody there signs in.
  const give = async () => {
    if (busy || companyId === null) return;
    setBusy(true);
    try {
      await api.deviceCompany(device.id, companyId);
      rememberSetupWhere({ companyId });
      notifySuccess();
      toast(t('nd_assigned', { company: companyName }));
      await refresh();
      onDone();
    } catch (e) {
      notifyError();
      toast(errorMessage(t, e), true);
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert(t('nd_remove_q', { id: device.id }), t('nd_remove_d'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('nd_remove_ok'),
        style: 'destructive',
        onPress: () =>
          void (async () => {
            setBusy(true);
            try {
              await api.deviceDelete(device.id);
              notifySuccess();
              toast(t('nd_removed'));
              await refresh();
              onDone();
            } catch (e) {
              notifyError();
              toast(errorMessage(t, e), true);
            } finally {
              setBusy(false);
            }
          })(),
      },
    ]);

  const eview = device.protocol === 'eview';
  const type = eview ? null : t('nd_t_reachfar');
  const lowBat = device.battery !== null && device.battery <= 20;
  const specs: { icon: PhName; label: string; value: string; warn?: boolean }[] = [
    ...(type ? [{ icon: 'watch' as PhName, label: t('nd_f_type'), value: type }] : []),
    { icon: 'clock', label: t('nd_f_seen'), value: ago(t, device.last_seen) },
    ...(device.battery !== null ? [{ icon: (lowBat ? 'batteryLow' : 'batteryFull') as PhName, label: t('nd_f_battery'), value: `${device.battery}%`, warn: lowBat }] : []),
  ];

  return (
    <SafetyScreen
      keyboardAvoiding
      header={<SafetyStackHeader title={t('nd_title')} subtitle={total > 1 ? t('nd_progress', { i: index, n: total }) : undefined} />}
      footer={
        <View style={styles.footerRow}>
          <SafetyActionBtn variant="outline" label={t('nd_later')} onPress={onLater} style={styles.footerSecondary} />
          <SafetyActionBtn
            variant="primary"
            label={t('nd_finish_company')}
            disabled={companyId === null}
            busy={busy}
            onPress={() => void give()}
            style={styles.footerPrimary}
          />
        </View>
      }
    >
      <SafetyCard>
        <View style={styles.deviceHero}>
          <SafetySymbolBox icon="watch" tone="navy" size={44} />
          <View style={styles.flex}>
            <Txt variant="h3" selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68} style={[styles.imeiHero, { color: c.title }]}>
              {`IMEI: ${device.id}`}
            </Txt>
            <Txt variant="caption" style={{ color: c.text2 }}>{t('nd_found')}</Txt>
          </View>
        </View>
        <View style={[styles.specsWrap, { borderTopColor: c.border }]}>
          {specs.map((row, idx) => (
            <View key={row.label} style={[styles.specRow, idx > 0 && { borderTopWidth: HAIR, borderTopColor: c.surface2 }]}>
              <View style={styles.specLeft}>
                <PhIcon name={row.icon} size={15} color={row.warn ? c.warn : c.text2} />
                <Txt variant="caption" style={{ color: c.text2 }}>{row.label}</Txt>
              </View>
              <Txt variant="caption" weight="semibold" style={[styles.numerals, styles.specVal, { color: row.warn ? c.warn : c.title }]}>{row.value}</Txt>
            </View>
          ))}
        </View>
        <View style={[styles.ringBar, { borderTopColor: c.border }]}>
          <RingButton
            label={t('nd_find_this')}
            ringing={ringer.ringing}
            done={ringer.done}
            onPress={() => {
              impactLight();
              ringer.ring();
            }}
          />
          {ringer.done ? (
            <Txt variant="caption" style={[styles.ringDoneNote, { color: c.ok }]} accessibilityLiveRegion="polite">{t('nd_ring_done')}</Txt>
          ) : null}
        </View>
      </SafetyCard>

      {typeof device.person_id === 'number' ? <Banner tone="warn" text={t('assign_company_warn')} /> : null}

      <SafetyCard padding={16} style={styles.formCard}>
        <View style={styles.formHeader}>
          <Txt variant="h3" accessibilityRole="header" style={[styles.cardTitle, { color: c.title }]}>{t('nd_where_company')}</Txt>
          <Txt variant="caption" style={{ color: c.text2 }}>{t('nd_company_only_d')}</Txt>
        </View>
        {companies.isLoading ? null : companyList.length === 0 ? (
          <>
            <Banner text={t('nd_no_company')} />
            <SetupInput label={t('nd_new_company_label')} value={newCompany} onChangeText={setNewCompany} maxLength={60} />
            <SafetyActionBtn variant="outline" label={t('nd_new_company')} disabled={!newCompany.trim()} busy={busy} onPress={() => void createCompany()} />
          </>
        ) : (
          <OptionGrid
            label={t('nd_f_company')}
            value={companyId === null ? '' : String(companyId)}
            onChange={v => setChosen(Number(v))}
            options={companyList.map(x => ({ value: String(x.id), label: x.name }))}
            columns={companyList.length > 6 ? 2 : 1}
          />
        )}
        {companies.isError ? <Banner tone="bad" text={errorMessage(t, companies.error)} /> : null}
      </SafetyCard>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('nd_remove')}
        disabled={busy}
        onPress={remove}
        className="active:opacity-70"
        style={[styles.removeBtn, busy && { opacity: 0.45 }]}
      >
        <PhIcon name="trash" size={16} color={c.sosText} />
        <Txt variant="caption" weight="semibold" style={{ color: c.sosText, fontSize: 13.5 }}>{t('nd_remove')}</Txt>
      </Pressable>
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  deviceHero: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  imeiHero: { fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'], marginBottom: 2 },
  specsWrap: { borderTopWidth: HAIR },
  specRow: { paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  specLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  specVal: { fontSize: 13.5, lineHeight: 18, flexShrink: 1, textAlign: 'right' },
  ringBar: { borderTopWidth: HAIR, padding: 14, gap: 8 },
  ringDoneNote: { fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  removeBtn: { minHeight: TOUCH, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  formCard: { gap: 14 },
  formHeader: { gap: 4 },
  cardTitle: { fontSize: 17, lineHeight: 22 },
  footerRow: { flexDirection: 'row', gap: 10 },
  footerSecondary: { flex: 1 },
  footerPrimary: { flex: 1.5 },
});
