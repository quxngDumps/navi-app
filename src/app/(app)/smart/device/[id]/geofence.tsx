// Per-device Geofences: clean list (OEM 506) + full-bleed map editor with circle overlay, radius slider,
// alarm condition (in/out) and state toggle (OEM 507).
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Zone } from '@/api/schemas';
import { Icon } from '@/components/parts';
import { toast } from '@/components/Toast';
import { Txt } from '@/components/ui';
import { WatchMap } from '@/components/WatchMap';
import { qk, useZones } from '@/hooks/queries';
import { fetchPhoneCoords } from '@/lib/anchorUtils';
import { errorMessage, radiusText } from '@/lib/format';
import type { MapIntent } from '@/lib/locationMap';
import type { PhoneFix } from '@/lib/phoneLocation';
import { useApi } from '@/session/session';
import { useSmartDevice } from '@/smart/hooks';
import { SliderRow } from '@/smart/kit';
import { radius as radii, useTheme } from '@/theme';

const DEFAULT_CENTER: [number, number] = [105.8542, 21.0285];

type DraftZone = {
  existingId: string | null;
  name: string;
  center: [number, number];
  radius: number;
  direction: 'in' | 'out' | null;
  enabled: boolean;
};

export default function SmartGeofence() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const qc = useQueryClient();

  const { device } = useSmartDevice(id);
  const zones = useZones();
  const mine = useMemo(
    () =>
      (zones.data ?? []).filter(
        z => z.lat !== null && z.lon !== null && z.radius !== null && (z.device === id || z.device === ''),
      ),
    [zones.data, id],
  );

  const deviceCenter = useMemo<[number, number] | null>(() => {
    const p = device?.position;
    return p?.lon != null && p?.lat != null ? [p.lon, p.lat] : null;
  }, [device?.position]);

  const [draft, setDraft] = useState<DraftZone | null>(null);
  // The name being typed. Kept out of `draft` so a keystroke never re-renders the map; copied in when typing ends.
  const nameRef = useRef('');
  const navigation = useNavigation();
  const isEditing = draft !== null;

  // Disable iOS swipe-back on BOTH the inner `smart` stack and the outer `(app)` stack while editing,
  // so dragging the Bán kính slider right never pops back to the previous screen.
  useEffect(() => {
    const enabled = !isEditing;
    navigation.setOptions({ gestureEnabled: enabled });
    const parent = navigation.getParent();
    parent?.setOptions({ gestureEnabled: enabled });
    return () => {
      navigation.setOptions({ gestureEnabled: true });
      parent?.setOptions({ gestureEnabled: true });
    };
  }, [isEditing, navigation]);
  // Ids for zones shown before the server has given them one.
  const pendingSeq = useRef(0);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneFix, setPhoneFix] = useState<PhoneFix | undefined>(undefined);
  const [intent, setIntent] = useState<MapIntent | undefined>(undefined);
  const intentSeqRef = useRef(0);

  const flyTo = useCallback((center: [number, number], zoom = 15) => {
    intentSeqRef.current += 1;
    setIntent({ revision: intentSeqRef.current, frame: { center, zoom } });
  }, []);

  const openNew = () => {
    const startCenter = deviceCenter ?? DEFAULT_CENTER;
    nameRef.current = `${isVi ? 'Vùng' : 'Zone'} ${mine.length + 1}`;
    setDraft({
      existingId: null,
      name: nameRef.current,
      center: startCenter,
      radius: 300,
      direction: 'out',
      enabled: true,
    });
    setIntent(undefined);
  };

  const openEdit = (z: Zone) => {
    nameRef.current = z.name;
    setDraft({
      existingId: z.id,
      name: z.name,
      center: [z.lon!, z.lat!],
      radius: Math.max(50, Math.min(2000, z.radius ?? 300)),
      direction: z.direction ?? null,
      enabled: z.enabled ?? true,
    });
    setIntent(undefined);
  };

  const refresh = () => qc.invalidateQueries({ queryKey: qk.zones });

  // The zone shows on the map and the editor closes at once; the server save follows and is undone if it fails.
  const handleSave = () => {
    if (!draft) return;
    const cleanName = nameRef.current.trim() || `${isVi ? 'Vùng' : 'Zone'} ${mine.length + 1}`;
    const prev = qc.getQueryData<Zone[]>(qk.zones);
    const tempId = draft.existingId ?? `pending-${++pendingSeq.current}`;
    const shown: Zone = {
      id: tempId, name: cleanName, lat: draft.center[1], lon: draft.center[0], radius: draft.radius, device: id,
      active: true, direction: draft.direction, enabled: draft.enabled,
    };
    qc.setQueryData<Zone[]>(qk.zones, list => [...(list ?? []).filter(z => z.id !== tempId), shown]);
    setDraft(null);
    toast(t('sm_zone_saved'));
    void (async () => {
      try {
        await api.saveZone({
          ...(draft.existingId ? { id: Number(draft.existingId) } : {}),
          name: cleanName,
          lat: draft.center[1],
          lon: draft.center[0],
          radius: draft.radius,
          device: id,
          direction: draft.direction,
          enabled: draft.enabled,
        });
        void refresh();
      } catch (e) {
        qc.setQueryData(qk.zones, prev);
        toast(errorMessage(t, e), true);
      }
    })();
  };

  const handleDelete = (zoneId: string, zoneName: string) => {
    Alert.alert(t('sm_zone_delete'), t('sm_zone_delete_q', { name: zoneName }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('sm_zone_delete'),
        style: 'destructive',
        onPress: () => {
          const prev = qc.getQueryData<Zone[]>(qk.zones);
          qc.setQueryData<Zone[]>(qk.zones, list => (list ?? []).filter(z => z.id !== zoneId));
          setDraft(null);
          toast(t('sm_zone_deleted'));
          void api.deleteZone(zoneId).then(
            () => void refresh(),
            e => {
              qc.setQueryData(qk.zones, prev);
              toast(errorMessage(t, e), true);
            },
          );
        },
      },
    ]);
  };

  const centerOnPhone = async () => {
    setPhoneBusy(true);
    const res = await fetchPhoneCoords();
    setPhoneBusy(false);
    if (!res.ok) {
      toast(res.reason === 'denied' ? t('anchor_gps_denied') : t('anchor_gps_failed'), true);
      return;
    }
    const next: [number, number] = [res.coords.lon, res.coords.lat];
    setPhoneFix({
      coordinate: next,
      accuracy: res.coords.accuracy ?? 20,
      timestamp: Date.now(),
      approximate: false,
      simulated: false,
    });
    setDraft(d => (d ? { ...d, center: next } : d));
    flyTo(next, 16);
  };

  const mapPadding = useMemo(() => ({ top: 20, right: 20, bottom: 20, left: 20 }), []);
  const mapOrnaments = useMemo(() => ({ bottom: 10, left: 10 }), []);

  // ---------- Full-bleed Map Editor (OEM 507) ----------
  if (draft) {
    const circleList = [
      {
        id: draft.existingId ?? 'draft',
        name: draft.name.trim() || (isVi ? 'Vùng an toàn' : 'Safe zone'),
        center: draft.center,
        radius: draft.radius,
        strong: true,
      },
    ];

    return (
      <KeyboardAvoidingView style={[styles.root, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          style={[
            styles.editorHeader,
            { backgroundColor: c.surface, borderBottomColor: c.border, paddingTop: insets.top + 6 },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            onPress={() => setDraft(null)}
            className="active:opacity-70"
            style={styles.headerAction}
          >
            <Icon name="chevron-left" size={22} color={c.title} />
            <Txt weight="semibold" style={{ color: c.title, fontSize: 15 }}>
              {t('back')}
            </Txt>
          </Pressable>

          <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 16, flex: 1, textAlign: 'center' }}>
            {isVi ? 'Chỉnh sửa vùng an toàn' : 'Edit Geofence'}
          </Txt>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('sm_save')}
            onPress={handleSave}
            className="active:opacity-70"
            style={[styles.headerAction, { justifyContent: 'flex-end' }]}
          >
            <Txt weight="bold" style={{ color: c.accent, fontSize: 15 }}>
              {t('sm_save')}
            </Txt>
          </Pressable>
        </View>

        <View style={styles.mapWrap}>
          <WatchMap
            style={StyleSheet.absoluteFill}
            accessibilityLabel={t('sm_geofence')}
            camera={{ center: draft.center, zoom: 15 }}
            dot={draft.center}
            phone={phoneFix}
            circles={circleList}
            cameraIntent={intent}
            mapPadding={mapPadding}
            mapOrnaments={mapOrnaments}
            mapTheme={isDark ? 'dark' : 'light'}
            interactive
            onLongPress={lngLat => setDraft(d => (d ? { ...d, center: lngLat } : d))}
          />

          <View style={styles.hintWrap} pointerEvents="none">
            <View style={[styles.hintPill, { backgroundColor: c.surface, borderColor: c.border }]}>
              <Txt variant="caption" weight="semibold" style={{ color: c.title, fontSize: 12 }}>
                {isVi ? 'Nhấn giữ trên bản đồ để đổi vị trí tâm' : 'Long-press map to move center'}
              </Txt>
            </View>
          </View>

          <View style={styles.fabCol} pointerEvents="box-none">
            {deviceCenter ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isVi ? 'Tâm theo thiết bị' : 'Center on device'}
                onPress={() => {
                  setDraft(d => (d ? { ...d, center: deviceCenter } : d));
                  flyTo(deviceCenter, 16);
                }}
                className="active:opacity-75"
                style={[styles.fab, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Icon name="crosshairs-gps" size={20} color={c.title} />
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('phone_location_action')}
              onPress={() => void centerOnPhone()}
              className="active:opacity-75"
              style={[styles.fab, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              {phoneBusy ? (
                <ActivityIndicator size="small" color={c.accent} />
              ) : (
                <Icon name="navigation-variant-outline" size={20} color={c.accent} />
              )}
            </Pressable>

            {draft.existingId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('sm_zone_delete')}
                onPress={() => handleDelete(draft.existingId!, draft.name)}
                className="active:opacity-75"
                style={[styles.fab, { backgroundColor: c.surface, borderColor: c.border }]}
              >
                <Icon name="trash-can-outline" size={20} color={c.sosText} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <View
          style={[
            styles.panel,
            {
              backgroundColor: c.surface,
              borderTopColor: c.border,
              paddingBottom: Math.max(insets.bottom, 14) + 8,
            },
          ]}
        >
          <View style={styles.nameRow}>
            <Txt variant="caption" weight="semibold" muted style={{ width: 68 }}>
              {isVi ? 'Tên vùng' : 'Name'}
            </Txt>
            <ZoneNameField
              key={draft.existingId ?? 'new'}
              initial={draft.name}
              onChange={v => { nameRef.current = v; }}
              onDone={v => setDraft(d => (d && d.name !== v ? { ...d, name: v } : d))}
              label={isVi ? 'Tên vùng' : 'Zone name'}
              placeholder={isVi ? 'VD: Nhà, Công ty' : 'e.g. Home, Office'}
            />
          </View>

          <View style={{ marginHorizontal: -16 }}>
            <SliderRow
              label={t('sm_zone_radius')}
              value={draft.radius}
              min={50}
              max={2000}
              step={50}
              format={v => radiusText(t, v)}
              onChange={v => setDraft(d => (d ? { ...d, radius: v } : d))}
            />
          </View>

          <View style={styles.toggleBar}>
            <View style={styles.toggleGroup}>
              <Txt variant="caption" muted style={{ fontSize: 12 }}>
                {isVi ? 'Cảnh báo' : 'Alert'}
              </Txt>
              <View style={[styles.segWrap, { borderColor: c.accent }]}>
                {(['in', 'out', null] as const).map(dir => {
                  const on = draft.direction === dir;
                  const label =
                    dir === 'in'
                      ? isVi
                        ? 'Vào'
                        : 'In'
                      : dir === 'out'
                        ? isVi
                          ? 'Ra'
                          : 'Out'
                        : isVi
                          ? 'Cả hai'
                          : 'Both';
                  return (
                    <Pressable
                      key={String(dir)}
                      onPress={() => setDraft(d => (d ? { ...d, direction: dir } : d))}
                      style={[styles.segBtn, on && { backgroundColor: c.accent }]}
                    >
                      <Txt variant="caption" weight="semibold" style={{ color: on ? c.onAccent : c.accent }}>
                        {label}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.toggleGroup}>
              <Txt variant="caption" muted style={{ fontSize: 12 }}>
                {isVi ? 'Trạng thái' : 'State'}
              </Txt>
              <View style={[styles.segWrap, { borderColor: c.accent }]}>
                {([true, false] as const).map(en => {
                  const on = draft.enabled === en;
                  return (
                    <Pressable
                      key={String(en)}
                      onPress={() => setDraft(d => (d ? { ...d, enabled: en } : d))}
                      style={[styles.segBtn, on && { backgroundColor: c.accent }]}
                    >
                      <Txt variant="caption" weight="semibold" style={{ color: on ? c.onAccent : c.accent }}>
                        {en ? (isVi ? 'Bật' : 'On') : isVi ? 'Tắt' : 'Off'}
                      </Txt>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    );
  }

  // ---------- Geofence List (OEM 506) ----------
  return (
    <View style={[styles.root, { backgroundColor: c.bg, paddingTop: insets.top }]}>
      <View style={styles.listHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          onPress={() => router.back()}
          className="active:opacity-70"
          style={styles.backBtn}
        >
          <Icon name="chevron-left" size={24} color={c.title} />
        </Pressable>
        <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 18, flex: 1 }}>
          {t('sm_geofence')}
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('sm_zone_add')}
          onPress={openNew}
          className="active:opacity-80"
          style={[styles.addBtn, { backgroundColor: c.accent }]}
        >
          <Icon name="plus" size={18} color={c.onAccent} />
        </Pressable>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 24 }}
        refreshControl={
          <RefreshControl
            refreshing={zones.isRefetching}
            onRefresh={() => void zones.refetch()}
            tintColor={c.accent}
          />
        }
      >
        {mine.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: c.surface2 }]}>
              <Icon name="shield-outline" size={26} color={c.text2} />
            </View>
            <Txt weight="semibold" style={{ color: c.title, marginTop: 10 }}>
              {zones.isLoading ? t('loading') : t('sm_zone_empty')}
            </Txt>
            <Pressable
              accessibilityRole="button"
              onPress={openNew}
              className="active:opacity-80"
              style={[styles.emptyBtn, { backgroundColor: c.accent }]}
            >
              <Icon name="plus" size={16} color={c.onAccent} />
              <Txt weight="semibold" style={{ color: c.onAccent, fontSize: 14 }}>
                {t('sm_zone_add')}
              </Txt>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.listGroup, { backgroundColor: c.surface, borderColor: c.border }]}>
            {mine.map((z, idx) => (
              <Pressable
                key={z.id}
                accessibilityRole="button"
                onPress={() => openEdit(z)}
                className="active:opacity-70"
                style={styles.zoneRow}
              >
                <View style={[styles.zoneBadge, { backgroundColor: c.accentWeak }]}>
                  <Icon name="map-marker-radius-outline" size={20} color={c.accent} />
                </View>
                <View
                  style={[
                    styles.zoneBody,
                    idx < mine.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Txt weight="bold" numberOfLines={1} style={{ color: c.title, fontSize: 15.5 }}>
                      {z.name}
                    </Txt>
                    <View style={styles.zoneMeta}>
                      <Txt variant="caption" muted>
                        {isVi ? 'Bán kính' : 'Radius'}: {radiusText(t, z.radius!)}
                      </Txt>
                      <Txt variant="caption" muted>
                        {z.direction === 'in'
                          ? isVi
                            ? 'Vào'
                            : 'In'
                          : z.direction === 'out'
                            ? isVi
                              ? 'Ra'
                              : 'Out'
                            : isVi
                              ? 'Vào / Ra'
                              : 'In / Out'}
                      </Txt>
                      {z.enabled === false ? (
                        <Txt variant="caption" muted>
                          {isVi ? 'Đang tắt' : 'Off'}
                        </Txt>
                      ) : null}
                    </View>
                  </View>
                  <Icon name="chevron-right" size={18} color={c.text2} />
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * The zone name. It keeps its own text, so typing re-renders only this field: re-rendering the map on every keystroke
 * made typing lag and broke Vietnamese (Telex/VNI) composition. The parent reads the text through `onChange`.
 */
function ZoneNameField({ initial, onChange, onDone, label, placeholder }: {
  initial: string;
  onChange: (v: string) => void;
  onDone: (v: string) => void;
  label: string;
  placeholder: string;
}) {
  const { c } = useTheme();
  const [text, setText] = useState(initial);
  return (
    <TextInput
      value={text}
      onChangeText={v => { setText(v); onChange(v); }}
      onEndEditing={() => onDone(text.trim())}
      maxLength={40}
      returnKeyType="done"
      accessibilityLabel={label}
      placeholder={placeholder}
      placeholderTextColor={c.text2}
      selectionColor={c.accent}
      style={[styles.nameInput, { backgroundColor: c.surface2, color: c.title }]}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  listHeader: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listGroup: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    gap: 12,
  },
  zoneBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoneBody: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingRight: 12,
    gap: 8,
  },
  zoneMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 28,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerAction: {
    minWidth: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  mapWrap: { flex: 1, position: 'relative' },
  hintWrap: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 68,
    alignItems: 'flex-start',
  },
  hintPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  fabCol: {
    position: 'absolute',
    right: 12,
    top: 12,
    gap: 10,
  },
  fab: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  panel: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nameInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    // Android adds its own font padding and vertical inset, which clipped the text inside a fixed 38 pt box.
    paddingVertical: Platform.OS === 'android' ? 8 : 10,
    fontSize: 15,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  toggleBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  toggleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segWrap: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  segBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
