// Add a safe / work zone: long-press the map to place the centre, choose a radius (30 m - 5 km), name and scope.
import Slider from '@react-native-community/slider';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Zone } from '@/api/schemas';

import { Icon, Screen, Segmented, TopBar } from '@/components/parts';
import { SafetyCard, SafetyScreen, SafetyStackHeader, SafetySymbolBox } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { toast } from '@/components/Toast';
import { Banner, Button, Card, Field, Txt } from '@/components/ui';
import { WatchMap, type LonLat } from '@/components/WatchMap';
import { isSafetyVariant } from '@/config/variant';
import { qk, useDevices, usePlaceName, useZones } from '@/hooks/queries';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { errorMessage, radiusText, watchName } from '@/lib/format';
import { zoomForRadius } from '@/lib/geo';
import { positionCoordinate } from '@/lib/locationMap';
import { isMapAvailable } from '@/lib/mapProvider';
import { useAccount, useApi } from '@/session/session';
import { useSelectedWatch } from '@/state/selection';
import { TOUCH, useTheme } from '@/theme';

const MIN_R = 30;
const MAX_R = 5000;
const RADIUS_PRESETS = [100, 250, 500, 1000] as const;
const toRadius = (x: number) => {
  const r = MIN_R * Math.pow(MAX_R / MIN_R, x);
  const step = r < 200 ? 10 : r < 1000 ? 50 : 100;
  return Math.min(MAX_R, Math.max(MIN_R, Math.round(r / step) * step));
};
const toSlider = (r: number) => Math.log(r / MIN_R) / Math.log(MAX_R / MIN_R);

export default function ZoneNew() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const zones = useZones(!!editId);
  const existing = useMemo(() => (editId ? zones.data?.find(z => z.id === editId) : undefined), [editId, zones.data]);
  return <ZoneForm key={existing?.id ?? 'new'} editId={editId} existing={existing} />;
}

