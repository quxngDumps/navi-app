// Worker/Wearer profile: nickname, full name, role & site (Navi Safety) or birth year (NaviCare), photo and SIM phone.
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { AssignDeviceSheet } from '@/components/AssignDeviceSheet';
import { DeviceLoadState } from '@/components/QueryRecovery';
import { Avatar, FilterChips, Icon, Screen, TopBar } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetySectionLabel, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { toast } from '@/components/Toast';
import { Banner, Button, Card, Field, Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { qk, useDevices, useTeams } from '@/hooks/queries';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { isRadar } from '@/lib/family';
import { errorMessage, watchName } from '@/lib/format';
import { profileCompleteness } from '@/lib/profile';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { avatarForeground, duplicateWearers, WEARER_COLORS, type WearerColor } from '@/lib/wearerIdentity';
import { useAccount, useApi } from '@/session/session';
import { pickWearerPhoto, setWearer, useProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { useTheme } from '@/theme';

export default function Profile() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const devices = useDevices();
  const d = devices.data?.find(x => x.id === id);
  if (!d) {
    if (isSafetyVariant()) {
      return <SafetyScreen header={<SafetyStackHeader title={t('wearer_profile')} />}><DeviceLoadState loading={devices.isLoading} error={devices.error} retry={() => void devices.refetch()} busy={devices.isFetching} /></SafetyScreen>;
    }
    return <Screen header={<TopBar title={t('wearer_profile')} />}><DeviceLoadState loading={devices.isLoading} error={devices.error} retry={() => void devices.refetch()} busy={devices.isFetching} /></Screen>;
  }
  return <ProfileEditor key={id} d={d} devices={devices.data ?? []} />;
}

function ProfileEditor({ d, devices }: { d: Device; devices: Device[] }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const safety = isSafetyVariant();
  const id = d.id;
  const api = useApi();
  const qc = useQueryClient();
  const wearer = useWearer(d);
  const p = wearer.profile;
  const profiles = useProfiles();
  const ring = useWearerRing(d);
  const [color, setColor] = useState<WearerColor>(wearer.color);
  const [nickname, setNickname] = useState(p.nickname ?? d?.name ?? '');
  const [fullName, setFullName] = useState(p.fullName ?? '');
  const [role, setRole] = useState(p.role ?? (d as unknown as { role?: string }).role ?? '');
  const [site, setSite] = useState(p.site ?? (d as unknown as { site?: string }).site ?? '');
  const [birthYear, setBirthYear] = useState(p.birthYear ? String(p.birthYear) : '');
  const [phone, setPhone] = useState(p.phone ?? (safety ? d.phone ?? '' : ''));
  const [busy, setBusy] = useState(false);
  const holder = safety && typeof d.person_id === 'number' ? d.person_id : null;
  const { canWrite, canConfigure } = useAccount();
  const teams = useTeams(holder !== null);
  const [team, setTeam] = useState(d.team_id == null ? 'none' : String(d.team_id));
  const [reassign, setReassign] = useState(false);
  const [initial] = useState(() => ({ color: wearer.color, nickname, fullName, role, site, birthYear, phone, team }));
  const allowLeave = useDiscardGuard(!busy && (color !== initial.color || nickname !== initial.nickname || fullName !== initial.fullName || role !== initial.role || site !== initial.site || birthYear !== initial.birthYear || phone !== initial.phone || team !== initial.team));

  const room = isRadar(d);
  const displayName = nickname.trim() || watchName(t, { ...d, name: null });
  const completeness = profileCompleteness(
    safety
      ? { phone, fullName, role, site }
      : { phone, fullName, birthYear: Number(birthYear) || undefined },
  );
  const missing = completeness.missing
    .map(field =>
      t(
        field === 'phone'
          ? 'watch_phone'
          : field === 'fullName'
            ? 'full_name'
            : field === 'role'
              ? 'worker_role'
              : field === 'site'
                ? 'worker_site'
                : 'birth_year',
      ),
    )
    .join(', ');
  const duplicate = duplicateWearers(t, devices, profiles.wearers, displayName, id).length > 0;

  const thisYear = new Date().getFullYear();
  const parsedYear = !safety && birthYear.trim() ? Number(birthYear) : undefined;
  const computedAge = parsedYear !== undefined && Number.isInteger(parsedYear) && parsedYear > 1900 && parsedYear <= thisYear ? thisYear - parsedYear : null;

  const save = async () => {
    if (busy || !canWrite) return;
    const year = parsedYear;
    if (!safety && year !== undefined && !(Number.isInteger(year) && year > 1900 && year <= thisYear)) return toast(t('birth_year_err'), true);
    const num = cleanPhone(phone);
    if (num && !isPhone(num)) return toast(t('phone_err'), true);
    if (typeof d.person_id === 'number' && !nickname.trim()) return toast(t('nickname_required'), true);
    setBusy(true);
    // The phone-local profile is written only once the server accepted the change: a failed save must not leave the
    // screens showing a name or number the server never received.
    const local = {
      nickname: nickname.trim() || undefined,
      fullName: fullName.trim() || undefined,
      role: safety ? role.trim() || undefined : undefined,
      site: safety ? site.trim() || undefined : undefined,
      birthYear: year,
      phone: num || undefined,
      color,
    };
    try {
      if (holder !== null) {
        await api.personSave({ id: holder, name: nickname.trim(), phone: num, team_id: team === 'none' ? null : Number(team), notes: d.notes ?? undefined });
        void qc.invalidateQueries({ queryKey: qk.devices });
        void qc.invalidateQueries({ queryKey: qk.people });
        void qc.invalidateQueries({ queryKey: qk.device(id) });
      } else if ((d?.name ?? '') !== nickname.trim()) {
        await api.setDeviceName(id, nickname.trim());
        void qc.invalidateQueries({ queryKey: qk.devices });
        void qc.invalidateQueries({ queryKey: qk.device(id) });
      }
      setWearer(id, local);
      toast(t('saved'));
      allowLeave();
      router.back();
    } catch (e) {
      toast(errorMessage(t, e), true);
      setBusy(false);
    }
  };

  // Releasing only detaches the device from its wearer (history stays with the device), so it is undone by assigning it back.
  // No confirm dialog: the toast offers "Hoàn tác" for a few seconds instead.
  const refreshAssignments = () => {
    void qc.invalidateQueries({ queryKey: qk.devices });
    void qc.invalidateQueries({ queryKey: qk.people });
    void qc.invalidateQueries({ queryKey: qk.device(id) });
  };
  const doRelease = () => {
    void (async () => {
      const previous = typeof d.person_id === 'number' ? d.person_id : null;
      try {
        await api.deviceAssign(id, null);
        refreshAssignments();
        toast(t('release_done'), false, previous === null ? undefined : {
          action: {
            label: t('undo'),
            onPress: () => void (async () => {
              try {
                await api.deviceAssign(id, previous);
                toast(t('release_undone'));
              } catch (e) {
                toast(errorMessage(t, e), true);
              } finally {
                refreshAssignments();
              }
            })(),
          },
        });
        allowLeave();
        router.replace('/');
      } catch (e) { toast(errorMessage(t, e), true); }
    })();
  };
  // A device held by a person (Navi Safety) can be assigned back, so it gets an undo toast. Without a person to give it back to,
  // there is nothing to undo, so the confirm dialog stays.
  const release = () => {
    if (typeof d.person_id === 'number') return doRelease();
    Alert.alert(t('release_device'), t('release_confirm', { name: displayName }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('release_device'), style: 'destructive', onPress: doRelease },
    ]);
  };

  const changePhoto = async () => {
    try {
      await pickWearerPhoto(id);
    } catch (e) {
      toast(errorMessage(t, e), true);
    }
  };

  if (safety) {
    const teamOptions = [{ value: 'none', label: t('assign_no_team') }, ...(teams.data ?? []).map(x => ({ value: String(x.id), label: x.name }))];
    return (
      <SafetyScreen
        header={<SafetyStackHeader title={t(room ? 'room_profile' : 'wearer_profile')} subtitle={displayName} />}
        footer={canWrite ? <SafetyActionBtn variant="primary" label={t('save')} busy={busy} onPress={() => void save()} /> : undefined}
      >
        <SafetyCard padding={16} style={styles.heroCard}>
          <Avatar uri={wearer.photo} name={nickname || wearer.name} size={84} color={color} ring={ring} />
          <View style={styles.heroBtns}>
            <Pressable accessibilityRole="button" onPress={() => void changePhoto()} className="active:opacity-75" style={[styles.heroPill, { backgroundColor: c.surface2 }]}>
              <PhIcon name="user" size={14} color={c.title} />
              <Txt variant="caption" weight="semibold" style={{ color: c.title }}>{wearer.photo ? t('change_photo') : t('add_photo')}</Txt>
            </Pressable>
            {canConfigure ? (
              <Pressable accessibilityRole="button" onPress={() => { selectWatch(id); router.push('/device'); }} className="active:opacity-75" style={[styles.heroPill, { backgroundColor: c.accentWeak }]}>
                <PhIcon name="sliders" size={14} color={c.title} />
                <Txt variant="caption" weight="semibold" style={{ color: c.title }}>{t('home_device_settings')}</Txt>
              </Pressable>
            ) : null}
          </View>
        </SafetyCard>

        {room ? <Banner text={t('radar_profile_note')} /> : missing ? <Banner text={t(completeness.blocksCall ? 'profile_missing_call' : 'profile_missing_context', { fields: missing })} /> : null}

        <SafetyCard padding={16} style={styles.formCard}>
          {!room && completeness.blocksCall ? (
            <>
              <Field label={t('watch_phone')} placeholder="09xx xxx xxx" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} left={<PhIcon name="phone" color={c.text2} size={18} />} />
              <Txt variant="caption" muted>{t('profile_phone_help')}</Txt>
            </>
          ) : null}
          <Field label={t('nickname')} placeholder={t('nickname_ph')} value={nickname} onChangeText={setNickname} maxLength={40} />
          <Txt variant="caption" muted>{t('profile_nickname_help')}</Txt>
          {duplicate ? <Txt variant="caption" style={{ color: c.warn }} accessibilityLiveRegion="polite">{t('wearer_duplicate_warning', { name: displayName })}</Txt> : null}
          {!room ? (
            <>
              <Field label={t('full_name')} placeholder={t('full_name_ph')} value={fullName} onChangeText={setFullName} maxLength={60} />
              <Txt variant="caption" muted>{t('profile_fullname_help')}</Txt>
              <Field label={t('worker_role')} placeholder={t('worker_role_ph')} value={role} onChangeText={setRole} maxLength={60} />
              <Txt variant="caption" muted>{t('profile_role_help')}</Txt>
              <Field label={t('worker_site')} placeholder={t('worker_site_ph')} value={site} onChangeText={setSite} maxLength={60} />
              <Txt variant="caption" muted>{t('profile_site_help')}</Txt>
              {!completeness.blocksCall ? (
                <>
                  <Field label={t('watch_phone')} placeholder="09xx xxx xxx" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} left={<PhIcon name="phone" color={c.text2} size={18} />} />
                  <Txt variant="caption" muted>{t('profile_phone_help')}</Txt>
                </>
              ) : null}
              <Txt variant="caption" muted>{t('profile_note')}</Txt>
            </>
          ) : null}
        </SafetyCard>

        {holder !== null ? (
          <View>
            <SafetySectionLabel icon="users" label={t('assign_team')} />
            <SafetyCard padding={14}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.teamChips} accessibilityRole="radiogroup" accessibilityLabel={t('assign_team')}>
                {teamOptions.map(opt => {
                  const selected = team === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setTeam(opt.value)}
                      className="active:opacity-75"
                      style={[
                        styles.teamChip,
                        { backgroundColor: selected ? c.accent : c.surface2, borderColor: selected ? c.accent : c.border },
                      ]}
                    >
                      <Txt variant="caption" weight="semibold" style={{ color: selected ? c.onAccent : c.title, fontSize: 13 }}>
                        {opt.label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </SafetyCard>
          </View>
        ) : null}

        <View>
          <SafetySectionLabel label={t('wearer_color')} />
          <SafetyCard padding={14} style={{ gap: 10 }}>
            <View style={styles.colorRow} accessibilityRole="radiogroup" accessibilityLabel={t('wearer_color')}>
              {WEARER_COLORS.map(option => (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: color === option }}
                  accessibilityLabel={t(`wearer_color_${option}`)}
                  onPress={() => setColor(option)}
                  style={[styles.colorOuter, { borderWidth: color === option ? 2.5 : 1, borderColor: color === option ? c.accent : c.border }]}
                >
                  <View style={[styles.colorInner, { backgroundColor: c[option] }]}>
                    {color === option ? <PhIcon name="check" size={16} color={avatarForeground(c[option])} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
            <Txt variant="caption" muted>{t('wearer_color_note')}</Txt>
          </SafetyCard>
        </View>

        {holder !== null && canWrite ? (
          <View style={styles.dangerActions}>
            <SafetyActionBtn variant="outline" icon="users" label={t('reassign_device')} onPress={() => setReassign(true)} />
            <SafetyActionBtn variant="dangerSoft" label={t('release_device')} onPress={release} />
          </View>
        ) : null}

        <AssignDeviceSheet device={reassign ? id : null} onClose={() => setReassign(false)} />
      </SafetyScreen>
    );
  }

  return (
    <Screen header={<TopBar title={t(room ? 'room_profile' : 'wearer_profile')} />}>
      <View className="items-center gap-2.5">
        <Avatar uri={wearer.photo} name={nickname || wearer.name} size={112} color={color} ring={ring} />
        <View className="flex-row flex-wrap justify-center gap-2">
        <Button small label={wearer.photo ? t('change_photo') : t('add_photo')} icon={<Icon name="camera-outline" color={c.title} size={20} />} onPress={() => void changePhoto()} />
        {canConfigure ? <Button small label={t('home_device_settings')} icon={<Icon name="tune-variant" color={c.title} size={20} />} onPress={() => { selectWatch(id); router.push('/device'); }} /> : null}
        </View>
      </View>
      {room ? <Banner text={t('radar_profile_note')} /> : missing ? <Banner text={t(completeness.blocksCall ? 'profile_missing_call' : 'profile_missing_context', { fields: missing })} /> : null}
      <Card className="gap-4">
        {!room && completeness.blocksCall ? (
          <>
            <Field
              label={t('watch_phone')}
              placeholder="09xx xxx xxx"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={20}
              left={<Icon name="phone-outline" color={c.text2} size={20} />}
            />
            <Txt variant="caption" muted>{t('profile_phone_help')}</Txt>
          </>
        ) : null}
        <Field label={t('nickname')} placeholder={t('nickname_ph')} value={nickname} onChangeText={setNickname} maxLength={40} />
        <Txt variant="caption" muted>{t('profile_nickname_help')}</Txt>
        {duplicate ? <Txt variant="caption" style={{ color: c.warn }} accessibilityLiveRegion="polite">{t('wearer_duplicate_warning', { name: displayName })}</Txt> : null}
        {room ? null : <>
        <Field label={t('full_name')} placeholder={t('full_name_ph')} value={fullName} onChangeText={setFullName} maxLength={60} />
        <Txt variant="caption" muted>{t('profile_fullname_help')}</Txt>
        <Field label={t('birth_year')} placeholder="1954" value={birthYear} onChangeText={setBirthYear} keyboardType="number-pad" maxLength={4} />
        <Txt variant="caption" muted>{computedAge !== null ? `${t('age_n', { n: computedAge })}, ${t('profile_birthyear_help')}` : t('profile_birthyear_help')}</Txt>
        {!completeness.blocksCall ? (
          <>
            <Field
              label={t('watch_phone')}
              placeholder="09xx xxx xxx"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={20}
              left={<Icon name="phone-outline" color={c.text2} size={20} />}
            />
            <Txt variant="caption" muted>{t('profile_phone_help')}</Txt>
          </>
        ) : null}
        <Txt variant="caption" muted>
          {t('profile_note')}
        </Txt>
        </>}
      </Card>
      {holder !== null ? (
        <Card className="gap-3">
          <Txt weight="semibold">{t('assign_team')}</Txt>
          <FilterChips label={t('assign_team')} value={team} onChange={setTeam}
            options={[{ value: 'none', label: t('assign_no_team') }, ...(teams.data ?? []).map(x => ({ value: String(x.id), label: x.name }))]} />
        </Card>
      ) : null}
      <Card className="gap-3">
        <Txt weight="semibold">{t('wearer_color')}</Txt>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t('wearer_color')}>
          {WEARER_COLORS.map(option => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ selected: color === option }} accessibilityLabel={t(`wearer_color_${option}`)} onPress={() => setColor(option)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, borderWidth: color === option ? 3 : 1, borderColor: color === option ? c.accent : c.border }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c[option], alignItems: 'center', justifyContent: 'center' }}>{color === option ? <Icon name="check" size={20} color={avatarForeground(c[option])} /> : null}</View>
          </Pressable>)}
        </View>
        <Txt variant="caption" muted>{t('wearer_color_note')}</Txt>
      </Card>
      {canWrite ? <Button variant="primary" label={t('save')} busy={busy} onPress={() => void save()} /> : null}
      {holder !== null && canWrite ? (
        <View className="gap-2">
          <Button label={t('reassign_device')} icon={<Icon name="swap-horiz" color={c.title} size={20} />} onPress={() => setReassign(true)} />
          <Button variant="danger" label={t('release_device')} onPress={release} />
        </View>
      ) : null}
      <AssignDeviceSheet device={reassign ? id : null} onClose={() => setReassign(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: { alignItems: 'center', gap: 12 },
  heroBtns: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  heroPill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  formCard: { gap: 12 },
  teamChips: { gap: 8 },
  teamChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorOuter: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  colorInner: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dangerActions: { gap: 10 },
});
