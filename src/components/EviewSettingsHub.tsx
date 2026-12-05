// Navi Safety Device Settings Hub (Direction C: Bold Command Overhaul):
// - 2x2 Protection Grid (collapses to 1 column at >=1.3x font scale) with live staged values & amber off-warnings
// - Live inline Emergency Contacts (SOS) card showing priority numbers + Call/SMS badges in 0 taps
// - Compact hairline secondary lists with bare Phosphor icons (no wall of identical tinted squares)
// - Native-feeling Bottom Sheet Editor (AnimatedSheetModal) for fast editing without empty full-screen pages
import { BottomSheetFooter, BottomSheetScrollView, type BottomSheetFooterProps } from '@gorhom/bottom-sheet';
import { router, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { EviewSettings as Groups } from '@/api/schemas';
import { useStaged, useStagedItem } from '@/commands/staged';
import { AnimatedSheetModal } from '@/components/AnimatedSheet';
import { StagedSaveBar } from '@/components/StagedSaveBar';
import { getFeaturePolicy } from '@/config/featurePolicy';
import { useDeviceSettings } from '@/hooks/queries';
import type { StringKey } from '@/i18n';
import type { EmergencyContact } from '@/lib/contactOrder';
import { errorMessage, type T } from '@/lib/format';
import { fallPreset } from '@/lib/presets';
import { tileValues, type TileValue } from '@/lib/protectionValues';
import { useProfiles } from '@/state/profiles';
import { useTheme } from '@/theme';
import type { PhName } from '@/theme/phosphor';

import { EviewSettingForm, QUICK_KINDS, QueueCard, QuickSwitch, type QuickKind, type SettingKey } from './EviewSettings';
import type { RadarKey } from './RadarSettings';
import { PhIcon } from './safety/PhIcon';
import { SafetyCard, SafetyGlyph, SafetySectionLabel, SafetySymbolBox } from './safety/SafetyChrome';
import type { IconName } from './parts';
import { Banner, Txt } from './ui';

export type AnyKey = SettingKey | RadarKey;
type Tile = { key: AnyKey; icon: PhName; label: StringKey };
type Section = { title: StringKey; icon: PhName; tiles: Tile[] };


const PROTECTION_GRID_KEYS = ['fall', 'no_motion', 'tilt', 'welfare'] as const;
type GridSensorKey = (typeof PROTECTION_GRID_KEYS)[number];

const SETTING_TITLE: Record<SettingKey, StringKey> = {
  fall: 'dev_tile_fall',
  contacts: 'dev_tile_contacts',
  no_motion: 'dev_tile_no_motion',
  tilt: 'dev_tile_tilt',
  welfare: 'dev_tile_welfare',
  power: 'dev_tile_power',
  report: 'dev_tile_report',
  overspeed: 'dev_tile_overspeed',
  volume: 'dev_tile_volume',
  dnd: 'dev_tile_dnd',
  switches: 'dev_tile_switches',
};

const SETTING_ICON: Record<SettingKey, PhName> = {
  fall: 'fall',
  contacts: 'contacts',
  no_motion: 'walk',
  tilt: 'sliders',
  welfare: 'clock',
  power: 'batteryLow',
  report: 'refresh',
  overspeed: 'gauge',
  volume: 'volume',
  dnd: 'dnd',
  switches: 'switches',
};

const SHORT_SHEET_KEYS = new Set<SettingKey>(['dnd', 'overspeed', 'no_motion']);

/** HSE-ordered sections: Protection & Emergency -> Power & Location Reporting -> Device Hardware. */
export function settingSections(settings: Record<string, unknown> | undefined): Section[] {
  const g = settings ?? {};
  const policy = getFeaturePolicy();
  const has = (k: string) => g[k] !== undefined && g[k] !== null;
  const sections: Section[] = [
    {
      title: 'dev_sec_protect',
      icon: 'shield',
      tiles: [
        ...(has('fall') ? [{ key: 'fall' as const, icon: 'fall' as PhName, label: 'dev_tile_fall' as StringKey }] : []),
        ...(has('contacts') ? [{ key: 'contacts' as const, icon: 'contacts' as PhName, label: 'dev_tile_contacts' as StringKey }] : []),
        ...(has('no_motion') ? [{ key: 'no_motion' as const, icon: 'walk' as PhName, label: 'dev_tile_no_motion' as StringKey }] : []),
        ...(has('tilt') && policy.showTiltManDown ? [{ key: 'tilt' as const, icon: 'sliders' as PhName, label: 'dev_tile_tilt' as StringKey }] : []),
        ...(has('welfare') ? [{ key: 'welfare' as const, icon: 'clock' as PhName, label: 'dev_tile_welfare' as StringKey }] : []),
      ],
    },
    {
      title: 'dev_sec_reports',
      icon: 'pin',
      tiles: [
        ...(has('low_battery') ? [{ key: 'power' as const, icon: 'batteryLow' as PhName, label: 'dev_tile_power' as StringKey }] : []),
        ...(has('report') ? [{ key: 'report' as const, icon: 'refresh' as PhName, label: 'dev_tile_report' as StringKey }] : []),
        ...(has('overspeed') && policy.showOverspeedAlert ? [{ key: 'overspeed' as const, icon: 'gauge' as PhName, label: 'dev_tile_overspeed' as StringKey }] : []),
      ],
    },
    {
      title: 'dev_sec_device',
      icon: 'watch',
      tiles: [
        ...(has('volume') ? [{ key: 'volume' as const, icon: 'volume' as PhName, label: 'dev_tile_volume' as StringKey }] : []),
        ...(has('dnd') ? [{ key: 'dnd' as const, icon: 'dnd' as PhName, label: 'dev_tile_dnd' as StringKey }] : []),
        ...(has('switches') ? [{ key: 'switches' as const, icon: 'switches' as PhName, label: 'dev_tile_switches' as StringKey }] : []),
      ],
    },
  ];
  return sections.filter(s => s.tiles.length);
}

const openRoute = (settingKey: AnyKey) => router.push(`/device-setting?key=${settingKey}` as Href);

const ICON_PH_FALLBACK: Partial<Record<IconName, PhName>> = {
  groups: 'users',
  fence: 'geofence',
  history: 'history',
  'directions-walk': 'walk',
  account: 'user',
};

export type GridTile = {
  key: string;
  icon: PhName | IconName;
  label: StringKey;
  onPress: () => void;
  value?: TileValue;
  stagedText?: string;
  /** Cleanly separated trailing control, such as a quick on/off switch. */
  extra?: ReactNode;
};

/** 16px-inset SafetyCard settings group with bare Phosphor icons (tinted only for warnings/staged), live values, and clear drill-down cues. */
export function TileSection({ title, icon, tiles, right }: { title: StringKey; icon?: PhName; tiles: GridTile[]; right?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  if (!tiles.length) return null;
  return (
    <View>
      <SafetySectionLabel icon={icon} label={t(title)} right={right} />
      <SafetyCard>
        {tiles.map((tile, i) => {
          const ph = (ICON_PH_FALLBACK[tile.icon as IconName] ?? tile.icon) as PhName;
          // A change waiting for Lưu is an edit, not a warning: it gets the link blue, never the amber that means something is wrong.
          const edited = !!tile.stagedText;
          const warn = !edited && !!tile.value?.warn;
          return (
            <View
              key={tile.key}
              style={[
                styles.rowWrap,
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t(tile.label)}${tile.stagedText ? `: ${tile.stagedText}` : tile.value ? `: ${tile.value.text}` : ''}`}
                onPress={tile.onPress}
                className="active:opacity-75"
                style={styles.rowMain}
              >
                {warn ? (
                  <SafetySymbolBox icon={ph} tone="warn" size={32} />
                ) : (
                  <View accessible={false} style={styles.bareIconBox}>
                    <PhIcon name={ph} size={20} color={c.text2} />
                  </View>
                )}
                <View style={styles.rowText}>
                  <View style={styles.rowTitleLine}>
                    <Txt weight="semibold" numberOfLines={1} style={[styles.rowTitle, { color: c.title }]}>
                      {t(tile.label)}
                    </Txt>
                    {edited ? <View accessible={false} style={[styles.editedDot, { backgroundColor: c.link }]} /> : null}
                  </View>
                  {edited ? (
                    <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.rowVal, { color: c.link }]}>
                      {tile.stagedText}
                    </Txt>
                  ) : tile.value ? (
                    <View style={styles.rowSubLine}>
                      <Txt
                        variant="caption"
                        weight={tile.value.warn ? 'semibold' : 'regular'}
                        numberOfLines={1}
                        style={[styles.rowVal, { color: tile.value.warn ? c.warn : c.text2 }]}
                      >
                        {tile.value.text}
                      </Txt>
                      {tile.extra ? <PhIcon name="next" size={12} color={c.text2} /> : null}
                    </View>
                  ) : null}
                </View>
                {!tile.extra ? <PhIcon name="next" size={15} color={c.text2} /> : null}
              </Pressable>
              {tile.extra ? (
                <View style={[styles.rowExtra, { borderLeftColor: c.border }]}>
                  {tile.extra}
                </View>
              ) : null}
            </View>
          );
        })}
      </SafetyCard>
    </View>
  );
}

/** The staged commands each tile writes: a row whose command is waiting for Save shows a crisp amber badge. */
const TILE_COMMANDS: Record<string, string[]> = {
  fall: ['set_fall'], contacts: ['contacts:draft'], no_motion: ['set_no_motion'], tilt: ['set_tilt'], welfare: ['set_welfare'],
  power: ['set_low_battery'], report: ['set_report'], overspeed: ['set_overspeed'], volume: ['set_volume'], dnd: ['set_dnd'],
  switches: ['set_switches'], fall_mode: ['set_fall_mode'], buffer: ['set_fall_timer'], mount: ['set_install_height', 'set_work_range'], heatmap: ['set_heatmap_enable'],
};

function useWaitingTiles(id: string): ReadonlySet<string> {
  const staged = useStaged(id);
  return new Set(Object.entries(TILE_COMMANDS).filter(([, names]) => staged.some(s => names.some(n => s.key === `${id}:${n}`))).map(([tile]) => tile));
}

function sensorCardCopy(
  t: T,
  key: GridSensorKey,
  g: Partial<Groups> | undefined,
  stagedVal: unknown,
): { on: boolean; warnWhenOff: boolean; headline: string; meta: string } {
  const off = t('dev_off');
  if (key === 'fall') {
    const v = (stagedVal as Groups['fall'] | undefined) ?? g?.fall;
    const on = !!v?.on;
    const preset = fallPreset(v?.sens ?? null);
    const level = preset ? t(`fall_preset_${preset}`) : t('setting_custom', { n: v?.sens ?? '?' });
    return {
      on,
      warnWhenOff: true,
      headline: on ? level : off,
      meta: !on ? t('dev_tap_to_enable') : v?.call ? t('dev_sos_call_auto') : t('dev_tap_to_edit'),
    };
  }
  if (key === 'no_motion') {
    const v = (stagedVal as Groups['no_motion'] | undefined) ?? g?.no_motion;
    const on = !!v?.on;
    const m = v?.minutes;
    const dur = m == null ? '?' : m >= 60 && m % 60 === 0 ? t('h_n', { n: m / 60 }) : t('minutes_n', { n: m });
    return {
      on,
      warnWhenOff: true,
      headline: on ? dur : off,
      meta: !on ? t('dev_tap_to_enable') : v?.call ? t('dev_sos_call_auto') : t('dev_tap_to_edit'),
    };
  }
  if (key === 'tilt') {
    const v = (stagedVal as Groups['tilt'] | undefined) ?? g?.tilt;
    const on = !!v?.on;
    return {
      on,
      warnWhenOff: true,
      headline: on ? t('deg_n', { n: v?.angle ?? '?' }) : off,
      meta: !on ? t('dev_tap_to_enable') : v?.dial ? t('dev_sos_call_auto') : v?.seconds ? t('seconds_n', { n: v.seconds }) : t('dev_tap_to_edit'),
    };
  }
  const v = (stagedVal as Groups['welfare'] | undefined) ?? g?.welfare;
  const on = !!v?.on;
  const sec = v?.interval_s;
  const dur = sec == null ? '?' : sec >= 3600 && sec % 3600 === 0 ? t('h_n', { n: sec / 3600 }) : t('minutes_n', { n: Math.round(sec / 60) });
  return {
    on,
    warnWhenOff: false,
    headline: on ? dur : off,
    meta: !on ? t('dev_tap_to_enable') : v?.warning_s ? t('dev_warn_before', { n: Math.round(v.warning_s / 60) }) : t('dev_tap_to_edit'),
  };
}

/** 2x2 Protection Grid for the core lone-worker safety sensors (collapses to 1 column at >= 1.3x font scale). */
function ProtectionSensorGrid({
  id,
  tiles,
  g,
  values,
  waiting,
  onSelect,
}: {
  id: string;
  tiles: Tile[];
  g: Partial<Groups> | undefined;
  values: Record<string, TileValue | undefined>;
  waiting: ReadonlySet<string>;
  onSelect: (key: SettingKey) => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const staged = useStaged(id);
  const singleCol = useWindowDimensions().fontScale >= 1.3;

  const stagedByTile = new Map<string, unknown>();
  for (const [tileKey, names] of Object.entries(TILE_COMMANDS)) {
    const hit = staged.find(item => names.some(n => item.key === `${id}:${n}`));
    if (hit) stagedByTile.set(tileKey, hit.value);
  }

  const cards = tiles.map(tile => {
    const key = tile.key as GridSensorKey;
    const isStaged = waiting.has(key);
    const info = sensorCardCopy(t, key, g, stagedByTile.get(key));
    const val = values[key];
    return { tile, key, isStaged, info, val };
  });

  const activeCount = cards.filter(item => item.info.on).length;

  return (
    <View>
      <SafetySectionLabel
        icon="shield"
        label={t('dev_sec_protect')}
        right={t('dev_active_ratio', { on: activeCount, total: cards.length })}
      />
      <View style={[styles.gridWrap, singleCol && styles.gridSingle]}>
        {cards.map(({ tile, key, isStaged, info, val }) => {
          const a11yVal = isStaged ? t('setting_staged') : val?.text;
          return (
            <View
              key={key}
              style={[
                styles.gridCard,
                singleCol ? styles.gridCardFull : styles.gridCardHalf,
                {
                  backgroundColor: c.surface,
                  borderColor: isStaged ? c.link : c.border,
                },
              ]}
            >
              <View style={styles.gridCardTop}>
                <SafetyGlyph icon={tile.icon} width={32} size={22} />
                <QuickSwitch id={id} kind={key as QuickKind} label={t(tile.label)} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t(tile.label)}${a11yVal ? `: ${a11yVal}` : ''}`}
                onPress={() => onSelect(key)}
                className="active:opacity-75"
                style={styles.gridCardBody}
              >
                <View style={styles.gridNameRow}>
                  <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.text2, fontSize: 12.5, flexShrink: 1 }}>
                    {t(tile.label)}
                  </Txt>
                  {isStaged ? <View accessible={false} style={[styles.editedDot, { backgroundColor: c.link }]} /> : null}
                </View>
                <Txt weight="bold" numberOfLines={1} style={{ color: isStaged ? c.link : c.title, fontSize: 16, lineHeight: 21 }}>
                  {info.headline}
                </Txt>
                <View style={styles.gridMetaRow}>
                  <Txt variant="caption" numberOfLines={1} style={{ color: c.text2, fontSize: 11.5, flex: 1 }}>
                    {info.meta}
                  </Txt>
                  <PhIcon name="next" size={13} color={c.text2} />
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Live inline SOS call-order card right on the hub so supervisors verify who gets called in 0 taps. */
function InlineContactsCard({
  id,
  contacts,
  value,
  staged,
  onPress,
}: {
  id: string;
  contacts: NonNullable<Groups['contacts']>;
  value?: TileValue;
  staged: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const profiles = useProfiles();
  const labels = profiles.labels?.[id]?.contacts;
  const draft = useStagedItem(`${id}:contacts:draft`)?.value as EmergencyContact[] | undefined;

  const list: EmergencyContact[] = draft
    ? draft.filter(x => x.number)
    : contacts
        .filter(x => x.number)
        .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
        .map((x, idx) => {
          const slot = x.slot ?? idx + 1;
          return {
            slot,
            number: x.number,
            call: x.call,
            sms: x.sms,
            // A name the device holds wins over the label typed in the app.
            label: x.name || (labels?.[slot]?.number === x.number ? labels[slot]!.label : ''),
          };
        });

  const shown = list.slice(0, 3);
  const more = Math.max(0, list.length - shown.length);
  const empty = list.length === 0;
  return (
    <SafetyCard style={staged ? { borderColor: c.link } : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('dev_tile_contacts')}${staged ? `: ${t('setting_staged')}` : value ? `: ${value.text}` : ''}`}
        onPress={onPress}
        className="active:opacity-75"
        style={styles.sosHead}
      >
        <View style={styles.sosHeadLeft}>
          <PhIcon name="contacts" size={17} color={c.title} />
          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 14, flexShrink: 1 }}>
            {t('dev_tile_contacts')}
          </Txt>
          {staged ? <View accessible={false} style={[styles.editedDot, { backgroundColor: c.link }]} /> : null}
        </View>
        <View style={styles.sosEditLink}>
          <Txt variant="caption" weight="semibold" style={{ color: c.accent, fontSize: 12.5 }}>
            {t('dev_edit_short')}
          </Txt>
          <PhIcon name="next" size={13} color={c.accent} />
        </View>
      </Pressable>

      {empty ? (
        <Pressable onPress={onPress} className="active:opacity-75" style={[styles.sosEmptyRow, { borderTopColor: c.surface2 }]}>
          <Txt variant="caption" weight="semibold" style={{ color: c.warn, flex: 1 }}>
            {t('safety_val_contacts_none')}
          </Txt>
          <PhIcon name="plus" size={14} color={c.warn} />
        </Pressable>
      ) : (
        <>
          {shown.map(item => {
            const modes = [item.call ? t('dev_tag_call') : null, item.sms ? t('dev_tag_sms') : null].filter(Boolean).join(', ');
            return (
              <Pressable
                key={item.slot}
                onPress={onPress}
                className="active:opacity-75"
                style={[styles.sosItem, { borderTopColor: c.surface2 }]}
              >
                <View style={[styles.sosRank, { backgroundColor: c.surface2 }]}>
                  <Txt variant="caption" weight="bold" style={[styles.numerals, { color: c.title, fontSize: 11.5 }]}>
                    {item.slot}
                  </Txt>
                </View>
                <View style={styles.sosWhoWrap}>
                  <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: c.title, fontSize: 13 }}>
                    {item.label || t('ct_slot', { n: item.slot })}
                  </Txt>
                  <Txt variant="caption" muted numberOfLines={1} style={[styles.numerals, { fontSize: 12.5 }]}>
                    {item.number}
                  </Txt>
                </View>
                {modes ? (
                  <View style={[styles.sosTag, { backgroundColor: c.surface2 }]}>
                    <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 11, lineHeight: 14 }}>
                      {modes}
                    </Txt>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
          {more > 0 ? (
            <Pressable onPress={onPress} style={[styles.sosMoreRow, { borderTopColor: c.surface2 }]}>
              <Txt variant="caption" muted>{t('dev_more_contacts', { n: more })}</Txt>
            </Pressable>
          ) : null}
        </>
      )}
    </SafetyCard>
  );
}

/** Bottom-sheet editor for one setting, keeping the hub visible behind the scrim. */
function SettingEditorSheet({
  id,
  settingKey,
  online,
  onClose,
}: {
  id: string;
  settingKey: SettingKey | null;
  online: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const waiting = useStaged(id);
  const short = settingKey ? SHORT_SHEET_KEYS.has(settingKey) : false;

  const renderFooter = useCallback(
    (props: BottomSheetFooterProps) => (
      <BottomSheetFooter {...props} bottomInset={0}>
        <View style={[styles.sheetFooter, { borderTopColor: c.border, backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 12) }]}>
          {waiting.length > 0 ? (
            <StagedSaveBar device={id} online={online} noBottomSpacer />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('dev_sheet_done')}
              onPress={onClose}
              className="active:opacity-80"
              style={[styles.sheetDoneBtn, { backgroundColor: c.accent }]}
            >
              <Txt weight="semibold" style={{ color: c.onAccent, fontSize: 15 }}>
                {t('dev_sheet_done')}
              </Txt>
            </Pressable>
          )}
        </View>
      </BottomSheetFooter>
    ),
    [c.accent, c.border, c.onAccent, c.surface, id, insets.bottom, onClose, online, t, waiting.length],
  );

  return (
    <AnimatedSheetModal
      visible={settingKey !== null}
      onClose={onClose}
      dismissLabel={t('picker_close')}
      scrollable
      snapPoints={short ? ['54%', '86%'] : ['70%', '92%']}
      footerComponent={settingKey ? renderFooter : undefined}
    >
      {settingKey ? (
        <View style={styles.sheetRoot}>
          <View style={[styles.sheetHeader, { borderBottomColor: c.surface2 }]}>
            <SafetyGlyph icon={SETTING_ICON[settingKey]} width={30} size={22} />
            <Txt weight="bold" numberOfLines={1} accessibilityRole="header" style={[styles.sheetTitle, { color: c.title }]}>
              {t(SETTING_TITLE[settingKey])}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('picker_close')}
              onPress={onClose}
              className="active:opacity-70"
              style={[styles.sheetCloseBtn, { backgroundColor: c.surface2 }]}
            >
              <PhIcon name="close" size={16} color={c.title} />
            </Pressable>
          </View>

          <BottomSheetScrollView
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheetScrollContent, { paddingBottom: insets.bottom + 96 }]}
            keyboardShouldPersistTaps="handled"
          >
            <EviewSettingForm id={id} settingKey={settingKey} />
          </BottomSheetScrollView>
        </View>
      ) : null}
    </AnimatedSheetModal>
  );
}

const toGrid = (
  section: Pick<Section, 'tiles'>,
  values: Record<string, TileValue | undefined> = {},
  waiting: ReadonlySet<string> = new Set(),
  waitingText = '',
  onSelect: (key: AnyKey) => void = openRoute,
  quick?: (key: string, label: StringKey) => ReactNode,
) =>
  section.tiles.map((x): GridTile => ({
    key: x.key,
    icon: x.icon,
    label: x.label,
    onPress: () => onSelect(x.key),
    value: values[x.key],
    stagedText: waiting.has(x.key) ? waitingText : undefined,
    extra: quick?.(x.key, x.label),
  }));

/** `extra`: more rows after the device's own (if any). */
export function EviewSettingsHub({ id, online = true, extra }: { id: string; online?: boolean; extra?: ReactNode }) {
  const { t } = useTranslation();
  const q = useDeviceSettings(id);
  const s = q.data;
  const g = s?.settings;
  const values = tileValues(t, g);
  const waiting = useWaitingTiles(id);
  const [sheetKey, setSheetKey] = useState<SettingKey | null>(null);

  const quick = (key: string, label: StringKey) => (QUICK_KINDS.includes(key) ? <QuickSwitch id={id} kind={key as QuickKind} label={t(label)} /> : null);
  const sections = settingSections(g as Record<string, unknown> | undefined);

  if (q.isPending) return <Txt muted>{t('loading')}</Txt>;
  if (q.error && !s) return <Banner tone="bad" text={t('load_err', { e: errorMessage(t, q.error) })} />;
  if (s && !s.ts) return <><Banner tone="info" text={t('ev_not_read')} />{extra}</>;
  if (!sections.length && !extra) return <Txt muted>{t('safety_settings_missing')}</Txt>;

  const protectSection = sections.find(sec => sec.title === 'dev_sec_protect');
  const gridTiles = protectSection?.tiles.filter(tile => (PROTECTION_GRID_KEYS as readonly string[]).includes(tile.key)) ?? [];
  const otherSections = sections.filter(sec => sec.title !== 'dev_sec_protect');

  const openEditor = (key: AnyKey) => {
    if (key === 'contacts') {
      openRoute('contacts');
      return;
    }
    setSheetKey(key as SettingKey);
  };

  return (
    <>
      {s?.queue.length ? <QueueCard id={id} queue={s.queue} done={[]} /> : null}
      {gridTiles.length > 0 ? (
        <ProtectionSensorGrid
          id={id}
          tiles={gridTiles}
          g={g}
          values={values}
          waiting={waiting}
          onSelect={key => setSheetKey(key)}
        />
      ) : null}
      {g?.contacts ? (
        <InlineContactsCard
          id={id}
          contacts={g.contacts}
          value={values.contacts}
          staged={waiting.has('contacts')}
          onPress={() => openRoute('contacts')}
        />
      ) : null}
      {otherSections.map(section => (
        <TileSection
          key={section.title}
          title={section.title}
          icon={section.icon}
          tiles={toGrid(section, values, waiting, t('setting_staged'), openEditor, quick)}
        />
      ))}
      {extra}
      <SettingEditorSheet
        id={id}
        settingKey={sheetKey}
        online={online}
        onClose={() => setSheetKey(null)}
      />
    </>
  );
}

/** Kept for NaviCare family room radar support (excluded in Navi Safety). */
export function RadarSettingsHub({ id, online, extra }: { id: string; online: boolean; extra?: ReactNode }) {
  const { t } = useTranslation();
  const q = useDeviceSettings(id);
  const s = q.data;
  const g = s?.radar;
  const waiting = useWaitingTiles(id);
  if (q.isPending) return <Txt muted>{t('loading')}</Txt>;
  if (q.error && !s) return <Banner tone="bad" text={t('load_err', { e: errorMessage(t, q.error) })} />;
  if (!g) return <><Banner tone="info" text={t('radar_not_read')} />{extra}</>;
  const tiles: Tile[] = [
    { key: 'fall_mode', icon: 'fall', label: 'radar_fall_mode' },
    { key: 'buffer', icon: 'clock', label: 'radar_buffer' },
    { key: 'mount', icon: 'sliders', label: 'radar_mount' },
    { key: 'heatmap', icon: 'pulse', label: 'radar_heatmap' },
  ];
  const values: Record<string, TileValue | undefined> = {
    fall_mode: g.fall_mode === null ? undefined : { text: t(`fall_preset_${g.fall_mode === 0 ? 'sensitive' : 'quiet'}`) },
    buffer: g.fall_timer === null ? undefined : { text: t('seconds_n', { n: g.fall_timer }) },
    mount: g.install_height !== null && g.work_range !== null ? { text: `${t('radar_cm_n', { n: Math.round(g.install_height * 100) })}, ${t('radar_m_n', { n: g.work_range })}` } : undefined,
    heatmap: { text: t(g.heatmap_enable ? 'on' : 'off') },
  };
  return <>
    {!online ? <Banner tone="warn" text={t('radar_offline_note')} /> : null}
    <TileSection title="dev_sec_protect" icon="shield" tiles={toGrid({ tiles }, values, waiting, t('setting_staged'))} />
    {extra}
  </>;
}

const styles = StyleSheet.create({
  numerals: { fontVariant: ['tabular-nums'] },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridSingle: { flexDirection: 'column' },
  gridCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 12,
    gap: 8,
  },
  gridCardHalf: { flexGrow: 1, flexBasis: '47%', minWidth: 150 },
  gridCardFull: { width: '100%' },
  gridCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  gridCardBody: { gap: 3, minHeight: 54, justifyContent: 'flex-end' },
  gridNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  gridMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },

  sosHead: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sosHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  sosEditLink: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  sosEmptyRow: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sosItem: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sosRank: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sosWhoWrap: { flex: 1, minWidth: 0, gap: 1 },
  sosTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7, borderCurve: 'continuous', flexShrink: 0 },
  sosMoreRow: { paddingHorizontal: 14, paddingVertical: 8, },

  rowWrap: { flexDirection: 'row', alignItems: 'center' },
  rowMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  bareIconBox: { width: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rowTitle: { fontSize: 14.5, lineHeight: 19, flexShrink: 1 },
  rowSubLine: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  rowVal: { fontSize: 12.5, lineHeight: 16, flexShrink: 1 },
  editedDot: { width: 8, height: 8, borderRadius: 4 },
  rowExtra: {
    paddingLeft: 10,
    paddingRight: 12,
    justifyContent: 'center',
    minHeight: 32,
  },

  sheetRoot: { flex: 1 },
  sheetHeader: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sheetTitle: { flex: 1, fontSize: 17, lineHeight: 22 },
  sheetCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: { flex: 1 },
  sheetScrollContent: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  sheetFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  sheetDoneBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
