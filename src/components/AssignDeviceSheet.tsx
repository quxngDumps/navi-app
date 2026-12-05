// Navi Safety: give a device to a person from a bottom sheet (/new-devices). Pick an existing person
// or create a new one (name, phone, team) in one save. Matches Command Precision surfaces and controls.
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { toast } from '@/components/Toast';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetySegmented } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { OptionGrid, PersonPickerRow, SetupInput, tickHaptic } from '@/components/safety/SetupParts';
import { Banner, Txt } from '@/components/ui';
import { qk, usePeople, useTeams } from '@/hooks/queries';
import { matchesSearch } from '@/i18n/search';
import { errorMessage } from '@/lib/format';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { useAccount, useApi } from '@/session/session';
import { TOUCH, useTheme } from '@/theme';

type Mode = 'existing' | 'new';
const HAIR = StyleSheet.hairlineWidth;

export function AssignDeviceSheet({ device, onClose }: { device: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const qc = useQueryClient();
  const { platform } = useAccount();
  const visible = device !== null;
  const people = usePeople(visible);
  const teams = useTeams(visible);
  const [mode, setMode] = useState<Mode>('existing');
  const [search, setSearch] = useState('');
  const [personId, setPersonId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [team, setTeam] = useState('none');
  const [busy, setBusy] = useState(false);

  const list = useMemo(
    () => (people.data ?? []).filter(p => matchesSearch(`${p.name} ${p.team ?? ''}`, search)),
    [people.data, search],
  );
  const empty = !people.isLoading && !(people.data ?? []).length;
  const effectiveMode: Mode = empty ? 'new' : mode;
  const cleanedPhone = cleanPhone(phone);
  const phoneBad = !!cleanedPhone && !isPhone(cleanedPhone);
  // A platform account has no company of its own, so a new person takes the company of the team they are put in.
  const needTeam = platform && effectiveMode === 'new' && team === 'none';
  const ready = effectiveMode === 'existing' ? personId !== null : !!name.trim() && !phoneBad && !needTeam;

  const done = () => {
    setMode('existing'); setSearch(''); setPersonId(null); setName(''); setPhone(''); setTeam('none'); setBusy(false);
    onClose();
  };

  const save = async () => {
    if (!device || !ready || busy) return;
    setBusy(true);
    try {
      if (effectiveMode === 'existing') await api.deviceAssign(device, personId!);
      else await api.personSave({ name: name.trim(), phone: cleanedPhone || undefined, team_id: team === 'none' ? null : Number(team), devices: [device] });
      void qc.invalidateQueries({ queryKey: qk.devices });
      void qc.invalidateQueries({ queryKey: qk.people });
      void qc.invalidateQueries({ queryKey: qk.teams });
      toast(t('assign_done'));
      done();
    } catch (e) {
      toast(errorMessage(t, e), true);
      setBusy(false);
    }
  };

  const teamOptions = [
    ...(platform ? [] : [{ value: 'none', label: t('assign_no_team') }]),
    ...(teams.data ?? []).map(x => ({ value: String(x.id), label: platform && x.company ? `${x.name} (${x.company})` : x.name })),
  ];

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={done}
      dismissLabel={t('cancel')}
      scrollable
    >
      <BottomSheetScrollView
        contentContainerStyle={[styles.sheet, { backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom + 16, 24) }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <View style={styles.flex}>
            <Txt variant="h3" accessibilityRole="header" style={{ color: c.title }}>
              {t('assign_title')}
            </Txt>
            {device ? (
              <Txt variant="caption" style={[styles.numerals, { color: c.text2 }]}>
                {t('device_tail', { tail: device.slice(-4) })}
              </Txt>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('cancel')}
            onPress={done}
            hitSlop={6}
            className="active:opacity-60"
            style={styles.closeBtn}
          >
            <PhIcon name="close" size={20} color={c.text2} />
          </Pressable>
        </View>

        {!empty ? (
          <SafetySegmented<Mode>
            label={t('assign_title')}
            value={effectiveMode}
            onChange={m => setMode(m)}
            options={[
              { value: 'existing', icon: 'users', label: t('assign_existing') },
              { value: 'new', icon: 'plus', label: t('assign_new_person') },
            ]}
          />
        ) : (
          <Txt variant="caption" style={{ color: c.text2 }}>{t('assign_none_people')}</Txt>
        )}

        {people.error ? <Banner tone="bad" text={errorMessage(t, people.error)} /> : null}

        {effectiveMode === 'existing' ? (
          <View style={styles.pickBody}>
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
            <View style={[styles.listFrame, { borderColor: c.border }]}>
              {list.length === 0 ? (
                <Txt variant="caption" style={[styles.emptyList, { color: c.text2 }]}>
                  {t('safety_team_empty')}
                </Txt>
              ) : (
                list.map((p, idx) => (
                  <PersonPickerRow
                    key={p.id}
                    first={idx === 0}
                    selected={personId === p.id}
                    name={p.name}
                    detail={[p.team, p.phone].filter(Boolean).join(', ') || null}
                    deviceCount={p.devices.length}
                    onPress={() => {
                      tickHaptic();
                      setPersonId(p.id);
                    }}
                  />
                ))
              )}
            </View>
          </View>
        ) : (
          <View style={styles.newBody}>
            <SetupInput
              label={t('assign_person_name')}
              value={name}
              onChangeText={setName}
              maxLength={40}
              autoCorrect={false}
            />
            <SetupInput
              label={t('watch_phone')}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={20}
              placeholder="09xx xxx xxx"
              error={phoneBad ? t('phone_err') : null}
            />
            <View style={styles.teamBlock}>
              <Txt variant="caption" weight="semibold" style={{ color: c.text2 }}>
                {t('assign_team')}
              </Txt>
              <OptionGrid
                label={t('assign_team')}
                value={team}
                onChange={setTeam}
                options={teamOptions}
                columns={2}
              />
            </View>
          </View>
        )}

        <View style={styles.footerRow}>
          <SafetyActionBtn variant="outline" label={t('cancel')} onPress={done} style={styles.cancelBtn} />
          <SafetyActionBtn variant="primary" label={t('assign_save')} disabled={!ready} busy={busy} onPress={() => void save()} style={styles.saveBtn} />
        </View>
      </BottomSheetScrollView>
    </AnimatedSheetModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  numerals: { fontVariant: ['tabular-nums'] },
  sheet: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  closeBtn: { width: TOUCH, height: TOUCH, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  pickBody: { gap: 10 },
  listFrame: { borderWidth: HAIR, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' },
  emptyList: { padding: 14 },
  newBody: { gap: 12 },
  teamBlock: { gap: 6 },
  footerRow: { flexDirection: 'row', gap: 10, paddingTop: 4 },
  cancelBtn: { flex: 1 },
  saveBtn: { flex: 1.6 },
});
