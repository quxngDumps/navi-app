// Navi Safety bulk settings: 3-phase flow (select workers -> pick setting & value -> live per-device result).
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { demoPhotoFor } from '@/api/fake/demoPhotos';
import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { Avatar, Segmented, TouchSwitch } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetyGlyph, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { Banner, Field, Txt } from '@/components/ui';
import { qk, useDevices } from '@/hooks/queries';
import { compareVi, matchesSearch } from '@/i18n/search';
import { useAccount, useApi } from '@/session/session';
import { useProfiles } from '@/state/profiles';
import { bulkEligible, makeBulkContactOption, sendBulk, type BulkKind, type BulkOption, type BulkResult, BULK_OPTIONS } from '@/lib/bulkSettings';
import { errorMessage } from '@/lib/format';
import { cleanPhone, isPhone } from '@/lib/watchSettings';
import { wearerDetail, wearerName } from '@/lib/wearerIdentity';
import { useTheme } from '@/theme';

type Phase = 'select' | 'value' | 'result';
type T = ReturnType<typeof useTranslation>['t'];

const KINDS: { kind: BulkKind; icon: 'check' | 'pin' | 'contacts'; title: string }[] = [
  { kind: 'welfare', icon: 'check', title: 'welfare_feature' },
  { kind: 'location', icon: 'pin', title: 'location_mode' },
  { kind: 'contact', icon: 'contacts', title: 'dev_tile_contacts' },
];

function optionLabel(t: T, kind: 'welfare' | 'location', id: string) {
  if (kind === 'location') return t(`location_preset_${id}`);
  if (id === 'off') return t('bulk_off');
  const s = Number(id);
  return s < 3600 ? t('minutes_n', { n: Math.round(s / 60) }) : t('bulk_hours_n', { n: Math.round(s / 3600) });
}

