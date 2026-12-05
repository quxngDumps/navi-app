// Full-screen urgent takeover shown across Navi Safety whenever a new unaccepted emergency arrives.
// Gives the HSE manager one-tap Accept, Call, or View Details from anywhere in the app.
import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import type { ServerIncident } from '@/api/schemas';
import { useUnownedIncidents } from '@/components/IncidentBand';
import { Avatar } from '@/components/parts';
import { Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { useDevice, usePlaceName, useZones } from '@/hooks/queries';
import { useAlarmRing } from '@/hooks/useAlarmRing';
import { useWaitingText } from '@/hooks/useWaitingText';
import { useIncidentActions } from '@/hooks/useIncidentWorkflow';
import { incidentKeys } from '@/hooks/useServerIncidentSync';
import { useWearer } from '@/hooks/useWearer';
import { useWearerRing } from '@/hooks/useWearerRing';
import { parsePushData } from '@/push/payload';
import { ringKindFor } from '@/lib/alarmRing';
import { kindText, splitKinds } from '@/lib/alarms';
import { ago } from '@/lib/format';
import { useAccount } from '@/session/session';
import { selectWatch } from '@/state/selection';
import { useServerIncidents } from '@/state/serverIncidents';
import { TOUCH, useTheme } from '@/theme';
import { MOTION_EASING, useReducedMotion, useUrgentPulse } from '@/theme/motion';

import { PhIcon } from './PhIcon';
import { batteryIconOf, callIncidentWorker, clockTime, resolveIncidentSite, signalReadout } from './incidentDisplay';

const WHITE = '#FFFFFF';
/** The takeover is a modal-scale event: a little longer than a control, still under half a second. */
const ENTER_MS = 280;
/** Global emergency modal host mounted inside AppLayout for Navi Safety. */
export function IncidentAlertModal() {
  const pathname = usePathname();
  const qc = useQueryClient();
  const unowned = useUnownedIncidents();
  const server = useServerIncidents();
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    if (!isSafetyVariant() || typeof Notifications.addNotificationReceivedListener !== 'function') return;
    const sub = Notifications.addNotificationReceivedListener(notification => {
      // An SOS or fall push brings the incident (and with it the full-screen alert) up at once, not at the next 15 s refresh.
      if (parsePushData(notification.request.content.data).urgent) void qc.invalidateQueries({ queryKey: incidentKeys.open });
    });
    return () => sub.remove();
  }, [qc]);

  if (!isSafetyVariant() || !server.ready) return null;

  const blockedRoute = pathname === '/sos' || pathname === '/onboarding' || pathname === '/sign-in';
  const unownedIds = new Set(unowned.map(r => r.id));
  const suppressed = new Set(dismissed.filter(id => unownedIds.has(id)));
  const active = blockedRoute
    ? undefined
    : unowned.find(r => !server.baselineIds.has(r.id) && !suppressed.has(r.id));

  if (!active) return null;

  const dismiss = (id: string) =>
    setDismissed(prev => {
      const activeOnly = prev.filter(x => unownedIds.has(x));
      return activeOnly.includes(id) ? activeOnly : [...activeOnly, id];
    });

  return (
    <IncidentPopupSheet
      incident={active}
      moreCount={Math.max(0, unowned.length - 1)}
      onDismiss={() => dismiss(active.id)}
    />
  );
}

