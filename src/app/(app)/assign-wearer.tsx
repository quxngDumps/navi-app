// Navi Safety, stage 2 of the two-stage onboarding: the company gives a wearer to a device it already owns.
// One screen per device with a queue ("Thiết bị i/n"): top mode switcher ("Chọn nhân sự" | "Thêm người mới"),
// contacts-style hairline picker rows, immediate collapse upon selection so "Đội nào?" stays visible above the fold,
// and an optional team selector that starts from the selected person's own team.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import type { Device, Person } from '@/api/schemas';
import { DeviceLoadState } from '@/components/QueryRecovery';
import { toast } from '@/components/Toast';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetySegmented, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { impactLight, notifyError, notifySuccess, OptionGrid, PersonPickerRow, RingButton, SetupInput, tickHaptic } from '@/components/safety/SetupParts';
import { StateView } from '@/components/safety/StateView';
import { Banner, Txt } from '@/components/ui';
import { qk, usePeople, useTeams, useWearerQueue } from '@/hooks/queries';
import { matchesSearch } from '@/i18n/search';
import { useRingDevice } from '@/hooks/useRingDevice';
import { ago, errorMessage } from '@/lib/format';
import { deviceTail, holdsNoDevice } from '@/lib/wearerQueue';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { useAccount, useApi } from '@/session/session';
import { TOUCH, useTheme } from '@/theme';
import { enterFade, useReducedMotion } from '@/theme/motion';

const NO_TEAM = 'none';
const HAIR = StyleSheet.hairlineWidth;

export default function AssignWearer() {
  const { t } = useTranslation();
  const { canAssignWearers } = useAccount();
  const { device: only } = useLocalSearchParams<{ device?: string }>();
  const queue = useWearerQueue();
  // Devices put off with "Để sau" during this visit; they come back the next time the screen opens.
  const [later, setLater] = useState<string[]>([]);
  // Devices given a wearer during this visit: they leave the queue at once, before the refetch says so.
  const [done, setDone] = useState<string[]>([]);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const header = <SafetyStackHeader title={t('aw_title')} />;

  if (!canAssignWearers) {
    return (
      <SafetyScreen header={header}>
        <StateView icon="lock" title={t('aw_title')} text={t('aw_not_allowed')} />
      </SafetyScreen>
    );
  }
  if (queue.data === undefined) {
    return (
      <SafetyScreen header={header}>
        <DeviceLoadState
          loading={queue.isLoading}
          error={queue.isError ? queue.error : null}
          retry={() => void Promise.all([queue.devices.refetch(), queue.people.refetch()])}
          busy={queue.devices.isFetching || queue.people.isFetching}
        />
      </SafetyScreen>
    );
  }
  const list = queue.data;
  const open = list.filter(d => !done.includes(d.id));
  const waiting = only ? open.filter(d => d.id === only) : open.filter(d => !later.includes(d.id));
  const current = waiting[0];
  if (!current) {
    return (
      <SafetyScreen header={header} footer={<SafetyActionBtn variant="primary" label={t('back')} onPress={leave} />}>
        <StateView icon="check" title={t('aw_all_done')} />
      </SafetyScreen>
    );
  }
  const handled = done.length + later.length;
  return (
    <WearerForm
      key={current.id}
      device={current}
      index={handled + 1}
      total={handled + waiting.length}
      onLater={() => {
        if (only || waiting.length <= 1) leave();
        else setLater(l => [...l, current.id]);
      }}
      onDone={() => {
        setDone(l => [...l, current.id]);
        if (only) leave();
      }}
    />
  );
}