export default function Bulk() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { canConfigure } = useAccount();
  const api = useApi();
  const qc = useQueryClient();
  const devices = useDevices();
  const profiles = useProfiles();
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('select');
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(false);
  const [kind, setKind] = useState<BulkKind>('welfare');
  const [optionId, setOptionId] = useState<string | null>(null);
  const [contactSlot, setContactSlot] = useState<1 | 2 | 3>(1);
  const [contactPhone, setContactPhone] = useState('');
  const [contactCall, setContactCall] = useState(true);
  const [contactSms, setContactSms] = useState(true);
  const [results, setResults] = useState<Record<string, BulkResult>>({});
  const [running, setRunning] = useState(false);
  const started = useRef(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  // Hardware Back follows the on-screen Back: out of the value step, and not out of a run in progress.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'value') { setPhase('select'); setSheet(true); return true; }
      return phase === 'result' && running;
    });
    return () => sub.remove();
  }, [phase, running]);

  const people = useMemo(() => (devices.data ?? []).filter(bulkEligible).map(d => {
    const name = wearerName(t, d, profiles.wearers);
    // wearerDetail already includes the team; adding it again showed it twice.
    const detail = wearerDetail(t, d, profiles.wearers[d.id] ?? {});
    return { id: d.id, name, detail, photo: profiles.wearers[d.id]?.photo ?? demoPhotoFor(d.id) };
  }).sort((a, b) => compareVi(a.name, b.name)), [devices.data, profiles.wearers, t]);
  const byId = useMemo(() => new Map(people.map(p => [p.id, p])), [people]);
  const shown = people.filter(p => matchesSearch(`${p.name} ${p.detail} ${p.id}`, query));
  const allShownOn = shown.length > 0 && shown.every(p => selected.includes(p.id));
  const n = selected.length;

  if (!canConfigure) {
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('home_device_settings')} />}>
        <Banner text={t('settings_not_allowed')} />
      </SafetyScreen>
    );
  }

  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const cleanedContact = cleanPhone(contactPhone);
  const contactBad = !!cleanedContact && !isPhone(cleanedContact);
  const option: BulkOption | undefined =
    kind === 'contact'
      ? isPhone(cleanedContact) && (contactCall || contactSms)
        ? makeBulkContactOption({ slot: contactSlot, number: cleanedContact, call: contactCall, sms: contactSms })
        : undefined
      : optionId
        ? BULK_OPTIONS[kind].find(o => o.id === optionId)
        : undefined;
  const titleOf = (k: BulkKind) => t(KINDS.find(x => x.kind === k)!.title);

  const send = () => {
    if (!option || started.current) return;
    started.current = true;
    setResults({});
    setRunning(true);
    setPhase('result');
    abort.current = new AbortController();
    const sentTo = [...new Set(selected)];
    void sendBulk(api, sentTo, option, (id, r) => setResults(prev => ({ ...prev, [id]: r })), 3, abort.current.signal).finally(() => {
      // The devices changed whether or not this screen is still open: their settings must be read again.
      for (const id of sentTo) void qc.invalidateQueries({ queryKey: qk.settings(id) });
      setRunning(false);
    });
  };

  let header: React.ReactNode;
  let body: React.ReactNode;
  let footer: React.ReactNode;

  if (phase === 'select') {
    header = (
      <Header
        step={1}
        title={t('bulk_selected', { n })}
        left={
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.barSide} className="active:opacity-70">
            <Txt variant="caption" weight="semibold" style={{ color: c.title }}>{t('cancel')}</Txt>
          </Pressable>
        }
        right={
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelected(s => allShownOn ? s.filter(id => !shown.some(p => p.id === id)) : [...new Set([...s, ...shown.map(p => p.id)])])}
            style={[styles.barSide, styles.barEnd]}
            className="active:opacity-70"
          >
            <Txt variant="caption" weight="semibold" style={{ color: c.title }}>{allShownOn ? t('bulk_clear') : t('bulk_select_all')}</Txt>
          </Pressable>
        }
      />
    );
    body = people.length === 0 ? <Txt muted style={styles.empty}>{t('bulk_none')}</Txt> : (
      <View style={styles.gap}>
        <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
          <PhIcon name="search" size={17} color={c.text2} />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('search_wearers')} placeholderTextColor={c.text2} accessibilityLabel={t('search_wearers')} autoCorrect={false} autoCapitalize="none" style={[styles.searchInput, { color: c.title }]} />
        </View>
        <SafetyCard>
          {shown.map((p, i) => {
            const on = selected.includes(p.id);
            return (
              <Pressable key={p.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name + ', ' + p.detail} onPress={() => toggle(p.id)}
                style={[styles.row, on ? { backgroundColor: c.accentWeak } : null]} className="active:opacity-75">
                <View style={[styles.check, on ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.borderStrong, backgroundColor: c.surface }]}>
                  {on ? <PhIcon name="check" size={14} color={c.onAccent} /> : null}
                </View>
                <Avatar name={p.name} uri={p.photo} size={38} />
                <View style={styles.flex}>
                  <Txt weight="semibold" numberOfLines={1} style={{ color: c.title }}>{p.name}</Txt>
                  {p.detail ? <Txt variant="caption" numberOfLines={2} style={{ color: c.text2, fontSize: 12.5, lineHeight: 17 }}>{p.detail}</Txt> : null}
                </View>
              </Pressable>
            );
          })}
        </SafetyCard>
      </View>
    );
    footer = <SafetyActionBtn variant="primary" label={t('bulk_change', { n })} disabled={n === 0} onPress={() => setSheet(true)} />;
  } else if (phase === 'value') {
    header = (
      <Header
        step={2}
        title={titleOf(kind)}
        left={
          <Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => { setPhase('select'); setSheet(true); }} style={styles.barSide} className="active:opacity-70">
            <Txt variant="caption" weight="semibold" style={{ color: c.title }}>{t('back')}</Txt>
          </Pressable>
        }
      />
    );
    body = kind === 'contact' ? (
      <View style={styles.gap}>
        <SafetyCard padding={16} style={styles.gap}>
          <Segmented<1 | 2 | 3>
            showLabel
            label={t('bulk_contact_slot')}
            value={contactSlot}
            onChange={setContactSlot}
            options={[1, 2, 3].map(slot => ({ value: slot as 1 | 2 | 3, label: t('bulk_contact_slot_n', { n: slot }) }))}
          />
          <Field
            label={t('phone')}
            placeholder="09xx xxx xxx"
            value={contactPhone}
            onChangeText={setContactPhone}
            keyboardType="phone-pad"
            maxLength={20}
            error={contactBad ? t('phone_err') : null}
          />
          <View style={[styles.switchRow, { borderTopColor: c.surface2 }]}>
            <Txt weight="medium" style={[styles.flex, { color: c.title }]}>{t('bulk_contact_call')}</Txt>
            <TouchSwitch value={contactCall} onChange={setContactCall} label={t('bulk_contact_call')} />
          </View>
          <View style={[styles.switchRow, { borderTopColor: c.surface2 }]}>
            <Txt weight="medium" style={[styles.flex, { color: c.title }]}>{t('bulk_contact_sms')}</Txt>
            <TouchSwitch value={contactSms} onChange={setContactSms} label={t('bulk_contact_sms')} />
          </View>
          {!contactCall && !contactSms ? (
            <Txt variant="caption" style={{ color: c.sosText }}>{t('bulk_contact_need_mode')}</Txt>
          ) : null}
        </SafetyCard>
        <Txt variant="caption" style={{ color: c.text2, paddingHorizontal: 2 }}>{t('bulk_contact_note')}</Txt>
      </View>
    ) : (
      <SafetyCard>
        <View accessibilityRole="radiogroup" accessibilityLabel={titleOf(kind)}>
          {BULK_OPTIONS[kind].map((o, i) => {
            const on = optionId === o.id;
            return (
              <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setOptionId(o.id)}
                style={[styles.row, on ? { backgroundColor: c.accentWeak } : null]} className="active:opacity-75">
                <View style={styles.flex}>
                  <Txt weight="semibold" style={{ color: c.title }}>{optionLabel(t, kind, o.id)}</Txt>
                  {kind === 'location' ? <Txt variant="caption" style={{ color: c.text2, fontSize: 12.5, lineHeight: 17 }}>{t(`location_preset_${o.id}_detail`)}</Txt> : null}
                </View>
                <View style={[styles.check, on ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.borderStrong, backgroundColor: c.surface }]}>
                  {on ? <PhIcon name="check" size={14} color={c.onAccent} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </SafetyCard>
    );
    footer = <SafetyActionBtn variant="primary" label={t('bulk_send', { n })} disabled={!option} onPress={send} />;
  } else {
    const value =
      kind === 'contact'
        ? `${t('bulk_contact_slot_n', { n: contactSlot })}, ${cleanedContact}`
        : kind === 'welfare' && optionId && optionId !== 'off'
          ? t('bulk_every', { x: optionLabel(t, kind, optionId) })
          : optionLabel(t, kind, optionId ?? '');
    header = <Header step={3} title={titleOf(kind)} />;
    body = (
      <View style={styles.gap}>
        <View style={[styles.summaryBanner, { backgroundColor: c.accent }]}>
          <Txt variant="caption" weight="semibold" style={{ color: c.onAccent, opacity: 0.8 }}>{titleOf(kind)}</Txt>
          <Txt variant="h2" weight="semibold" style={{ color: c.onAccent }}>{value}</Txt>
          <Txt variant="caption" style={{ color: c.onAccent, opacity: 0.9 }}>{t('bulk_sent_to', { n })}</Txt>
        </View>
        <SafetyCard>
          {selected.map((id, i) => {
            const p = byId.get(id);
            const r = results[id];
            const tone = !r ? null : r.state === 'applied' ? { bg: c.safeWeak, fg: c.ok } : r.state === 'waiting' ? { bg: c.warmWeak, fg: c.warn } : { bg: c.sosWeak, fg: c.sosText };
            const detail = !r ? t('bulk_sending') : r.detail === 'failed' ? t('bulk_d_failed') + ': ' + errorMessage(t, r.error) : t(`bulk_d_${r.detail}`);
            const badge = !r ? t('bulk_sending') : t(`bulk_${r.state}`);
            return (
              <View key={id} style={styles.row} accessibilityLabel={(p?.name ?? id) + ', ' + badge + ', ' + detail}>
                <Avatar name={p?.name ?? id} uri={p?.photo} size={38} />
                <View style={styles.flex}>
                  <Txt weight="semibold" numberOfLines={1} style={{ color: c.title }}>{p?.name ?? id}</Txt>
                  <Txt variant="caption" style={{ color: c.text2, fontSize: 12.5, lineHeight: 17 }}>{detail}</Txt>
                </View>
                <View style={[styles.badge, { backgroundColor: tone?.bg ?? c.surface2 }]}>
                  <Txt variant="caption" weight="bold" style={{ color: tone?.fg ?? c.text2, fontSize: 12 }}>{badge}</Txt>
                </View>
              </View>
            );
          })}
        </SafetyCard>
        <Txt variant="caption" style={{ color: c.text2, paddingHorizontal: 2 }}>{t('bulk_result_note')}</Txt>
      </View>
    );
    footer = <SafetyActionBtn variant="primary" label={t('bulk_done')} disabled={running} onPress={() => router.back()} />;
  }

  return (
    <>
      <SafetyScreen header={header} footer={footer}>{body}</SafetyScreen>
      <AnimatedSheetModal
        visible={sheet}
        onClose={() => setSheet(false)}
        dismissLabel={t('cancel')}
        sheetStyle={[styles.sheet, { backgroundColor: c.surface, paddingBottom: insets.bottom + 16 }]}
      >
        <Txt variant="h3" weight="bold" accessibilityRole="header" style={[styles.sheetTitle, { color: c.title }]}>{t('bulk_change', { n })}</Txt>
        <View>
          {KINDS.map((k, idx) => (
            <Pressable key={k.kind} accessibilityRole="button" onPress={() => { setKind(k.kind); setOptionId(null); setSheet(false); setPhase('value'); }}
              style={[styles.sheetRow]} className="active:opacity-75">
              <SafetyGlyph icon={k.icon} width={30} size={22} />
              <Txt weight="semibold" style={[styles.flex, { color: c.title }]}>{t(k.title)}</Txt>
              <PhIcon name="next" size={16} color={c.text2} />
            </Pressable>
          ))}
        </View>
        <Txt variant="caption" style={[styles.note, { color: c.text2 }]}>{t('bulk_pick_note')}</Txt>
      </AnimatedSheetModal>
    </>
  );
}

function Header({ title, step, left, right }: { title: string; step: 1 | 2 | 3; left?: React.ReactNode; right?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={[styles.headerShell, { backgroundColor: c.bg }]}>
      <View style={styles.bar}>
        <View style={styles.barSide}>{left}</View>
        <Txt weight="bold" accessibilityRole="header" numberOfLines={1} style={[styles.barTitle, { color: c.title }]}>{title}</Txt>
        <View style={[styles.barSide, styles.barEnd]}>{right}</View>
      </View>
      <View style={styles.progressTrack} accessible={false}>
        {[1, 2, 3].map(s => (
          <View key={s} style={[styles.progressSeg, { backgroundColor: s <= step ? c.accent : c.border }]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: 12 },
  empty: { textAlign: 'center', padding: 24 },
  headerShell: { paddingHorizontal: 16, paddingBottom: 6, gap: 6 },
  bar: { minHeight: 46, flexDirection: 'row', alignItems: 'center' },
  barSide: { minWidth: 84, minHeight: 40, justifyContent: 'center' },
  barEnd: { alignItems: 'flex-end' },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 16.5, lineHeight: 21 },
  progressTrack: { flexDirection: 'row', gap: 6 },
  progressSeg: { flex: 1, height: 3, borderRadius: 2 },
  search: {
    minHeight: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, minHeight: 42, fontSize: 14, paddingVertical: 0 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  switchRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  summaryBanner: { padding: 16, borderRadius: 16, borderCurve: 'continuous', gap: 3 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderCurve: 'continuous' },
  sheet: { paddingHorizontal: 16, paddingTop: 12, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderCurve: 'continuous', gap: 10 },
  sheetRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  sheetTitle: { paddingVertical: 4 },
  note: { paddingHorizontal: 2, fontSize: 13, lineHeight: 18 },
});