function ZoneForm({ editId, existing }: { editId?: string; existing?: Zone }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const api = useApi();
  const { canConfigure } = useAccount();
  const qc = useQueryClient();
  const devices = useDevices();
  const watch = useSelectedWatch(devices.data);
  const targetWatch = useMemo(
    () => (existing?.device ? devices.data?.find(x => x.id === existing.device) : undefined) ?? watch,
    [existing, devices.data, watch],
  );
  const wp = positionCoordinate(watch?.position);
  const [center, setCenter] = useState<LonLat | null>(() =>
    existing?.lat !== null && existing?.lat !== undefined && existing?.lon !== null && existing?.lon !== undefined
      ? [existing.lon, existing.lat]
      : null,
  );
  const [radius, setRadius] = useState(() => existing?.radius ?? 150);
  const [name, setName] = useState(() => existing?.name ?? '');
  const [scope, setScope] = useState<'all' | 'this'>(() => (existing?.device ? 'this' : 'all'));
  const [busy, setBusy] = useState(false);

  const dirty = existing
    ? center?.[0] !== existing.lon ||
      center?.[1] !== existing.lat ||
      radius !== existing.radius ||
      name.trim() !== existing.name ||
      scope !== (existing.device ? 'this' : 'all')
    : !!center || name.trim() !== '';
  const allowLeave = useDiscardGuard(dirty);
  const hasMap = isMapAvailable();
  const centerPlace = usePlaceName(center ? { lat: center[1], lon: center[0], address: null } : null);
  const titleText = t(editId ? 'zone_edit_title' : 'zone_new_title');
  const targetDevice = scope === 'this' ? existing?.device || watch?.id || '' : '';

  const save = async () => {
    if (busy || !canConfigure) return;
    // One id: a newer validation message replaces the corrected one instead of stacking under it.
    if (!center) return toast(t('zone_need_center'), true, { id: 'zone-validation' });
    if (!name.trim()) return toast(t('zone_need_name'), true, { id: 'zone-validation' });
    setBusy(true);
    try {
      await api.saveZone({ name: name.trim(), lat: center[1], lon: center[0], radius, device: targetDevice });
      let deletedOld = true;
      if (editId) {
        try {
          await api.deleteZone(editId);
        } catch {
          deletedOld = false;
        }
      }
      void qc.invalidateQueries({ queryKey: qk.zones });
      if (deletedOld) toast(t(editId ? 'zone_updated' : 'zone_saved'));
      else toast(t('zone_old_delete_err'), true);
      allowLeave();
      router.back();
    } catch (e) {
      toast(errorMessage(t, e), true);
      setBusy(false);
    }
  };

  const camera = center ?? (wp ? wp : ([105.8542, 21.0285] as LonLat));
  const circles = useMemo(
    () => (center ? [{ id: 'new', center, radius, strong: true }] : []),
    [center, radius],
  );

  // Reachable by a link or an old back stack: the form must not be usable without the right to save it.
  if (!canConfigure) {
    return isSafetyVariant() ? (
      <SafetyScreen header={<SafetyStackHeader title={titleText} />}>
        <Banner text={t('settings_not_allowed')} />
      </SafetyScreen>
    ) : (
      <Screen header={<TopBar title={titleText} />}>
        <Banner text={t('settings_not_allowed')} />
      </Screen>
    );
  }

  const singleDeviceLabel = targetWatch ? watchName(t, targetWatch) : existing?.device ? existing.device.slice(-4) : null;

  if (isSafetyVariant()) {
    return (
      <SafetyScreen
        header={<SafetyStackHeader title={titleText} />}
        footer={<SafetyActionBtn variant="primary" label={t('save')} busy={busy} onPress={() => void save()} />}
      >
        <SafetyCard>
          <WatchMap
            style={styles.map}
            accessibilityLabel={t('zone_place_hint')}
            camera={{ center: camera, zoom: zoomForRadius(radius) }}
            dot={wp ? wp : null}
            circles={circles}
            onLongPress={setCenter}
          />
          <View style={[styles.hintRow, { borderTopColor: c.surface2 }]}>
            <Txt variant="caption" muted>{hasMap ? t('zone_place_hint') : t('map_no_key')}</Txt>
          </View>
        </SafetyCard>

        {wp ? (
          <SafetyActionBtn variant="outline" icon="crosshair" label={t('zone_use_watch')} onPress={() => setCenter(wp)} />
        ) : null}

        {center ? (
          <SafetyCard padding={14} style={styles.centerCard}>
            <SafetySymbolBox icon="check" tone="ok" size={34} />
            <View style={styles.flex}>
              <Txt weight="semibold" style={{ fontSize: 14, color: c.title }}>{centerPlace ?? `${center[1].toFixed(5)}, ${center[0].toFixed(5)}`}</Txt>
              {centerPlace ? <Txt variant="caption" muted style={styles.numerals}>{center[1].toFixed(5)}, {center[0].toFixed(5)}</Txt> : null}
            </View>
          </SafetyCard>
        ) : null}

        <SafetyCard padding={16} style={styles.form}>
          <Field label={t('zone_name')} placeholder={t('zone_name_ph')} value={name} onChangeText={setName} maxLength={40} />
          <View style={styles.block}>
            <Txt weight="semibold" style={{ color: c.title }}>{t('zone_radius', { r: radiusText(t, radius) })}</Txt>
            <Segmented
              label={t('radius_n', { r: radiusText(t, radius) })}
              value={RADIUS_PRESETS.includes(radius as (typeof RADIUS_PRESETS)[number]) ? (radius as (typeof RADIUS_PRESETS)[number]) : null}
              onChange={setRadius}
              options={RADIUS_PRESETS.map(r => ({ value: r, label: radiusText(t, r) }))}
            />
            <Slider
              minimumValue={0}
              maximumValue={1}
              value={toSlider(radius)}
              onValueChange={x => setRadius(toRadius(x))}
              minimumTrackTintColor={c.accent}
              thumbTintColor={c.accent}
              accessibilityLabel={t('zone_radius', { r: radiusText(t, radius) })}
              style={{ height: TOUCH }}
            />
          </View>
          {singleDeviceLabel ? (
            <View style={styles.block}>
              <Txt weight="semibold" style={{ color: c.title }}>{t('zone_scope')}</Txt>
              <Segmented
                label={t('zone_scope')}
                value={scope}
                onChange={setScope}
                options={[
                  { value: 'all', label: t('zone_all') },
                  { value: 'this', label: t('zone_this', { name: singleDeviceLabel }) },
                ]}
              />
            </View>
          ) : null}
          <Banner tone="info" text={t('zones_note')} />
        </SafetyCard>
      </SafetyScreen>
    );
  }

  return (
    <Screen header={<TopBar title={titleText} />}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <WatchMap
          style={{ height: 320 }}
          accessibilityLabel={t('zone_place_hint')}
          camera={{ center: camera, zoom: zoomForRadius(radius) }}
          dot={wp ? wp : null}
          circles={circles}
          onLongPress={setCenter}
        />
        <Txt muted style={{ fontSize: 14, padding: 12 }}>
          {hasMap ? t('zone_place_hint') : t('map_no_key')}
        </Txt>
      </Card>
      {wp ? (
        <Button
          label={t('zone_use_watch')}
          icon={<Icon name="crosshairs-gps" color={c.accent} />}
          onPress={() => setCenter(wp)}
        />
      ) : null}
      {center ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
          <Icon name="map-marker-check-outline" color={c.ok} size={22} />
          <View style={{ flex: 1 }}>
            <Txt weight="medium" style={{ fontSize: 14 }}>{centerPlace ?? `${center[1].toFixed(5)}, ${center[0].toFixed(5)}`}</Txt>
            {centerPlace ? <Txt variant="caption" muted style={{ fontSize: 12 }}>{center[1].toFixed(5)}, {center[0].toFixed(5)}</Txt> : null}
          </View>
        </Card>
      ) : null}

      <Card style={{ gap: 16 }}>
        <Field label={t('zone_name')} placeholder={t('zone_name_ph')} value={name} onChangeText={setName} maxLength={40} />
        <View style={{ gap: 8 }}>
          <Txt weight="semibold">{t('zone_radius', { r: radiusText(t, radius) })}</Txt>
          <Segmented
            label={t('radius_n', { r: radiusText(t, radius) })}
            value={RADIUS_PRESETS.includes(radius as (typeof RADIUS_PRESETS)[number]) ? (radius as (typeof RADIUS_PRESETS)[number]) : null}
            onChange={setRadius}
            options={RADIUS_PRESETS.map(r => ({ value: r, label: radiusText(t, r) }))}
          />
          <Slider
            minimumValue={0}
            maximumValue={1}
            value={toSlider(radius)}
            onValueChange={x => setRadius(toRadius(x))}
            minimumTrackTintColor={c.accent}
            thumbTintColor={c.accent}
            accessibilityLabel={t('zone_radius', { r: radiusText(t, radius) })}
            style={{ height: TOUCH }}
          />
        </View>
        {singleDeviceLabel ? (
          <View style={{ gap: 8 }}>
            <Txt weight="semibold">{t('zone_scope')}</Txt>
            <Segmented
              label={t('zone_scope')}
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: t('zone_all') },
                { value: 'this', label: t('zone_this', { name: singleDeviceLabel }) },
              ]}
            />
          </View>
        ) : null}
        <Banner tone="info" text={t('zones_note')} />
        <Button label={t('save')} variant="primary" busy={busy} onPress={() => void save()} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  numerals: { fontVariant: ['tabular-nums'] },
  map: { height: 290 },
  hintRow: { padding: 12, },
  centerCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  form: { gap: 16 },
  block: { gap: 8 },
});