function WearerForm({ device, index, total, onLater, onDone }: { device: Device; index: number; total: number; onLater: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const api = useApi();
  const qc = useQueryClient();
  const { account } = useAccount();
  const people = usePeople();
  const teams = useTeams();
  const ringer = useRingDevice(device.id);
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');
  const [personId, setPersonId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [team, setTeam] = useState(NO_TEAM);
  // The team of an existing person changes only when the user picks one: a team that has not loaded must never read as "none".
  const [teamTouched, setTeamTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const companyPeople = useMemo(
    () => (people.data ?? []).filter(p => p.company_id === null || p.company_id === device.company_id),
    [people.data, device.company_id],
  );
  const freeCount = useMemo(() => companyPeople.filter(holdsNoDevice).length, [companyPeople]);
  const list = useMemo(() => {
    const match = (p: Person) => matchesSearch(`${p.name} ${p.team ?? ''} ${p.phone ?? ''}`, search);
    const free = companyPeople.filter(p => holdsNoDevice(p) && match(p));
    const busyOnes = showAll ? companyPeople.filter(p => !holdsNoDevice(p) && match(p)) : [];
    return [...free, ...busyOnes];
  }, [companyPeople, search, showAll]);
  const teamList = useMemo(() => (teams.data ?? []).filter(x => x.company_id === device.company_id), [teams.data, device.company_id]);
  const person = companyPeople.find(p => p.id === personId) ?? null;

  const cleaned = cleanPhone(phone);
  const phoneBad = !!cleaned && !isPhone(cleaned);
  // A team lead may only use their own teams: the server refuses a person with no team (team_not_allowed).
  const needTeam = adding && account?.role === 'manager';
  const teamsReady = !teams.isLoading && !teams.isError;
  const needsTeamPicker = adding || (person !== null && person.team_id === null);
  const ready = adding
    ? !!name.trim() && !phoneBad && (!needTeam || team !== NO_TEAM) && teamsReady
    : person !== null && (person.team_id !== null || teamsReady);
  const teamOptions = [...(needTeam ? [] : [{ value: NO_TEAM, label: t('assign_no_team') }]), ...teamList.map(x => ({ value: String(x.id), label: x.name }))];
  const teamValue = teamOptions.some(o => o.value === team) ? team : needTeam ? '' : NO_TEAM;
  const sharesDevices = needsTeamPicker && !adding && !!person && person.devices.length > 0;

  const pick = (p: Person) => {
    tickHaptic();
    setPersonId(p.id);
    setAdding(false);
    setTeamTouched(false);
    // Start from the person's own team; they may change it.
    setTeam(p.team_id === null ? NO_TEAM : String(p.team_id));
  };
  const startAdding = () => {
    tickHaptic();
    setAdding(true);
    setPersonId(null);
    setTeam(NO_TEAM);
    setTeamTouched(false);
  };

  const save = async () => {
    if (busy || !ready) return;
    setBusy(true);
    const teamId = needsTeamPicker ? (teamValue === NO_TEAM || teamValue === '' ? null : Number(teamValue)) : (person?.team_id ?? null);
    const teamName =
      person && !needsTeamPicker
        ? person.team ?? (person.team_id !== null ? teamList.find(x => x.id === person.team_id)?.name ?? null : null)
        : teamId === null
          ? null
          : teamList.find(x => x.id === teamId)?.name ?? null;
    let who = '';
    let teamError: unknown = null;
    try {
      if (adding) {
        const p = await api.personSave({ name: name.trim(), phone: cleaned || undefined, team_id: teamId, company_id: device.company_id ?? undefined, devices: [device.id] });
        who = p.name;
      } else if (person) {
        await api.deviceAssign(device.id, person.id);
        who = person.name;
        // The server mirrors the holder's team onto every device they hold: only update team when picking one for a teamless worker.
        if (needsTeamPicker && teamTouched && teamId !== person.team_id) {
          try {
            await api.personSave({ id: person.id, name: person.name, phone: person.phone ?? undefined, notes: person.notes ?? undefined, team_id: teamId });
          } catch (e) {
            teamError = e;
          }
        }
      }
      notifySuccess();
      const label = t('device_tail', { tail: deviceTail(device.id) });
      if (teamError) toast(t('aw_team_failed', { e: errorMessage(t, teamError) }), true);
      else toast(teamName ? t('aw_done', { device: label, person: who, team: teamName }) : t('aw_done_no_team', { device: label, person: who }));
      onDone();
      await Promise.all([qk.devices, qk.people, qk.teams].map(key => qc.invalidateQueries({ queryKey: key })));
    } catch (e) {
      notifyError();
      toast(errorMessage(t, e), true);
    } finally {
      setBusy(false);
    }
  };

  const lowBat = device.battery !== null && device.battery <= 20;
  const seen = [ago(t, device.last_seen), device.battery !== null ? `${device.battery}%` : null].filter(Boolean).join(', ');
  const showSearch = showAll || freeCount > 0 || search.length > 0;

  return (
    <SafetyScreen
      keyboardAvoiding
      header={<SafetyStackHeader title={t('aw_title')} subtitle={total > 1 ? t('nd_progress', { i: index, n: total }) : undefined} />}
      footer={
        <View style={styles.footerRow}>
          <SafetyActionBtn variant="outline" label={t('nd_later')} onPress={onLater} style={styles.footerSecondary} />
          <SafetyActionBtn variant="primary" label={t('aw_save')} disabled={!ready} busy={busy} onPress={() => void save()} style={styles.footerPrimary} />
        </View>
      }
    >
      <SafetyCard>
        <View style={styles.deviceRow}>
          <SafetySymbolBox icon="watch" tone="navy" size={40} />
          <View style={styles.flex}>
            <Txt weight="semibold" numberOfLines={1} style={[styles.numerals, { color: c.title, fontSize: 16 }]}>
              {t('device_tail', { tail: deviceTail(device.id) })}
            </Txt>
            <Txt variant="caption" numberOfLines={1} style={[styles.numerals, { color: lowBat ? c.warn : c.text2 }]}>
              {seen}
            </Txt>
          </View>
          <RingButton
            label={t('nd_find')}
            compact
            ringing={ringer.ringing}
            done={ringer.done}
            onPress={() => {
              impactLight();
              ringer.ring();
            }}
          />
        </View>
        {ringer.done ? (
          <View style={[styles.ringDoneRow, { borderTopColor: c.border }]}>
            <Txt variant="caption" style={{ color: c.ok }} accessibilityLiveRegion="polite">
              {t('nd_ring_done')}
            </Txt>
          </View>
        ) : null}
      </SafetyCard>

      <View style={styles.whoSection}>
        <SafetySectionLabel label={t('aw_who')} />
        <SafetySegmented<'pick' | 'add'>
          label={t('aw_who')}
          value={adding ? 'add' : 'pick'}
          onChange={v => {
            if (v === 'add') startAdding();
            else setAdding(false);
          }}
          options={[
            { value: 'pick', icon: 'users', label: t('assign_pick') },
            { value: 'add', icon: 'plus', label: t('aw_add') },
          ]}
        />

        <Animated.View
          key={adding ? 'add' : person ? 'picked' : 'list'}
          entering={reduced ? undefined : enterFade}
        >
          {adding ? (
            <SafetyCard padding={16} style={styles.formCard}>
              <SetupInput
                label={t('assign_person_name')}
                value={name}
                onChangeText={setName}
                maxLength={40}
                autoCorrect={false}
                error={name.length > 0 && !name.trim() ? t('nd_v_name') : null}
              />
              <SetupInput
                label={t('nd_f_phone')}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                maxLength={20}
                placeholder="09xx xxx xxx"
                error={phoneBad ? t('phone_err') : null}
              />
            </SafetyCard>
          ) : person ? (
            <SafetyCard>
              <PersonPickerRow
                first
                selected
                name={person.name}
                detail={[person.team, person.phone].filter(Boolean).join(', ') || null}
                deviceCount={person.devices.length}
                right={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('picker_change')}
                    onPress={() => {
                      tickHaptic();
                      setPersonId(null);
                      setTeamTouched(false);
                    }}
                    className="active:opacity-75"
                    style={[styles.changeBtn, { backgroundColor: c.surface, borderColor: c.border }]}
                  >
                    <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 13 }}>
                      {t('picker_change')}
                    </Txt>
                  </Pressable>
                }
              />
            </SafetyCard>
          ) : (
            <SafetyCard>
              <View style={styles.pickerTop}>
                {showSearch ? (
                  <SetupInput
                    hideLabel
                    leadingIcon="search"
                    clearable
                    clearLabel={t('safety_clear_filters')}
                    label={t('assign_search')}
                    placeholder={t('assign_search')}
                    value={search}
                    onChangeText={setSearch}
                    autoCorrect={false}
                    returnKeyType="search"
                  />
                ) : null}
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: showAll }}
                  onPress={() => {
                    tickHaptic();
                    setShowAll(v => !v);
                  }}
                  style={styles.switchRow}
                >
                  <Txt style={[styles.flex, { color: c.title, fontSize: 14.5 }]}>{t('aw_show_all')}</Txt>
                  <View pointerEvents="none">
                    <Switch value={showAll} trackColor={{ false: c.borderStrong, true: c.accent }} thumbColor={c.surface} />
                  </View>
                </Pressable>
                {people.isError ? <Banner tone="bad" text={errorMessage(t, people.error)} /> : null}
              </View>

              <View style={[styles.listDivider, { borderTopColor: c.border }]}>
                {!people.isLoading && !list.length ? (
                  <View style={styles.emptyBox}>
                    <PhIcon name="users" size={18} color={c.text2} />
                    <Txt variant="caption" style={[styles.flex, { color: c.text2, lineHeight: 19 }]}>
                      {t(search.trim() ? 'safety_team_empty' : 'aw_free_none')}
                    </Txt>
                  </View>
                ) : (
                  list.map((p, idx) => (
                    <PersonPickerRow
                      key={p.id}
                      first={idx === 0}
                      selected={personId === p.id}
                      name={p.name}
                      detail={[p.team, p.phone].filter(Boolean).join(', ') || null}
                      deviceCount={p.devices.length}
                      onPress={() => pick(p)}
                    />
                  ))
                )}
              </View>
            </SafetyCard>
          )}
        </Animated.View>
      </View>

      {needsTeamPicker ? (
        <Animated.View entering={reduced ? undefined : enterFade}>
          <SafetySectionLabel label={t('aw_team')} />
          <SafetyCard padding={16} style={styles.formCard}>
            {teams.isError ? <Banner tone="bad" text={errorMessage(t, teams.error)} /> : null}
            <OptionGrid
              label={t('aw_team')}
              value={teamValue}
              onChange={v => {
                setTeamTouched(true);
                setTeam(v);
              }}
              options={teamOptions}
              columns={2}
            />
            {needTeam && teamValue === '' ? (
              <Txt variant="caption" style={{ color: c.text2 }}>{t('aw_team_needed')}</Txt>
            ) : null}
            {sharesDevices ? (
              <Txt variant="caption" style={{ color: c.text2 }}>{t('aw_team_shared')}</Txt>
            ) : null}
          </SafetyCard>
        </Animated.View>
      ) : null}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  deviceRow: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ringDoneRow: { borderTopWidth: HAIR, paddingHorizontal: 14, paddingVertical: 9 },
  whoSection: { gap: 10 },
  pickerTop: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6, gap: 6 },
  switchRow: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 12 },
  listDivider: { borderTopWidth: HAIR },
  emptyBox: { paddingHorizontal: 14, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  changeBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  formCard: { gap: 12 },
  footerRow: { flexDirection: 'row', gap: 10 },
  footerSecondary: { flex: 1 },
  footerPrimary: { flex: 1.5 },
});
