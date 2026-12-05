// Navi Safety: a red band above the tab bar on every tab while any incident has no owner. It disappears the moment someone
// accepts, so red always means "nobody is on this". Tapping opens the most urgent one.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { ServerIncident } from '@/api/schemas';
import { isSafetyVariant } from '@/config/variant';
import { qk } from '@/hooks/queries';
import { kindSeverity, kindText, splitKinds } from '@/lib/alarms';
import { compareServerIncidentPriority } from '@/lib/safetyPriority';
import { useApi } from '@/session/session';
import { useServerIncidents } from '@/state/serverIncidents';
import { TOUCH, useTheme } from '@/theme';

import { Icon } from './parts';
import { Txt } from './ui';

export const BAND_HEIGHT = TOUCH;

/** Unaccepted emergencies, most urgent first. Warnings (low battery, left a zone) stay in the lists: the band is for what needs a person now. */
export function useUnownedIncidents(): ServerIncident[] {
  const server = useServerIncidents();
  const api = useApi();
  // Navi Safety does not use AeroSense room sensors, so an incident from one never reaches the band.
  const rooms = useQuery({ queryKey: qk.devices, queryFn: () => api.devices(), select: rows => rows.filter(d => d.protocol === 'radar').map(d => d.id), enabled: isSafetyVariant() });
  return useMemo(() => {
    if (!isSafetyVariant()) return [];
    const hidden = new Set(rooms.data ?? []);
    return [...server.rows.values()].filter(r => !hidden.has(r.device) && r.lifecycle === 'new' && splitKinds(r.kind).some(k => kindSeverity(k) === 'critical'))
      .sort(compareServerIncidentPriority);
  }, [server, rooms.data]);
}

export function IncidentBand({ items, bottom }: { items: ServerIncident[]; bottom: number }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const top = items[0];
  if (!top) return null;
  const what = splitKinds(top.kind).map(k => kindText(t, k)).join(', ');
  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <Pressable
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        accessibilityLabel={`${t('band_unowned', { n: items.length })}. ${top.name ?? ''} ${what}. ${t('band_open')}`}
        onPress={() => router.push({ pathname: '/sos', params: { id: top.id, device: top.device } })}
        style={[styles.band, { backgroundColor: c.sosFill }]}
        className="active:opacity-85"
      >
        <Icon name="alert" color="#FFFFFF" size={22} />
        <View style={styles.text}>
          <Txt weight="semibold" style={styles.white} numberOfLines={1}>{t('band_unowned', { n: items.length })}</Txt>
          <Txt variant="caption" style={styles.white} numberOfLines={1}>{top.name ? `${top.name}: ${what}` : what}</Txt>
        </View>
        <Txt variant="caption" weight="semibold" style={styles.white}>{t('band_open')}</Txt>
        <Icon name="chevron-right" color="#FFFFFF" size={20} />
      </Pressable>
    </View>
  );
}

export const STRIP_HEIGHT = 44;

/** Navi Safety: a thin red strip under the status bar on pushed screens (settings, zones, a worker page) while an emergency has no owner. The tabs show it themselves. */
export function IncidentStrip({ items, top }: { items: ServerIncident[]; top: number }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const first = items[0];
  if (!first) return null;
  const what = splitKinds(first.kind).map(k => kindText(t, k)).join(', ');
  return (
    <Pressable
      accessibilityRole="alert"
      accessibilityLabel={`${t('band_unowned', { n: items.length })}. ${first.name ?? ''} ${what}. ${t('band_open')}`}
      onPress={() => router.push({ pathname: '/sos', params: { id: first.id, device: first.device } })}
      style={[styles.strip, { backgroundColor: c.sosFill, height: top + STRIP_HEIGHT, paddingTop: top }]}
    >
      <Icon name="alert" color="#FFFFFF" size={18} />
      <Txt variant="caption" weight="semibold" numberOfLines={1} style={[styles.white, styles.stripText]}>{t('band_unowned', { n: items.length })}</Txt>
      <Txt variant="caption" weight="semibold" style={styles.white}>{t('band_open')}</Txt>
      <Icon name="chevron-right" color="#FFFFFF" size={18} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  stripText: { flex: 1 },
  wrap: { position: 'absolute', left: 0, right: 0 },
  band: { minHeight: BAND_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6 },
  text: { flex: 1, minWidth: 0 },
  white: { color: '#FFFFFF' },
});