function IncidentPopupSheet({
  incident,
  moreCount,
  onDismiss,
}: {
  incident: ServerIncident;
  moreCount: number;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const largeText = useWindowDimensions().fontScale >= 1.3;
  const { canWrite } = useAccount();
  const waiting = useWaitingText(incident.ts);

  const device = useDevice(incident.device).data;
  const zones = useZones().data ?? [];
  const wearer = useWearer(device ?? { id: incident.device, name: incident.name ?? null });
  const ring = useWearerRing(device);
  const actions = useIncidentActions(incident.id);
  const pulseStyle = useUrgentPulse(true);

  const lat = incident.lat ?? device?.position?.lat ?? null;
  const lon = incident.lon ?? device?.position?.lon ?? null;
  const place = usePlaceName(lat !== null && lon !== null ? { lat, lon, address: device?.position?.address ?? null } : null);
  const site = resolveIncidentSite(lat, lon, zones, device?.site ?? null);
  const signal = signalReadout(t, device);
  const battery = device?.battery ?? null;
  const what = splitKinds(incident.kind).map(k => kindText(t, k)).join(', ');
  const whoMeta = [device?.role, device?.team].filter(Boolean).join(', ');
  const phone = wearer.phone || incident.phone;

  // The takeover zooms in: the content rises from 92% to full size while it fades up, over the red screen that the
  // Modal itself fades in. The red backdrop stays still so the edges never show through, and it replays when another
  // incident takes over. Rare event, so it may be noticed; reduced motion keeps the fade and drops the zoom.
  const enter = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    enter.set(reduced ? 1 : 0);
    if (!reduced) enter.set(withTiming(1, { duration: ENTER_MS, easing: MOTION_EASING }));
  }, [enter, incident.id, reduced]);

  const zoomStyle = useAnimatedStyle(() => {
    const v = enter.get();
    return {
      opacity: v,
      transform: reduced ? [] : [{ scale: 0.92 + 0.08 * v }],
    };
  });

  // The phone rings and vibrates while this is on screen. Any deliberate action silences it at once, before the
  // action finishes, so Accept on a slow network does not keep ringing.
  const { silence, silenced } = useAlarmRing(incident.id, ringKindFor(splitKinds(incident.kind)));

  const openCase = () => {
    silence();
    onDismiss();
    selectWatch(incident.device);
    router.push({ pathname: '/sos', params: { id: incident.id, device: incident.device } });
  };

  const acceptAndOpen = async () => {
    silence();
    const ok = await actions.accept();
    if (ok) openCase();
  };

  const handleCall = () => {
    silence();
    callIncidentWorker(phone, incident.device, wearer.name, onDismiss);
  };

  const handleLater = () => {
    silence();
    onDismiss();
  };

  return (
    <Modal
      visible
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      // Back must not silently drop an unaccepted emergency; Later and the close button are the deliberate ways out.
      onRequestClose={() => undefined}
    >
      <View
        accessibilityViewIsModal
        style={[
          styles.root,
          {
            backgroundColor: c.sosFill,
            paddingTop: Math.max(insets.top + 8, 24),
            paddingBottom: insets.bottom + 20,
          },
        ]}
      >
        <StatusBar style="light" />
        <Animated.View style={[styles.enterWrap, zoomStyle]}>
        <View style={styles.topRow}>
          <View style={styles.urgentBadge}>
            <Animated.View style={pulseStyle}>
              <PhIcon name="siren" fill size={16} color={WHITE} />
            </Animated.View>
            <Txt weight="bold" style={styles.urgentBadgeText}>{t('inc_popup_tag')}</Txt>
          </View>
          {moreCount > 0 ? (
            <View style={styles.moreBadge}>
              <Txt variant="caption" weight="semibold" numberOfLines={1} style={styles.moreText}>{t('inc_popup_more', { n: moreCount })}</Txt>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(silenced ? 'inc_popup_muted' : 'inc_popup_mute')}
            accessibilityState={{ disabled: silenced }}
            disabled={silenced}
            onPress={silence}
            style={[styles.muteBtn, silenced && styles.muteBtnDone]}
            className="active:opacity-75"
          >
            <PhIcon name="volume" size={18} color={WHITE} />
            <Txt variant="caption" weight="semibold" numberOfLines={1} style={styles.muteText}>{t(silenced ? 'inc_popup_muted' : 'inc_popup_mute')}</Txt>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('inc_popup_dismiss_a11y')}
            onPress={handleLater}
            style={styles.closeBtn}
            className="active:opacity-75"
          >
            <PhIcon name="close" size={20} color={WHITE} />
          </Pressable>
        </View>

        {/* Scrolls when the text is large or the screen short, so Accept and Call below never clip. */}
        <ScrollView style={styles.flex} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        <Animated.View style={styles.center}>
          <View style={styles.avatarRingInner}>
            <Avatar uri={wearer.photo} name={wearer.name} color={wearer.color} ring={ring} size={84} />
          </View>
          <Txt variant="h1" weight="bold" style={styles.name} accessibilityRole="header">{wearer.name}</Txt>
          <View style={styles.kindPill}>
            <PhIcon
              name={incident.kind.toLowerCase().includes('fall') ? 'fall' : incident.kind.toLowerCase().includes('motion') || incident.kind.toLowerCase().includes('tilt') ? 'walk' : 'siren'}
              fill={!incident.kind.toLowerCase().includes('fall') && !incident.kind.toLowerCase().includes('motion') && !incident.kind.toLowerCase().includes('tilt')}
              size={18}
              color={WHITE}
            />
            <Txt weight="semibold" style={styles.kindText}>{what}</Txt>
          </View>
          <Txt variant="caption" style={styles.when}>
            {waiting ?? ago(t, incident.ts)}{clockTime(incident.ts) ? ` (${clockTime(incident.ts)})` : ''}
          </Txt>

          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <PhIcon name={site ? 'building' : 'pin'} size={18} color={WHITE} />
              <View style={styles.flex}>
                {site ? <Txt weight="bold" style={styles.infoPrimary}>{site}</Txt> : null}
                <Txt variant={site ? 'caption' : 'body'} weight={site ? 'medium' : 'semibold'} style={styles.infoText}>
                  {place ?? (lat !== null && lon !== null ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : t('inc_location_unknown'))}
                </Txt>
              </View>
            </View>

            {whoMeta ? (
              <View style={[styles.infoRow, styles.infoDivider]}>
                <PhIcon name="users" size={18} color={WHITE} />
                <Txt variant="caption" weight="medium" style={styles.infoText}>{whoMeta}</Txt>
              </View>
            ) : null}

            {battery !== null || signal ? (
              <View style={[styles.infoRow, styles.infoDivider]}>
                {battery !== null ? (
                  <View style={styles.telemetryItem}>
                    <PhIcon name={batteryIconOf(battery)} size={17} color={WHITE} />
                    <Txt variant="caption" weight="semibold" style={styles.infoText}>
                      {t('battery')} {battery}%
                    </Txt>
                  </View>
                ) : null}
                {signal ? (
                  <View style={styles.telemetryItem}>
                    <PhIcon name={signal.icon} size={17} color={WHITE} />
                    <Txt variant="caption" weight="semibold" style={styles.infoText}>
                      {signal.label}
                    </Txt>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </Animated.View>
        </ScrollView>

        <View style={styles.actions}>
          {canWrite ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('inc_accept')}
              accessibilityState={{ busy: actions.busy, disabled: actions.busy }}
              disabled={actions.busy}
              onPress={() => void acceptAndOpen()}
              style={[styles.primaryBtn, actions.busy && styles.busy]}
              className="active:opacity-85"
            >
              <PhIcon name="hand" size={22} color={c.sosFill} />
              <Txt weight="bold" style={[styles.primaryBtnText, { color: c.sosFill }]}>{t('inc_accept')}</Txt>
            </Pressable>
          ) : null}

          <View style={[styles.secondaryRow, largeText && styles.secondaryRowStacked]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('call_name', { name: wearer.name })}
              onPress={handleCall}
              style={styles.secondaryBtn}
              className="active:opacity-80"
            >
              <PhIcon name="phoneCall" size={20} color={WHITE} />
              <Txt weight="semibold" style={styles.secondaryBtnText} numberOfLines={1}>
                {t('safety_call_short')}
              </Txt>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('inc_popup_open')}
              onPress={openCase}
              style={canWrite ? styles.secondaryBtn : [styles.primaryBtn, styles.flex]}
              className="active:opacity-80"
            >
              <PhIcon name="navigate" size={20} color={canWrite ? WHITE : c.sosFill} />
              <Txt
                weight={canWrite ? 'semibold' : 'bold'}
                style={canWrite ? styles.secondaryBtnText : [styles.primaryBtnText, { color: c.sosFill }]}
                numberOfLines={1}
              >
                {t('inc_popup_open')}
              </Txt>
            </Pressable>
          </View>

          {actions.failed ? (
            <Txt variant="caption" accessibilityLiveRegion="polite" style={styles.errorText}>{t('inc_failed')}</Txt>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('inc_popup_later')}
            onPress={handleLater}
            style={styles.laterBtn}
            className="active:opacity-70"
          >
            <Txt variant="caption" weight="semibold" style={styles.laterText}>{t('inc_popup_later')}</Txt>
          </Pressable>
        </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16 },
  enterWrap: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  urgentBadgeText: { color: WHITE, fontSize: 13, lineHeight: 17 },
  moreBadge: {
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  moreText: { color: WHITE, fontSize: 12, lineHeight: 16 },
  muteBtn: {
    marginLeft: 'auto',
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  muteBtnDone: { opacity: 0.65 },
  muteText: { color: WHITE, fontSize: 13, lineHeight: 17 },
  closeBtn: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: { flexGrow: 1, justifyContent: 'center', paddingVertical: 8 },
  center: { alignItems: 'center', gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  avatarRingInner: {
    borderRadius: 999,
    borderWidth: 3,
    borderColor: WHITE,
    overflow: 'hidden',
    backgroundColor: WHITE,
  },
  name: { color: WHITE, fontSize: 30, lineHeight: 36, textAlign: 'center' },
  kindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.24)',
  },
  kindText: { color: WHITE, fontSize: 16, lineHeight: 22 },
  when: { color: 'rgba(255,255,255,0.9)', fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
  infoCard: {
    width: '100%',
    marginTop: 6,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(0,0,0,0.22)',
    overflow: 'hidden',
  },
  infoRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  infoDivider: { alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  infoPrimary: { color: WHITE, fontSize: 15, lineHeight: 20 },
  infoText: { color: WHITE, fontSize: 14, lineHeight: 20, opacity: 0.95 },
  telemetryItem: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 16 },
  actions: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 10 },
  primaryBtn: {
    minHeight: 54,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: WHITE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  primaryBtnText: { fontSize: 16.5, lineHeight: 22 },
  busy: { opacity: 0.65 },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondaryRowStacked: { flexDirection: 'column' },
  secondaryBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    backgroundColor: 'rgba(0,0,0,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  secondaryBtnText: { color: WHITE, fontSize: 15.5, lineHeight: 20 },
  errorText: { color: WHITE, textAlign: 'center' },
  laterBtn: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  laterText: { color: 'rgba(255,255,255,0.85)', textDecorationLine: 'underline' },
});
