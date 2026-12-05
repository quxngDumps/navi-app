// Cảnh báo khẩn cấp: red only while the shared incident is open. Opened from the Home
// banner, the Thông báo list, or by tapping an urgent notification.
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IncidentChip } from '@/components/IncidentChip';
import { SafetyIncident } from '@/components/SafetyIncident';
import { isSafetyVariant } from '@/config/variant';
import { useDeadlineNow, useIncidents } from '@/hooks/useIncidents';
import { Icon } from '@/components/parts';
import { DemoBanner } from '@/components/DemoBanner';
import { askPhoneAndCall, dial } from '@/components/PhoneSheet';
import { Button, Card, Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { useAlarms, useDevice, useDevices, usePlaceName } from '@/hooks/queries';
import { useAlertTitle } from '@/hooks/useAlertTitle';
import { useWearerRing } from '@/hooks/useWearerRing';
import { freshness, POSITION_FRESH_MS } from '@/lib/freshness';
import { useWearer } from '@/hooks/useWearer';
import { kindText, splitKinds } from '@/lib/alarms';
import { isEview, isRadar } from '@/lib/family';
import { alertItems } from '@/lib/alertList';
import { errorMessage, formatTime, precision } from '@/lib/format';
import { directionsUrl } from '@/platform/system';
import { endOf, signalOf } from '@/lib/status';
import { markFalseAlarm, markHandled } from '@/state/profiles';
import { useTheme } from '@/theme';
import { openUrl } from '@/platform/openUrl';

const WHITE = '#FFFFFF';

/** Navi Safety has its own shared-incident screen; the family app keeps this emergency screen. */
export default function Sos() {
  return isSafetyVariant() ? <SafetyIncident /> : <FamilySos />;
}

function FamilySos() {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { id, device } = useLocalSearchParams<{ id?: string; device?: string }>();
  const detail = useDevice(device);
  const alarms = useAlarms(device);
  const devices = useDevices();
  const lifecycle = useIncidents(alarms.data ?? []);
  const incident = lifecycle.find(i => i.id === id && i.device === device);
  const urgent = incident?.state === 'open';
  const foreground = urgent ? WHITE : c.text;
  const d = detail.data ?? devices.data?.find(d => d.id === device);
  const pinRing = useWearerRing(d);
  const wearer = useWearer(d ?? (device ? { id: device, name: null } : null));
  const error = detail.error || alarms.error;
  const loading = !!device && !!id && (detail.isPending || alarms.isPending) && !error;
  const alarm = alarms.data?.find(a => a.id === id);
  const item = alarm ? alertItems([alarm], [], device ?? '')[0] : undefined;
  const title = useAlertTitle();
  const room = isRadar(d);
  // Where the alarm happened if the watch had a GPS fix then, otherwise its newest known position.
  const alarmPosition = alarm?.lat != null && alarm.lon != null;
  const positionTs = alarmPosition ? alarm?.ts : d?.position?.ts;
  const positionNow = useDeadlineNow(positionTs ? [Date.parse(positionTs) + POSITION_FRESH_MS + 1] : []);
  const lat = alarmPosition ? alarm.lat! : d?.position?.lat ?? null;
  const lon = alarmPosition ? alarm.lon! : d?.position?.lon ?? null;
  const place = usePlaceName(lat !== null && lon !== null ? { lat, lon, address: alarmPosition ? null : d?.position?.address } : null);
  const isHandled = incident?.state === 'acknowledged';
  const ended = alarm ? endOf(alarm, alarms.data ?? []) : undefined;
  const signal = signalOf(detail.data);

  const when = formatTime(alarm?.ts);

  return (
    <View className="flex-1" style={{ backgroundColor: urgent ? c.sosFill : c.bg }}>
      <StatusBar style={urgent || isDark ? 'light' : 'dark'} />
      <ScrollView contentContainerClassName="w-full max-w-[760px] gap-4 self-center px-4" contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24 }}>
        <View className="-mx-2 min-h-touch flex-row items-center">
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel={t('back')} className="h-touch w-touch items-center justify-center">
            <Icon name="chevron-left" color={foreground} size={30} />
          </Pressable>
          <Txt weight="semibold" className="flex-1 text-center text-[20px]" style={{ color: foreground }} accessibilityRole="header">
            {t('sos_title')}
          </Txt>
          <View className="h-touch w-touch" />
        </View>
        <DemoBanner />

        <View className="flex-row items-center gap-4">
          <View className="h-16 w-16 items-center justify-center rounded-[20px] bg-white">
            <Icon name={urgent ? "shield-alert" : "shield-check-outline"} color={urgent ? c.sosFill : c.text2} size={40} />
          </View>
          <View className="flex-1">
            <Txt variant="h2" style={{ color: foreground }} accessibilityRole="header">
              {item ? title(item, wearer.name, room) : wearer.name || t('sos_title')}
            </Txt>
            <Txt style={{ color: foreground }}>{when}</Txt>{wearer.subtitle ? <Txt style={{ color: foreground }}>{wearer.subtitle}</Txt> : null}
          </View>
        </View>

        {error || !item || !d ? <Card className="gap-3">
          <Txt weight="semibold">{loading ? t('loading') : t('sos_unavailable')}</Txt>
          <Txt muted>{error ? errorMessage(t, error) : loading ? t('sos_loading_detail') : t('sos_unavailable_detail')}</Txt>
          {device ? <Button label={t('retry')} onPress={() => { void detail.refetch(); void alarms.refetch(); void devices.refetch(); }} busy={detail.isFetching || alarms.isFetching} /> : null}
        </Card> : null}

        {ended ? <Card><Txt>{t('sos_ended', { time: formatTime(ended.ts), what: splitKinds(ended.kind).map(k => kindText(t, k)).join(', ') })}</Txt></Card> : null}
        {incident ? <View className="gap-2"><IncidentChip incident={incident} />
          {incident.closedReason === 'expired' ? <Txt style={{ color: foreground }}>{t(alarm?.historical ? 'incident_historical' : 'incident_expired')}</Txt> : null}
        </View> : null}

        {lat !== null && lon !== null ? (
          <Card className="h-[210px] overflow-hidden p-0">
            <WatchMap
              className="absolute inset-0"
              accessibilityLabel={t('map_label', { name: wearer.name })}
              camera={{ center: [lon, lat], zoom: 16 }}
              dot={[lon, lat]}
              accuracy={!alarmPosition && d?.position?.source === 'lbs' ? d.position.accuracy : null}
              photo={wearer.photo}
              name={wearer.name}
              pinColor={pinRing}
              identityColor={wearer.color}
              stale={freshness(positionTs, d?.online ?? false, 'position', positionNow).state === 'stale'}
              interactive={false}
            />
          </Card>
        ) : null}

        <Card className="gap-0 overflow-hidden p-0">
          <Fact icon="map-marker-outline" first title={place ?? (lat !== null && lon !== null ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : t('no_pos_err'))}
            sub={[alarmPosition ? t('gps') : d?.position ? precision(t, d.position, { showSource: isEview(d) }) : null, !alarmPosition && d?.position ? t('location_reported', { time: formatTime(d.position.ts) }) : null].filter(Boolean).join(', ') || undefined} />
          {room ? null : <View className="flex-row border-t-hairline border-line">
            <View className="min-h-touch flex-1 flex-row items-center gap-2 px-4 py-3">
              <Icon name="battery-medium" size={20} />
              <Txt variant="caption" style={styles.numerals}>{t('battery')} {d?.battery ?? '–'}%</Txt>
            </View>
            <View className="min-h-touch flex-1 flex-row items-center gap-2 px-4 py-3">
              <Icon name="signal-cellular-3" size={20} />
              <Txt variant="caption">{t(`signal_${signal}`)}</Txt>
            </View>
          </View>}
        </Card>

        <SosActions room={room} deviceId={device} name={wearer.name} phone={wearer.phone} lat={lat} lon={lon} urgent={urgent} />

        {incident && (urgent || isHandled) ? <Button
          variant={urgent ? 'outlineLight' : 'secondary'}
          label={isHandled ? t('handling_marked') : t('handling')}
          icon={isHandled ? <Icon name="check" size={18} color={urgent ? c.sosFill : c.title} /> : undefined}
          disabled={!urgent || !id || !item}
          onPress={() => {
            if (id && item) markHandled(id);
          }}
        /> : null}
        {incident && (urgent || isHandled) ? <Pressable accessibilityRole="button" accessibilityLabel={t('incident_false_alarm')} onPress={() => { if (id) markFalseAlarm(id); }} className="min-h-touch items-center justify-center active:opacity-70">
          <Txt weight="medium" style={{ color: foreground, textDecorationLine: 'underline' }}>{t('incident_false_alarm')}</Txt>
        </Pressable> : null}
        <Txt variant="caption" className="text-center" style={{ color: foreground }}>
          {t('handling_note')}
        </Txt>
      </ScrollView>
    </View>
  );
}

