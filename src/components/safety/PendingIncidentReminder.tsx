import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { isSafetyVariant } from '@/config/variant';
import { kindSeverity, splitKinds } from '@/lib/alarms';
import { compareServerIncidentPriority } from '@/lib/safetyPriority';
import { useServerIncidents } from '@/state/serverIncidents';
import { TOUCH, useTheme } from '@/theme';

import { Txt } from '../ui';
import { PhIcon } from './PhIcon';

const MAIN_ROUTES = new Set(['/', '/team', '/alerts', '/sos', '/onboarding', '/sign-in']);

/** Existing and dismissed emergencies remain reachable while a supervisor is inside another task. */
export function PendingIncidentReminder() {
  const pathname = usePathname();
  const params = useLocalSearchParams<{ id?: string }>();
  if (!isSafetyVariant() || MAIN_ROUTES.has(pathname) || pathname.startsWith('/smart')) return null;
  return <Reminder suppressDeviceId={pathname === '/worker' ? params.id : undefined} />;
}

function Reminder({ suppressDeviceId }: { suppressDeviceId?: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const server = useServerIncidents();
  const cases = [...server.rows.values()].filter(r => r.protocol !== 'radar' && r.lifecycle === 'new' && splitKinds(r.kind).some(k => kindSeverity(k) === 'critical')).sort(compareServerIncidentPriority);
  const first = cases[0];
  if (!server.ready || !first) return null;
  // On the worker's own dossier page, their unowned emergency card is already front and center.
  if (suppressDeviceId && cases.every(r => r.device === suppressDeviceId)) return null;
  return <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel={t('band_unowned', { n: cases.length }) + '. ' + t('band_open')} onPress={() => router.push({ pathname: '/sos', params: { id: first.id, device: first.device } })} style={[styles.row, { backgroundColor: c.sosWeak, borderBottomColor: c.sosBorder }]} className="active:opacity-80">
    <PhIcon name="siren" fill size={18} color={c.sosText} />
    <Txt variant="caption" weight="semibold" style={{ flex: 1, color: c.sosText }}>{t('band_unowned', { n: cases.length })}</Txt>
    <Txt variant="caption" weight="bold" style={{ color: c.sosText }}>{t('band_open')}</Txt>
    <PhIcon name="next" size={16} color={c.sosText} />
  </Pressable>;
}

const styles = StyleSheet.create({
  row: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
});
