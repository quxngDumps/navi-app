import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import { useTranslation } from 'react-i18next';

import { appleRegion, clusterWearers, DEFAULT_MAP_PADDING, fromAppleCoordinate, toAppleCoordinate, type AppleRegion } from '@/lib/appleMap';
import { coLocatedIds, everyoneFrame, workerInitials, type MapFrame } from '@/lib/locationMap';
import { isPhoneFixStale } from '@/lib/phoneLocation';
import { avatarForeground } from '@/lib/wearerIdentity';
import { isSafetyVariant } from '@/config/variant';
import { useTheme } from '@/theme';
import { useAppActive, useReducedMotion } from '@/theme/motion';

import { Icon, IdentityDot } from '../parts';
import { PhIcon } from '../safety/PhIcon';
import { Txt } from '../ui';
import type { WatchMapProps } from './contract';
import { PhotoPin, PulseDot } from './MapPin';

/** Keep the map instance through panel, selection, polling and window changes. Only Retry remounts it. */
export const WatchMap = memo(function WatchMap(props: WatchMapProps) {
  return <AppleMapScene key={props.retryToken ?? 0} {...props} />;
});

function AppleMapScene({ style, className, accessibilityLabel, camera, cameraIntent, devices, selectedId, dot, accuracy, photo, name, pinColor, identityColor, stale,
  trail, points, circles, onLongPress, interactive = true, active = true, pulsing, mapPadding, mapOrnaments, phone,
  onSelectDevice, onChooseDevices, onSelectZone, onPressMap, onCameraInteraction, onMapFailure, mapTheme, calloutAddress, calloutUpdated }: WatchMapProps) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const isSafety = isSafetyVariant();
  const zoneColor = isSafety ? c.accent : c.ok;
  const zoneLabelColor = isSafety ? c.text2 : c.ok;
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [region, setRegion] = useState<AppleRegion>({ latitude: 0, longitude: 0, latitudeDelta: 160, longitudeDelta: 359 });
  const regionRef = useRef(region);
  const applied = useRef<string | null>(null);
  const expandedCluster = useRef<{ key: string; span: number } | null>(null);
  const scenePadding = mapPadding ?? DEFAULT_MAP_PADDING;
  const frameKey = cameraIntent ? `intent:${cameraIntent.revision}` : JSON.stringify(camera);
  const frame = cameraIntent?.frame ?? camera;
  const frameRef = useRef(frame);
  const paddingRef = useRef(scenePadding);
  // Refs carry current geometry without turning a panel resize/poll into a fresh framing intent.
  useEffect(() => { frameRef.current = frame; paddingRef.current = scenePadding; }, [frame, scenePadding]);
  useEffect(() => { regionRef.current = region; }, [region]);
  const move = useCallback((next: MapFrame) => {
    const raw = appleRegion(next, size, paddingRef.current);
    let target = raw;
    if ('center' in next && next.preserveCloserZoom && regionRef.current.longitudeDelta > 0 && regionRef.current.longitudeDelta < raw.longitudeDelta) {
      const closerZoom = Math.log2(360 / (256 * (regionRef.current.longitudeDelta / Math.max(1, size.width))));
      target = appleRegion({ center: next.center, zoom: closerZoom }, size, paddingRef.current);
    }
    try { map.current?.animateToRegion(target, reduced ? 0 : 350); }
    catch { onMapFailure?.(); }
  }, [size, reduced, onMapFailure]);
  useEffect(() => {
    if (!ready || !active || !size.width || !size.height || !frameKey || applied.current === frameKey || !frameRef.current) return;
    applied.current = frameKey;
    expandedCluster.current = null;
    move(frameRef.current);
  }, [ready, active, frameKey, size.width, size.height, move]);
  useEffect(() => {
    if (ready || !active) return;
    const timeout = setTimeout(() => onMapFailure?.(), 20_000);
    return () => clearTimeout(timeout);
  }, [ready, active, onMapFailure]);
  const urgentPoints = useMemo(() => (devices ?? []).filter(d => d.status === 'incident'), [devices]);
  const groups = useMemo(() => clusterWearers((devices ?? []).filter(d => d.status !== 'incident'), region, size.width), [devices, region, size.width]);
  // MapKit's layout margins keep its own legal labels outside the persistent overlay.
  const legalPadding = mapOrnaments ? { top: 0, left: mapOrnaments.left, right: 8, bottom: mapOrnaments.bottom } : mapPadding;
  const phoneTitle = phone ? `${t('phone_location_marker')}${phone.approximate ? `, ${t('phone_location_approximate')}` : ''}${isPhoneFixStale(phone) ? `, ${t('phone_location_previous')}` : ''}${phone.simulated ? `, ${t('phone_location_simulated')}` : ''}` : '';
  return <View testID="apple-map-scene" className={className} style={style} accessible={!interactive} accessibilityLabel={accessibilityLabel}
    onLayout={e => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
    <MapView ref={map} testID="apple-map" accessibilityElementsHidden={!interactive} pointerEvents={interactive ? 'auto' : 'none'} style={StyleSheet.absoluteFill} userInterfaceStyle={mapTheme ?? (isDark ? 'dark' : 'light')}
      mapType="standard" mapPadding={mapPadding} legalLabelInsets={legalPadding ? { ...legalPadding, left: 0 } : undefined} appleLogoInsets={legalPadding ? { ...legalPadding, right: 0 } : undefined} scrollEnabled={interactive} zoomEnabled={interactive} rotateEnabled={false} pitchEnabled={false}
      showsCompass={false} showsScale={false} showsUserLocation={false} showsMyLocationButton={false}
      onMapReady={() => setReady(true)} onRegionChangeComplete={setRegion} onPanDrag={onCameraInteraction} onTouchStart={onCameraInteraction}
      onPress={onPressMap ? e => { if ((e.nativeEvent as { action?: string })?.action !== 'marker-press') onPressMap(); } : undefined}
      onLongPress={onLongPress ? e => onLongPress(fromAppleCoordinate(e.nativeEvent.coordinate)) : undefined}>
      {groups.map(group => {
        const selected = group.points.find(point => point.id === selectedId);
        const chosen = !!selected;
        const one = group.points.length === 1 ? group.points[0]! : null;
        const title = one ? `${one.name}${one.detail ? `, ${one.detail}` : ''}${one.stale ? `, ${t('map_last_position')}` : ''}` : `${selected ? `${selected.name}, ` : ''}${t('map_cluster_people', { n: group.points.length })}`;
        const pick = () => {
          onCameraInteraction?.();
          if (one) { onSelectDevice?.(one.id); return; }
          const ids = group.points.map(point => point.id);
          const previous = expandedCluster.current;
          const didNotExpand = previous?.key === group.key && Math.abs(previous.span - region.longitudeDelta) < previous.span * 0.05;
          if (coLocatedIds(group.points, group.coordinate).length === ids.length || region.longitudeDelta < 0.0001 || didNotExpand) onChooseDevices?.(ids);
          else { expandedCluster.current = { key: group.key, span: region.longitudeDelta }; const next = everyoneFrame(group.points); if (next) move(next); }
        };
        const safetyPin = one?.status ? (() => {
          const fill = one.stale ? c.surface : one.status === 'problem' ? c.warm : one.status === 'offline' ? c.text2 : c.accent;
          const ringColor = one.status === 'problem' ? c.warm : c.accent;
          const fg = one.stale ? c.text2 : avatarForeground(fill);
          const initials = one.initials ?? workerInitials(one.name);
          const showLabel = one.status !== 'ok' || one.stale || chosen;
          return (
            <View style={{ minWidth: 48, alignItems: 'center', gap: 3 }}>
              <View style={[styles.safetyRing, { borderColor: chosen ? ringColor : 'transparent' }]}>
                <View style={[styles.safetyPin, { width: chosen ? 34 : 30, height: chosen ? 34 : 30, borderRadius: chosen ? 17 : 15, backgroundColor: fill, borderColor: one.stale ? c.text2 : c.surface }]}>
                  <Txt weight="bold" style={{ color: fg, fontSize: 11, lineHeight: 13 }}>{initials}</Txt>
                </View>
              </View>
              {showLabel ? (
                <View style={[styles.safetyLabel, { backgroundColor: c.surface, borderColor: c.border }]}>
                  <Txt variant="caption" weight="semibold" numberOfLines={1} style={{ color: one.stale ? c.text2 : c.title, fontSize: 11 }}>{one.name}</Txt>
                </View>
              ) : null}
            </View>
          );
        })() : null;
        return <AnchoredWearerMarker key={`wearer:${group.key}`} circleOffset={one && !selected && !one.status ? 20 : undefined} identifier={`wearer:${group.key}`} coordinate={toAppleCoordinate(group.coordinate)}
          title={title} titleVisibility="visible" description={one?.stale ? t('map_old_report') : undefined}
          pinColor={one?.stale ? c.text2 : c[one?.ring ?? 'text2']} stopPropagation onPress={pick} accessibilityRole="button" accessibilityLabel={title}
          accessibilityState={{ selected: chosen }}>
          {safetyPin ? safetyPin : selected ? <View style={[styles.selected, { backgroundColor: one?.stale ? c.surface2 : c.surface, borderColor: c[selected.ring ?? 'text2'] }]}>
            {!one ? <Txt weight="semibold" style={{ color: c.title }}>{group.points.length}</Txt> : null}
            <IdentityDot color={selected.color ?? 'accent'} />
            <View style={{ flexShrink: 1 }}><Txt weight="semibold" numberOfLines={2} style={{ color: one?.stale ? c.text2 : c.title }}>{selected.name}</Txt>{selected.detail ? <Txt variant="caption" muted>{selected.detail}</Txt> : null}{selected.stale ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Icon name="clock-outline" size={16} color={c.text2} /><Txt variant="caption" muted>{t('map_last_position')}</Txt></View> : null}</View>
          </View> : !one ? <View style={[styles.cluster, { backgroundColor: c.accent, borderColor: c.surface }]}>
            <Txt weight="semibold" style={{ color: c.onAccent }}>{group.points.length}</Txt>
          </View> : one ? <View style={{ minWidth: 48, alignItems: 'center', gap: 4 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: c[one.ring ?? 'text2'], padding: 4, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: one.stale ? c.text2 : c[one.color ?? 'accent'], backgroundColor: one.stale ? c.surface : c[one.color ?? 'accent'], alignItems: 'center', justifyContent: 'center' }}>{one.stale ? <Icon name="clock-outline" size={18} color={c.text2} /> : null}</View>
            </View>
            <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', maxWidth: 180 }}><IdentityDot color={one.color ?? 'accent'} /><Txt variant="caption" style={{ color: one.stale ? c.text2 : c.title, flexShrink: 1 }}>{one.name}</Txt></View>
            {one.detail ? <Txt variant="caption" muted>{one.detail}</Txt> : null}
            {one.stale ? <Txt variant="caption" muted>{t('map_last_position')}</Txt> : null}
          </View> : undefined}
        </AnchoredWearerMarker>;
      })}
      {circles?.map(circle => <Circle key={`zone:${circle.id}`} center={toAppleCoordinate(circle.center)} radius={circle.radius}
        strokeColor={zoneColor} strokeWidth={circle.strong ? 2 : 1.5} fillColor={circle.strong ? `${zoneColor}26` : `${zoneColor}14`} />)}
      {circles?.filter(circle => circle.name).map(circle => (
        <Marker
          key={`zone-label:${circle.id}`}
          coordinate={{ latitude: Math.min(89.9, circle.center[1] + (circle.radius / 111_320) * 0.55), longitude: circle.center[0] }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          pointerEvents={onSelectZone ? 'auto' : 'none'}
          stopPropagation={Boolean(onSelectZone)}
          onPress={onSelectZone ? () => { onCameraInteraction?.(); onSelectZone(circle.id); } : undefined}
        >
          <View style={[styles.zonePill, { backgroundColor: c.surface, borderColor: isSafety ? c.border : zoneColor }]}>
            <PhIcon name="building" size={13} color={zoneLabelColor} />
            <Txt variant="caption" weight="semibold" style={{ color: zoneLabelColor }}>{circle.name}</Txt>
          </View>
        </Marker>
      ))}
      {urgentPoints.map(point => (
        <Marker
          key={`urgent:${point.id}`}
          identifier={`wearer:${point.id}`}
          coordinate={toAppleCoordinate(point.coordinate)}
          anchor={{ x: 0.5, y: 0.5 }}
          zIndex={20}
          stopPropagation
          onPress={() => { onCameraInteraction?.(); onSelectDevice?.(point.id); }}
          accessibilityRole="button"
          accessibilityLabel={`${point.name}${point.statusText ? `, ${point.statusText}` : ''}`}
        >
          <View style={styles.urgentWrap}>
            <View style={[styles.urgentHalo, { backgroundColor: `${c.sosFill}38`, borderWidth: point.id === selectedId ? 2 : 0, borderColor: c.sosFill }]}>
              <View style={[styles.urgentPin, { backgroundColor: c.sosFill, borderColor: c.surface }]}>
                <Txt weight="bold" style={{ color: '#FFFFFF', fontSize: 12, lineHeight: 14 }}>{point.initials ?? workerInitials(point.name)}</Txt>
              </View>
            </View>
            <View style={[styles.urgentLabel, { backgroundColor: c.surface, borderColor: c.sosFill }]}>
              <Txt variant="caption" weight="bold" numberOfLines={1} style={{ color: c.sosText }}>{point.name}</Txt>
            </View>
          </View>
        </Marker>
      ))}
      {trail && trail.length > 1 ? <Polyline key="trail" coordinates={trail.map(toAppleCoordinate)} strokeColor={c.accent} strokeWidth={3} /> : null}
      {points?.map((point, i) => <Marker key={`history:${i}`} coordinate={toAppleCoordinate(point.lonlat)} anchor={{ x: 0.5, y: 0.5 }}>
        <View style={[styles.history, { backgroundColor: point.gps ? c.ok : c.warn, borderColor: c.surface }]} />
      </Marker>)}
      {dot && accuracy && accuracy > 0 ? <Circle key="watch-accuracy" center={toAppleCoordinate(dot)} radius={accuracy} strokeColor={c.accent} strokeWidth={1} fillColor={`${c.accent}1A`} /> : null}
      {!devices && dot ? <Marker key="watch" coordinate={toAppleCoordinate(dot)} anchor={{ x: 0.5, y: name ? 1 : 0.5 }} title={name} accessibilityLabel={name}>
        {name ? <PhotoPin photo={photo} name={name} color={pinColor ?? c.text2} identityColor={identityColor} stale={stale} pulsing={!!pulsing && active && appActive && !reduced} calloutText={calloutAddress} calloutSubtext={calloutUpdated} /> : <PulseDot animate={active && appActive && !reduced} />}
      </Marker> : null}
      {phone ? <Marker key="phone" coordinate={toAppleCoordinate(phone.coordinate)} anchor={{ x: 0.5, y: 0.5 }} title={t('phone_you')} titleVisibility="visible" description={phoneTitle} accessibilityLabel={phoneTitle} zIndex={10}>
        <View style={[styles.phone, { backgroundColor: c.link, borderColor: c.surface }]} />
      </Marker> : null}
      {phone?.accuracy && phone.accuracy > 0 ? <Circle key="phone-accuracy" center={toAppleCoordinate(phone.coordinate)} radius={phone.accuracy} strokeColor={c.link} strokeWidth={1} fillColor={`${c.link}1A`} /> : null}
    </MapView>
  </View>;
}

/** Labels can grow at larger text sizes without moving the circle away from its geographic coordinate. */
function AnchoredWearerMarker({ circleOffset, children, ...props }: ComponentProps<typeof Marker> & { circleOffset?: number }) {
  const [height, setHeight] = useState(80);
  return <Marker {...props} anchor={{ x: 0.5, y: circleOffset === undefined ? 0.5 : Math.min(1, circleOffset / Math.max(1, height)) }}>
    <View style={{ alignItems: 'center' }} onLayout={e => setHeight(e.nativeEvent.layout.height)}>{children}</View>
  </Marker>;
}

const styles = StyleSheet.create({
  cluster: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  selected: { minWidth: 48, minHeight: 48, maxWidth: 220, paddingHorizontal: 12, paddingVertical: 8, gap: 8, borderRadius: 24, borderWidth: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  history: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  phone: { width: 20, height: 20, borderRadius: 10, borderWidth: 3 },
  zonePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, borderWidth: 1 },
  urgentWrap: { alignItems: 'center', gap: 3 },
  urgentHalo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  urgentPin: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  urgentLabel: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, borderWidth: 1, maxWidth: 180 },
  safetyRing: { padding: 3, borderRadius: 22, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  safetyPin: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  safetyLabel: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, maxWidth: 140 },
});