function SosActions({ room, deviceId, name, phone, lat, lon, urgent }: { room: boolean; deviceId?: string; name: string; phone: string | null; lat: number | null; lon: number | null; urgent: boolean }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const foreground = urgent ? WHITE : c.text;
  return (
    <View className="gap-3">
      {room ? null : <Button variant={urgent ? 'white' : 'primary'} label={t('call_name', { name })} disabled={!deviceId} icon={<Icon name="phone" color={urgent ? c.sosFill : WHITE} />} onPress={() => { if (phone) dial(phone); else if (deviceId) askPhoneAndCall(deviceId, name); }} />}
      <View className="flex-row gap-3">
        <Button className="flex-1" variant={urgent ? 'outlineLight' : 'secondary'} label={t('call_115')} icon={<Icon name="phone-alert" color={foreground} size={20} />} onPress={() => openUrl('tel:115')} />
        {room ? null : <Button className="flex-1" variant={urgent ? 'outlineLight' : 'secondary'} label={t('directions')} disabled={lat === null || lon === null} icon={<Icon name="navigation-variant" color={foreground} size={20} />} onPress={() => { if (lat !== null && lon !== null) openUrl(directionsUrl(lat, lon)); }} />}
      </View>
    </View>
  );
}

function Fact({ icon, title, sub, first }: { icon: Parameters<typeof Icon>[0]['name']; title: string; sub?: string; first?: boolean }) {
  return (
    <View className={first ? 'flex-row items-start gap-3 px-4 py-3' : 'flex-row items-start gap-3 border-t-hairline border-line px-4 py-3'}>
      <Icon name={icon} size={22} />
      <View className="min-w-0 flex-1">
        <Txt weight="medium" selectable>{title}</Txt>
        {sub ? <Txt variant="caption" muted>{sub}</Txt> : null}
      </View>
    </View>
  );
}

const styles = { numerals: { fontVariant: ['tabular-nums'] } } as const;
