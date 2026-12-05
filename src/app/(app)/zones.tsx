// Safe / Work Zones list: grouped cards in Navi Safety, warm residential icons in NaviCare.
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Zone } from '@/api/schemas';
import { loadPrefs } from '@/alerts/prefs';
import { QueryRecovery } from '@/components/QueryRecovery';
import { toast } from '@/components/Toast';
import { Empty, Icon, IconBubble, Screen, TopBar } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { StateView } from '@/components/safety/StateView';
import { Banner, Button, Card, Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { qk, useDevices, usePlaceName, useZones } from '@/hooks/queries';
import { errorMessage, radiusText, watchName } from '@/lib/format';
import { useAccount, useApi } from '@/session/session';
import { prefsStore } from '@/storage/kv';
import { radius, TOUCH, useTheme } from '@/theme';

const ZONE_ICONS = ['home', 'home-heart', 'church', 'hospital-building', 'tree', 'store'] as const;

export default function Zones() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const api = useApi();
  // Zones decide who gets alerted, so changing them follows the same rule as device settings.
  const { canConfigure } = useAccount();
  const qc = useQueryClient();
  const zones = useZones();
  const devices = useDevices();
  const list = (zones.data ?? []).filter(z => z.lat !== null && z.lon !== null && z.radius !== null);
  const [zoneAlertsOff, setZoneAlertsOff] = useState(() => !loadPrefs(prefsStore()).zone);
  useFocusEffect(useCallback(() => { setZoneAlertsOff(!loadPrefs(prefsStore()).zone); }, []));

  const scope = (device: string) => {
    if (!device) return t('zone_all');
    const d = devices.data?.find(x => x.id === device);
    return t('zone_this', { name: d ? watchName(t, d) : device.slice(-4) });
  };

  // A zone is only a name, a centre, a radius and a device, so deleting it can be undone by saving it again (it gets a new id).
  // No confirm dialog: the toast offers "Hoàn tác" for a few seconds instead.
  const restore = async (z: Zone) => {
    if (z.lat === null || z.lon === null || z.radius === null) return;
    try {
      await api.saveZone({ name: z.name, lat: z.lat, lon: z.lon, radius: z.radius, device: z.device });
      toast(t('zone_restored'));
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      void qc.invalidateQueries({ queryKey: qk.zones });
    }
  };

  const remove = async (z: Zone) => {
    try {
      await api.deleteZone(z.id);
      toast(t('zone_deleted'), false, { action: { label: t('undo'), onPress: () => void restore(z) } });
    } catch (e) {
      toast(errorMessage(t, e), true);
    } finally {
      void qc.invalidateQueries({ queryKey: qk.zones });
    }
  };

  if (isSafetyVariant()) {
    return (
      <SafetyScreen
        refreshing={zones.isRefetching}
        onRefresh={() => void zones.refetch()}
        header={<SafetyStackHeader title={t('tab_zones')} />}
        footer={canConfigure ? <SafetyActionBtn variant="primary" icon="plus" label={t('zone_add_long')} onPress={() => router.push('/zone-new')} /> : undefined}
      >
        <Txt variant="caption" muted>{t('zones_scope_note')}</Txt>
        <QueryRecovery error={zones.error} retry={() => void zones.refetch()} busy={zones.isFetching} />
        {zoneAlertsOff ? (
          <Banner tone="info" text={t('zone_alert_hint')} action={<Button small variant="ghost" label={t('notif_settings')} onPress={() => router.push('/alert-settings')} />} />
        ) : null}
        {list.length ? (
          <SafetyCard>
            {list.map((z, i) => (
              <SafetyZoneRow
                key={z.id}
                zone={z}
                first={i === 0}
                scope={scope(z.device)}
                onEdit={canConfigure ? () => router.push({ pathname: '/zone-new', params: { editId: z.id } }) : undefined}
                onDelete={canConfigure ? () => remove(z) : undefined}
              />
            ))}
          </SafetyCard>
        ) : zones.isLoading ? (
          <Txt muted style={{ textAlign: 'center', padding: 16 }}>{t('loading')}</Txt>
        ) : (
          <StateView icon="geofence" title={t('zones_empty')} />
        )}
        <Txt variant="caption" muted style={styles.note}>{t('zones_note')}</Txt>
      </SafetyScreen>
    );
  }

  return (
    <Screen refreshing={zones.isRefetching} onRefresh={() => void zones.refetch()} header={<TopBar title={t('tab_zones')} />}>
      <Txt variant="caption" muted>{t('zones_scope_note')}</Txt>
      <QueryRecovery error={zones.error} retry={() => void zones.refetch()} busy={zones.isFetching} />
      {zoneAlertsOff ? <Banner tone="info" text={t('zone_alert_hint')} action={<Button small variant="ghost" label={t('notif_settings')} onPress={() => router.push('/alert-settings')} />} /> : null}
      {list.length ? (
        list.map((z, i) => <ZoneCard key={z.id} zone={z} icon={ZONE_ICONS[i % ZONE_ICONS.length]!} scope={scope(z.device)} onDelete={canConfigure ? () => remove(z) : undefined} />)
      ) : (
        <Card>
          <Empty text={zones.isLoading ? t('loading') : t('zones_empty')} />
        </Card>
      )}
      {canConfigure ? (
        <Pressable onPress={() => router.push('/zone-new')} accessibilityRole="button" accessibilityLabel={t('zone_add_long')} style={[styles.add, { backgroundColor: c.accentWeak }]}>
          <View style={[styles.plus, { backgroundColor: c.surface }]}>
            <Icon name="plus" color={c.link} />
          </View>
          <Txt weight="semibold" style={{ color: c.title }}>
            {t('zone_add_long')}
          </Txt>
        </Pressable>
      ) : null}
      <Txt variant="caption" muted style={{ marginHorizontal: 4 }}>
        {t('zones_note')}
      </Txt>
    </Screen>
  );
}

function SafetyZoneRow({
  zone,
  first,
  scope,
  onEdit,
  onDelete,
}: {
  zone: Zone;
  first: boolean;
  scope: string;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const place = usePlaceName({ lat: zone.lat, lon: zone.lon, address: null });
  const details = (
    <>
      <SafetySymbolBox icon="geofence" tone="navy" size={36} />
      <View style={styles.flex}>
        <View style={styles.safetyTitleRow}>
          <Txt weight="bold" numberOfLines={1} style={[styles.flex, { color: c.title, fontSize: 15.5 }]}>
            {zone.name}
          </Txt>
          <View style={[styles.radiusPill, { backgroundColor: c.surface2 }]}>
            <Txt variant="caption" weight="semibold" style={[styles.numerals, { color: c.title, fontSize: 11.5 }]}>
              {radiusText(t, zone.radius!)}
            </Txt>
          </View>
        </View>
        {place ? (
          <Txt variant="caption" muted numberOfLines={1} style={{ fontSize: 12.5 }}>
            {place}
          </Txt>
        ) : null}
        <Txt variant="caption" muted style={{ fontSize: 12 }}>
          {scope}
        </Txt>
      </View>
    </>
  );
  return (
    <View style={[styles.safetyRow]}>
      {onEdit ? (
        <Pressable
          onPress={onEdit}
          accessibilityRole="button"
          accessibilityLabel={`${t('zone_edit_title')}: ${zone.name}`}
          className="active:opacity-75"
          style={styles.safetyRowMain}
        >
          {details}
        </Pressable>
      ) : (
        <View style={styles.safetyRowMain}>{details}</View>
      )}
      {onDelete ? (
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel={`${t('del')} ${zone.name}`} style={styles.delChip} className="active:opacity-70" hitSlop={6}>
          <PhIcon name="close" size={16} color={c.text2} />
        </Pressable>
      ) : null}
    </View>
  );
}

function ZoneCard({ zone, icon, scope, onDelete }: { zone: Zone; icon: (typeof ZONE_ICONS)[number]; scope: string; onDelete?: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const place = usePlaceName({ lat: zone.lat, lon: zone.lon, address: null });
  return (
    <Card style={styles.zone}>
      <IconBubble name={icon} tone="warn" size={52} />
      <View style={{ flex: 1 }}>
        <Txt variant="h3" style={{ fontSize: 20 }}>
          {zone.name}
        </Txt>
        {place ? (
          <Txt variant="caption" muted numberOfLines={1}>
            {place}
          </Txt>
        ) : null}
        <Txt variant="caption" muted>
          {t('radius_n', { r: radiusText(t, zone.radius!) })}, {scope}
        </Txt>
      </View>
      {onDelete ? (
        <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel={`${t('del')} ${zone.name}`} style={styles.del} hitSlop={6}>
          <Icon name="trash-can-outline" color={c.text2} />
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  note: { paddingHorizontal: 2 },
  safetyRow: { paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  safetyRowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  safetyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  radiusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7, borderCurve: 'continuous' },
  delChip: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  zone: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  del: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: radius.card, minHeight: 64 },
  plus: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
