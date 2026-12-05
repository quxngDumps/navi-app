// MapLibre map with MapTiler tiles (key from build config, never committed). Draws the watch as a pulsing dot, the
// accuracy circle for cell/WiFi estimates (in metres, as a polygon), an optional trail, history points coloured by
// source, and safe-zone circles. Without a key it shows a plain placeholder instead of a broken map.
import { Camera, GeoJSONSource, Images, Layer, Map, Marker, type CameraRef, type GeoJSONSourceRef, type PressEvent, type PressEventWithFeatures, type StyleSpecification } from '@maplibre/maplibre-react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ImageSource, type NativeSyntheticEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/cn';
import { circlePolygon } from '@/lib/geo';
import { goongMapKey, maptilerKey, vietmapTileKey } from '@/lib/geocode';
import { coLocatedIds, workerInitials, type MapIntent, type MapPadding } from '@/lib/locationMap';
import { isPhoneFixStale } from '@/lib/phoneLocation';
import { avatarForeground } from '@/lib/wearerIdentity';
import { getMapProvider, useMapProvider, type MapProvider } from '@/state/mapProvider';
import { palettes, useTheme } from '@/theme';
import { isSafetyVariant } from '@/config/variant';
import { useAppActive, useReducedMotion } from '@/theme/motion';

import { PhotoPin, PulseDot } from './MapPin';
import { Txt } from '../ui';

import type { LonLat, WatchMapProps as Props } from './contract';

const STATUS_COLOR = { incident: 'sosFill', handled: 'accent', problem: 'warm', offline: 'text2', ok: 'accent' } as const;
const iconSourceCache: Record<string, ImageSource> = {};

function loadGlyphImage(name: 'clock-outline' | 'office-building-outline', size: number, color: string): Promise<ImageSource | null> {
  const key = `${name}:${size}:${color}`;
  const hit = iconSourceCache[key];
  if (hit) return Promise.resolve(hit);
  return Promise.resolve(MaterialCommunityIcons.getImageSource?.(name, size, color))
    .then(source => {
      if (source) iconSourceCache[key] = source;
      return source ?? null;
    })
    .catch(() => null);
}

function vietmapCode(dark: boolean): 'dm' | 'lm' | 'tm' {
  // Navi Safety uses Light (lm) so urgent red and navy worker pins stay loudest; NaviCare uses standard street (tm).
  return dark ? 'dm' : isSafetyVariant() ? 'lm' : 'tm';
}

function vietmapStyleUrl(dark: boolean, key: string): string {
  // VietMap's vector style.json serves proprietary encrypted tiles that standard MapLibre Native cannot decode;
  // tiles.json / @2x.png raster tiles work natively across Android and iOS.
  return `https://maps.vietmap.vn/maps/styles/${vietmapCode(dark)}/tiles.json?apikey=${encodeURIComponent(key)}`;
}

function vietmapRasterStyle(dark: boolean, key: string): StyleSpecification {
  const code = vietmapCode(dark);
  return {
    version: 8,
    glyphs: 'https://maps.vietmap.vn/maps/fonts/{fontstack}/{range}.pbf',
    sources: {
      raster_vm: {
        type: 'raster',
        tiles: [`https://maps.vietmap.vn/maps/tiles/${code}/{z}/{x}/{y}@2x.png?apikey=${encodeURIComponent(key)}`],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 20,
        attribution: '© Vietmap',
      },
    },
    layers: [
      { id: 'bg_vm', type: 'background', paint: { 'background-color': dark ? '#111827' : '#F4F5F7' } },
      { id: 'layer_raster_vm', type: 'raster', source: 'raster_vm', minzoom: 0 },
    ],
  };
}

function goongStyleUrl(dark: boolean, key: string): string {
  const style = dark ? 'goong_map_dark' : isSafetyVariant() ? 'goong_map_highlight' : 'goong_map_web';
  return `https://tiles.goong.io/assets/${style}.json?api_key=${encodeURIComponent(key)}`;
}

function maptilerStyleUrl(dark: boolean, key: string): string {
  // Navi Safety uses MapTiler's muted data-viz style so the status colours are the loudest thing on the map.
  const base = isSafetyVariant() ? (dark ? 'dataviz-dark' : 'dataviz-light') : (dark ? 'streets-v2-dark' : 'streets-v2');
  return `https://api.maptiler.com/maps/${base}/style.json?key=${encodeURIComponent(key)}`;
}

const VN_SYMBOL_FONT: { 'text-font': string[] } = { 'text-font': ['Roboto Medium', 'Roboto Regular'] };

export const mapStyleUrl = (dark: boolean, provider: MapProvider = getMapProvider()) => {
  const vmKey = vietmapTileKey?.() ?? '';
  const gKey = goongMapKey?.() ?? '';
  const mtKey = maptilerKey?.() ?? '';
  if (provider === 'vietmap' && vmKey) return vietmapStyleUrl(dark, vmKey);
  if (provider === 'goong' && gKey) return goongStyleUrl(dark, gKey);
  // Fall back gracefully when the chosen provider's key is not configured in this build.
  if (vmKey) return vietmapStyleUrl(dark, vmKey);
  if (gKey) return goongStyleUrl(dark, gKey);
  return mtKey ? maptilerStyleUrl(dark, mtKey) : null;
};

function WatchMapView({ style, className, accessibilityLabel, camera, dot, accuracy, phone, trail, points, circles, onLongPress, interactive = true, photo, name, pinColor, identityColor, stale, pulsing, active = true, cameraIntent, mapPadding, mapOrnaments, devices, selectedId, onSelectDevice, onChooseDevices, onSelectZone, onPressMap, onMapFailure, onCameraInteraction, retryToken = 0, mapTheme, calloutAddress, calloutUpdated }: Props) {
  const { t } = useTranslation();
  const { c, isDark } = useTheme();
  const provider = useMapProvider();
  const isSafety = isSafetyVariant();
  const zoneColor = isSafety ? c.accent : c.ok;
  const zoneLabelColor = isSafety ? c.text2 : c.ok;
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const animate = active && appActive && !reduced;
  const darkMap = mapTheme ? mapTheme === 'dark' : isDark;
  const url = mapStyleUrl(darkMap, provider);
  const vmKey = vietmapTileKey?.() ?? '';
  const mapStyleProp = useMemo<string | StyleSpecification | null>(
    () => (url && url.includes('maps.vietmap.vn') && vmKey ? vietmapRasterStyle(darkMap, vmKey) : url),
    [url, darkMap, vmKey],
  );
  // VietMap and Goong glyph servers serve Roboto (not MapLibre's default Open Sans Regular).
  const symbolFont = url && (url.includes('maps.vietmap.vn') || url.includes('tiles.goong.io')) ? VN_SYMBOL_FONT : undefined;
  const [loadedStyle, setLoadedStyle] = useState('');
  const styleRevision = `${retryToken}:${url}`;
  const ready = loadedStyle === styleRevision;
  const [clockImage, setClockImage] = useState<ImageSource | null>(() => iconSourceCache[`clock-outline:24:${c.text2}`] ?? null);
  const [siteImage, setSiteImage] = useState<ImageSource | null>(() => iconSourceCache[`office-building-outline:20:${zoneLabelColor}`] ?? null);
  useEffect(() => {
    let alive = true;
    void loadGlyphImage('clock-outline', 24, c.text2).then(source => { if (alive && source) setClockImage(source); });
    void loadGlyphImage('office-building-outline', 20, zoneLabelColor).then(source => { if (alive && source) setSiteImage(source); });
    return () => { alive = false; };
  }, [c.text2, zoneLabelColor]);
  const fleet = useRef<GeoJSONSourceRef>(null);
  const sceneCamera = useRef<CameraRef>(null);
  const currentZoom = useRef<number | null>(null);
  const featureOf = (d: NonNullable<Props['devices']>[number]) => {
    if (d.status) {
      const fill = d.stale ? c.surface : c[STATUS_COLOR[d.status]];
      const initials = d.initials ?? workerInitials(d.name);
      const initialsColor = d.stale ? c.text2 : avatarForeground(fill);
      const ring = d.status === 'incident' ? c.sosFill : d.status === 'problem' ? c.warm : c.accent;
      return {
        type: 'Feature' as const, id: d.id,
        // Navi Safety: initials avatar pin coloured by status (crimson incident, amber warning, navy active, muted stale).
        properties: { device: d.id, name: d.status === 'ok' && !d.stale ? d.name : `${d.name}${d.statusText ? `\n${d.statusText}` : ''}`, initials, initialsColor, color: fill, ring, big: d.status === 'incident' ? 1 : 0, urgent: d.status === 'incident' ? 1 : 0, label: d.id === selectedId ? 1 : 0, status: 1, stale: d.stale ? 1 : 0, selected: d.id === selectedId ? 1 : 0 },
        geometry: { type: 'Point' as const, coordinates: d.coordinate },
      };
    }
    return {
      type: 'Feature' as const, id: d.id,
      properties: { device: d.id, name: `${d.name}${d.detail ? `\n${d.detail}` : ''}${d.stale ? `\n${t('map_last_position')}` : ''}`, initials: '', initialsColor: c.onAccent, color: c[d.color ?? 'accent'], ring: c[d.ring ?? 'text2'], big: 0, urgent: 0, label: 1, status: 0, stale: d.stale ? 1 : 0, selected: d.id === selectedId ? 1 : 0 },
      geometry: { type: 'Point' as const, coordinates: d.coordinate },
    };
  };
  const fleetShape = useMemo(() => devices ? ({
    type: 'FeatureCollection',
    features: devices.filter(d => d.status !== 'incident').map(featureOf),
  } as GeoJSON.FeatureCollection) : null,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [devices, selectedId, c, t]);
  const urgentShape = useMemo(() => {
    const list = devices?.filter(d => d.status === 'incident') ?? [];
    return list.length ? ({ type: 'FeatureCollection', features: list.map(featureOf) } as GeoJSON.FeatureCollection) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices, selectedId, c, t]);
  // Fleet selection lives in the source, so a nearby/identical cluster has one geographic target.
  const fleetSelected = !!devices && !!selectedId;
  const selectedPoint = devices?.find(point => point.id === selectedId);
  const clusterWords = t('map_cluster_people', { n: '{count}' }).split('{count}');
  const pressFleet = async (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    e.stopPropagation();
    onCameraInteraction?.();
    const feature = e.nativeEvent.features[0];
    if (!feature || feature.geometry.type !== 'Point') return;
    const coordinate = feature.geometry.coordinates as LonLat;
    const colocated = coLocatedIds(devices ?? [], coordinate);
    const count = Number(feature.properties?.point_count ?? 1);
    if (colocated.length > 1 && (!feature.properties?.cluster || count === colocated.length)) { onChooseDevices?.(colocated); return; }
    if (feature.properties?.cluster) {
      try {
        const zoom = await fleet.current?.getClusterExpansionZoom(Number(feature.properties.cluster_id));
        if (zoom !== undefined) await sceneCamera.current?.setStop({ center: coordinate, zoom: Math.min(20, zoom + 0.3), padding: mapPadding, duration: reduced ? 0 : 350, easing: 'ease' });
      } catch { onChooseDevices?.((devices ?? []).map(d => d.id)); }
    } else if (feature.properties?.device) onSelectDevice?.(String(feature.properties.device));
  };

  const accuracyShape = useMemo(
    () => (dot && accuracy && accuracy > 0 ? ({ type: 'Feature', properties: {}, geometry: circlePolygon(dot[0], dot[1], accuracy) } as GeoJSON.Feature) : null),
    [dot, accuracy],
  );
  const livePhone = phone && !isPhoneFixStale(phone) ? phone : null;
  const phoneAccuracyShape = useMemo(
    () => (livePhone && livePhone.accuracy && livePhone.accuracy > 0 ? ({ type: 'Feature', properties: {}, geometry: circlePolygon(livePhone.coordinate[0], livePhone.coordinate[1], livePhone.accuracy) } as GeoJSON.Feature) : null),
    [livePhone],
  );
  const phoneDotShape = useMemo(
    () => (livePhone ? ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: livePhone.coordinate } } as GeoJSON.Feature) : null),
    [livePhone],
  );
  const trailShape = useMemo(
    () => (trail && trail.length > 1 ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail } } as GeoJSON.Feature) : null),
    [trail],
  );
  const pointShape = useMemo(
    () =>
      points?.length
        ? ({
            type: 'FeatureCollection',
            features: points.map((p, i) => ({ type: 'Feature', id: i, properties: { gps: p.gps ? 1 : 0 }, geometry: { type: 'Point', coordinates: p.lonlat } })),
          } as GeoJSON.FeatureCollection)
        : null,
    [points],
  );
  const circleShape = useMemo(
    () =>
      circles?.length
        ? ({
            type: 'FeatureCollection',
            features: circles.map(z => ({ type: 'Feature', properties: { id: z.id, strong: z.strong ? 1 : 0 }, geometry: circlePolygon(z.center[0], z.center[1], z.radius) })),
          } as GeoJSON.FeatureCollection)
        : null,
    [circles],
  );
  const circleLabelShape = useMemo(
    () => {
      const named = circles?.filter(z => z.name) ?? [];
      return named.length
        ? ({
            type: 'FeatureCollection',
            features: named.map(z => ({
              type: 'Feature',
              properties: { id: z.id, name: z.name },
              // Place site name near the upper arc of its circle so it stays clear of centre worker pins.
              geometry: { type: 'Point', coordinates: [z.center[0], Math.min(89.9, z.center[1] + (z.radius / 111_320) * 0.55)] },
            })),
          } as GeoJSON.FeatureCollection)
        : null;
    },
    [circles],
  );
  const pressZone = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    if (!onSelectZone) return;
    const id = e.nativeEvent.features[0]?.properties?.id;
    if (id) { e.stopPropagation(); onCameraInteraction?.(); onSelectZone(String(id)); }
  };

  if (!url) {
    const frame = cameraIntent?.frame ?? (devices ? null : camera);
    const where = frame && 'center' in frame ? `${frame.center[1].toFixed(5)}, ${frame.center[0].toFixed(5)}` : '';
    return (
      <View className={cn('items-center justify-center bg-surface2 p-4', className)} style={style} accessibilityLabel={accessibilityLabel}>
        {name ? <PhotoPin photo={photo} name={name} color={pinColor ?? c.text2} identityColor={identityColor} stale={stale} /> : null}
        <Txt muted className="text-center text-[14px]">
          {t('map_no_key')}
        </Txt>
        {where ? (
          <Txt muted className="mt-1 text-center text-[14px]">
            {where}
          </Txt>
        ) : null}
      </View>
    );
  }

  const gpsColor = c.ok;
  const lbsColor = isDark ? palettes.dark.warn : palettes.light.warn;

  return (
    <View className={className} style={style} accessibilityLabel={accessibilityLabel} accessible={!interactive}>
      <Map
        key={`${retryToken}:${provider}`}
        style={StyleSheet.absoluteFill}
        // TextureView: with the default SurfaceView, leaving a tab with a map froze the main thread in
        // MapRenderer.nativeReset on a Xiaomi (ANR). Texture mode also clips correctly inside rounded, scrolling cards.
        androidView="texture"
        preferredFramesPerSecond={interactive ? 60 : 30}
        mapStyle={mapStyleProp!}
        attribution
        attributionPosition={{ bottom: mapOrnaments?.bottom ?? (mapPadding ? mapPadding.bottom - 16 : 6), right: 6 }}
        logo
        logoPosition={{ bottom: mapOrnaments?.bottom ?? (mapPadding ? mapPadding.bottom - 16 : 6), left: mapOrnaments?.left ?? mapPadding?.left ?? 6 }}
        compass={false}
        touchRotate={false}
        touchPitch={false}
        dragPan={interactive}
        touchZoom={interactive}
        doubleTapZoom={interactive}
        onRegionWillChange={e => { if (e.nativeEvent.userInteraction) onCameraInteraction?.(); }}
        onRegionDidChange={e => { if (typeof e.nativeEvent?.zoom === 'number') currentZoom.current = e.nativeEvent.zoom; }}
        onPress={onPressMap ? () => { onCameraInteraction?.(); onPressMap(); } : undefined}
        onLongPress={onLongPress ? (e: NativeSyntheticEvent<PressEvent>) => onLongPress(e.nativeEvent.lngLat) : undefined}
        onDidFinishLoadingMap={() => setLoadedStyle(styleRevision)}
        onDidFailLoadingMap={onMapFailure}
      >
        {cameraIntent ? <SceneCamera cameraRef={sceneCamera} currentZoom={currentZoom} intent={cameraIntent} ready={ready} duration={reduced ? 0 : 350} padding={mapPadding} /> : <MapCamera camera={camera} duration={reduced ? 0 : 350} />}
        {clockImage || siteImage ? <Images images={{ ...(clockImage ? { 'wearer-clock': { source: clockImage } } : {}), ...(siteImage ? { 'site-building': { source: siteImage } } : {}) }} /> : null}
        {circleShape ? (
          <GeoJSONSource id="zones" data={circleShape} onPress={onSelectZone ? pressZone : undefined}>
            <Layer key="zones-fill" id="zones-fill" type="fill" paint={{ 'fill-color': zoneColor, 'fill-opacity': ['case', ['==', ['get', 'strong'], 1], isSafety ? 0.14 : 0.22, isSafety ? 0.06 : 0.08] }} />
            <Layer key="zones-line" id="zones-line" type="line" paint={{ 'line-color': zoneColor, 'line-width': ['case', ['==', ['get', 'strong'], 1], 2, 1.5], 'line-opacity': ['case', ['==', ['get', 'strong'], 1], isSafety ? 0.85 : 1, isSafety ? 0.42 : 0.55], ...(isSafety ? { 'line-dasharray': [3, 2] } : {}) }} />
          </GeoJSONSource>
        ) : null}
        {circleLabelShape ? (
          <GeoJSONSource id="zone-labels" data={circleLabelShape} onPress={onSelectZone ? pressZone : undefined}>
            <Layer
              key="zones-label"
              id="zones-label"
              type="symbol"
              layout={{
                ...symbolFont,
                ...(siteImage ? { 'icon-image': 'site-building', 'icon-size': 0.72, 'icon-anchor': 'right', 'icon-offset': [-4, 0], 'icon-allow-overlap': !isSafety } : {}),
                'text-field': ['get', 'name'],
                'text-size': 12.5,
                'text-anchor': siteImage ? 'left' : 'center',
                'text-offset': siteImage ? [0.25, 0] : [0, 0],
                'text-max-width': 12,
                'text-allow-overlap': !isSafety,
                ...(isSafety ? { 'text-padding': 4, 'text-optional': true } : {}),
              }}
              paint={{ 'text-color': zoneLabelColor, 'text-halo-color': c.surface, 'text-halo-width': 2.2 }}
            />
          </GeoJSONSource>
        ) : null}
        {fleetShape ? <GeoJSONSource ref={fleet} id="wearers" data={fleetShape} cluster clusterProperties={{ selected: [['max', ['accumulated'], ['get', 'selected']], ['get', 'selected']], urgent: [['max', ['accumulated'], ['get', 'urgent']], ['get', 'urgent']] }} clusterRadius={48} clusterMaxZoom={18} maxzoom={20} onPress={e => void pressFleet(e)}>
          <Layer key="wearer-clusters" id="wearer-clusters" type="circle" filter={['has', 'point_count']} paint={{ 'circle-color': ['case', ['==', ['get', 'urgent'], 1], c.sosFill, c.accent], 'circle-radius': 22, 'circle-stroke-color': ['case', ['==', ['get', 'selected'], 1], c[selectedPoint?.ring ?? 'text2'], c.surface], 'circle-stroke-width': 3 }} />
          <Layer key="wearer-count" id="wearer-count" type="symbol" filter={['has', 'point_count']} layout={{ ...symbolFont, 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 15 }} paint={{ 'text-color': c.onAccent }} />
          {fleetSelected && name ? <Layer key="selected-cluster-name" id="selected-cluster-name" type="symbol" filter={['all', ['has', 'point_count'], ['==', ['get', 'selected'], 1]]} layout={{ ...symbolFont, 'text-field': ['concat', `${name}\n${clusterWords[0] ?? ''}`, ['to-string', ['get', 'point_count_abbreviated']], `${clusterWords[1] ?? ''}${selectedPoint?.stale ? `\n${t('map_last_position')}` : ''}`], 'text-size': 13, 'text-allow-overlap': true, 'text-anchor': 'top', 'text-offset': [0, 2], 'text-max-width': 10 }} paint={{ 'text-color': c.title, 'text-halo-color': c.surface, 'text-halo-width': 2 }} /> : null}
          {fleetSelected && selectedPoint ? <Layer key="selected-cluster-identity" id="selected-cluster-identity" type="circle" filter={['all', ['has', 'point_count'], ['==', ['get', 'selected'], 1]]} paint={{ 'circle-color': c[selectedPoint.color ?? 'accent'], 'circle-radius': 4, 'circle-stroke-color': c.surface, 'circle-stroke-width': 1, 'circle-translate': [0, 23] }} /> : null}
          <Layer key="wearer-status-rings" id="wearer-status-rings" type="circle" filter={['!', ['has', 'point_count']]} paint={{ 'circle-opacity': 0, 'circle-radius': ['case', ['==', ['get', 'status'], 1], ['case', ['==', ['get', 'selected'], 1], 21, 14], ['==', ['get', 'big'], 1], 20, ['==', ['get', 'selected'], 1], 16, 14], 'circle-stroke-color': ['get', 'ring'], 'circle-stroke-width': ['case', ['==', ['get', 'status'], 1], ['case', ['==', ['get', 'selected'], 1], 3, 0], 3] }} />
          <Layer key="wearer-pins" id="wearer-pins" type="circle" filter={['!', ['has', 'point_count']]} paint={{ 'circle-color': ['get', 'color'], 'circle-opacity': ['case', ['all', ['==', ['get', 'status'], 0], ['==', ['get', 'stale'], 1]], 0, 1], 'circle-radius': ['case', ['==', ['get', 'status'], 1], ['case', ['==', ['get', 'selected'], 1], 17, ['==', ['get', 'big'], 1], 17, 14], ['==', ['get', 'big'], 1], 14, ['==', ['get', 'selected'], 1], 11, 9], 'circle-stroke-color': ['case', ['==', ['get', 'stale'], 1], c.text2, c.surface], 'circle-stroke-width': ['case', ['==', ['get', 'status'], 1], 2.5, 2] }} />
          <Layer key="wearer-initials" id="wearer-initials" type="symbol" filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'status'], 1]]} layout={{ ...symbolFont, 'text-field': ['get', 'initials'], 'text-size': 11.5, 'text-anchor': 'center', 'text-allow-overlap': true, 'text-ignore-placement': true }} paint={{ 'text-color': ['get', 'initialsColor'] }} />
          <Layer key="wearer-identity-dots" id="wearer-identity-dots" type="circle" filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'status'], 0]]} paint={{ 'circle-color': ['get', 'color'], 'circle-radius': 4, 'circle-stroke-color': c.surface, 'circle-stroke-width': 1, 'circle-translate': [10, 25] }} />
          <Layer key="wearer-names" id="wearer-names" type="symbol" filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'label'], 1]]} layout={{ ...symbolFont, 'text-field': ['get', 'name'], 'text-size': 12.5, 'text-anchor': isSafety ? 'top' : 'top-left', 'text-justify': isSafety ? 'center' : 'left', 'text-offset': isSafety ? [0, 1.5] : [1.3, 1.4], 'text-max-width': 12, ...(isSafety ? { 'text-padding': 4, 'text-optional': true } : {}) }} paint={{ 'text-color': ['case', ['==', ['get', 'stale'], 1], c.text2, c.title], 'text-halo-color': c.surface, 'text-halo-width': 2 }} />
          <Layer key="wearer-stale-clock" id="wearer-stale-clock" type="symbol" filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'status'], 0], ['==', ['get', 'stale'], 1]]} layout={{ 'icon-image': 'wearer-clock', 'icon-size': 0.65, 'icon-offset': [12, -12], 'icon-allow-overlap': true }} />
        </GeoJSONSource> : null}
        {urgentShape ? (
          <GeoJSONSource id="urgent-wearers" data={urgentShape} onPress={e => { const dev = e.nativeEvent.features[0]?.properties?.device; if (dev) { e.stopPropagation(); onCameraInteraction?.(); onSelectDevice?.(String(dev)); } }}>
            <Layer key="urgent-halos" id="urgent-halos" type="circle" paint={{ 'circle-color': c.sosFill, 'circle-opacity': 0.22, 'circle-radius': ['case', ['==', ['get', 'selected'], 1], 29, 25] }} />
            <Layer key="urgent-pins" id="urgent-pins" type="circle" paint={{ 'circle-color': c.sosFill, 'circle-radius': ['case', ['==', ['get', 'selected'], 1], 19, 17], 'circle-stroke-color': c.surface, 'circle-stroke-width': 3 }} />
            <Layer key="urgent-initials" id="urgent-initials" type="symbol" layout={{ ...symbolFont, 'text-field': ['get', 'initials'], 'text-size': 12.5, 'text-anchor': 'center', 'text-allow-overlap': true, 'text-ignore-placement': true }} paint={{ 'text-color': '#FFFFFF' }} />
            <Layer key="urgent-names" id="urgent-names" type="symbol" layout={{ ...symbolFont, 'text-field': ['get', 'name'], 'text-size': 12.5, 'text-anchor': 'top', 'text-justify': 'center', 'text-offset': [0, 1.65], 'text-max-width': 12, 'text-allow-overlap': true }} paint={{ 'text-color': c.sosText, 'text-halo-color': c.surface, 'text-halo-width': 2.5 }} />
          </GeoJSONSource>
        ) : null}
        {trailShape ? (
          <GeoJSONSource id="trail" data={trailShape}>
            <Layer key="trail-line" id="trail-line" type="line" paint={{ 'line-color': c.accent, 'line-width': 3, 'line-opacity': 0.55 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          </GeoJSONSource>
        ) : null}
        {pointShape ? (
          <GeoJSONSource id="points" data={pointShape}>
            <Layer
              key="points-circle" id="points-circle"
              type="circle"
              paint={{
                'circle-radius': 5,
                'circle-color': ['case', ['==', ['get', 'gps'], 1], gpsColor, lbsColor],
                'circle-stroke-color': '#ffffff',
                'circle-stroke-width': 1.5,
              }}
            />
          </GeoJSONSource>
        ) : null}
        {accuracyShape ? (
          <GeoJSONSource id="accuracy" data={accuracyShape}>
            <Layer key="accuracy-fill" id="accuracy-fill" type="fill" paint={{ 'fill-color': c.accent, 'fill-opacity': 0.1 }} />
            <Layer key="accuracy-line" id="accuracy-line" type="line" paint={{ 'line-color': c.accent, 'line-width': 1 }} />
          </GeoJSONSource>
        ) : null}
        {phoneAccuracyShape ? (
          <GeoJSONSource id="phone-accuracy" data={phoneAccuracyShape}>
            <Layer key="phone-accuracy-fill" id="phone-accuracy-fill" type="fill" paint={{ 'fill-color': c.link, 'fill-opacity': 0.12 }} />
            <Layer key="phone-accuracy-line" id="phone-accuracy-line" type="line" paint={{ 'line-color': c.link, 'line-width': 1 }} />
          </GeoJSONSource>
        ) : null}
        {phoneDotShape ? (
          <GeoJSONSource id="phone-dot" data={phoneDotShape}>
            <Layer key="phone-dot-halo" id="phone-dot-halo" type="circle" paint={{ 'circle-color': c.link, 'circle-opacity': 0.2, 'circle-radius': 15 }} />
            <Layer key="phone-dot-circle" id="phone-dot-circle" type="circle" paint={{ 'circle-color': c.link, 'circle-radius': 8, 'circle-stroke-color': c.surface, 'circle-stroke-width': 3 }} />
            <Layer key="phone-dot-label" id="phone-dot-label" type="symbol" layout={{ ...symbolFont, 'text-field': t('phone_you'), 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-allow-overlap': true }} paint={{ 'text-color': c.link, 'text-halo-color': c.surface, 'text-halo-width': 2 }} />
          </GeoJSONSource>
        ) : null}
        {devices ? null : dot && name ? (
          <Marker lngLat={dot} anchor="bottom">
            <PhotoPin photo={photo} name={name} color={pinColor ?? c.text2} identityColor={identityColor} stale={stale} pulsing={pulsing && animate} calloutText={calloutAddress} calloutSubtext={calloutUpdated} />
          </Marker>
        ) : dot ? (
          <Marker lngLat={dot} anchor="center">
            <PulseDot animate={animate} />
          </Marker>
        ) : null}
      </Map>
    </View>
  );
}

const sameCoordinates = (a: readonly number[] | null | undefined, b: readonly number[] | null | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((value, i) => value === b[i]));

const sameCamera = (a: Props['camera'], b: Props['camera']) => 'center' in a
  ? 'center' in b && a.zoom === b.zoom && sameCoordinates(a.center, b.center)
  : 'bounds' in b && sameCoordinates(a.bounds, b.bounds);

const sameTrail = (a: Props['trail'], b: Props['trail']) => a === b ||
  (!!a && !!b && a.length === b.length && a.every((point, i) => sameCoordinates(point, b[i])));

// A pulse or theme update must not restart the native camera flight or reset a user's pan.
const MapCamera = memo(function MapCamera({ camera, duration }: { camera: Props['camera']; duration: number }) {
  return 'center' in camera
    ? <Camera center={camera.center} zoom={camera.zoom} duration={duration} easing="ease" />
    : <Camera bounds={camera.bounds} padding={CAMERA_PADDING} duration={duration} easing="ease" />;
}, (a, b) => a.duration === b.duration && sameCamera(a.camera, b.camera));
const CAMERA_PADDING = { top: 48, right: 48, bottom: 48, left: 48 };
/** Native initialLayout can arrive after style-loaded: seed it with the actual first frame, never a world reset. */
function SceneCamera({ cameraRef, currentZoom, intent, ready, duration, padding }: { cameraRef: React.RefObject<CameraRef | null>; currentZoom: React.RefObject<number | null>; intent: MapIntent; ready: boolean; duration: number; padding?: MapPadding }) {
  const [initial] = useState(() => {
    const view = 'center' in intent.frame
      ? { center: intent.frame.center, zoom: intent.frame.zoom, padding }
      : { ...intent.frame, padding };
    return { revision: intent.revision, view };
  });
  useEffect(() => {
    if (!ready) return;
    const apply = () => {
      const stopFrame = 'center' in intent.frame
        ? { center: intent.frame.center, zoom: intent.frame.preserveCloserZoom && currentZoom.current !== null ? Math.max(currentZoom.current, intent.frame.zoom) : intent.frame.zoom }
        : intent.frame;
      if (!cameraRef.current) return false;
      void cameraRef.current.setStop({ ...stopFrame, padding, duration, easing: 'ease' }).catch(() => undefined);
      return true;
    };
    let retry: ReturnType<typeof setTimeout> | null = null;
    // Data can arrive after the map's initialLayout. Wait for the native commit before applying that first intent.
    const frame = requestAnimationFrame(() => {
      if (!apply()) {
        retry = setTimeout(() => { apply(); }, 80);
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      if (retry) clearTimeout(retry);
    };
    // Padding and accessibility motion changes alone must preserve the user's geographic focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, intent, cameraRef]);
  return <Camera ref={cameraRef} initialViewState={initial.view} padding={padding} />;
}

/** Parent screens create coordinate arrays inline. Compare their values so command messages,
 * badge updates and query fetch status do not repeatedly update the native map/camera. */
export const WatchMap = memo(WatchMapView, (previous, next) => {
  if (!sameCamera(previous.camera, next.camera)) return false;
  if (!sameCoordinates(previous.dot, next.dot)) return false;
  if (!sameTrail(previous.trail, next.trail)) return false;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)] as (keyof Props)[]);
  for (const key of keys) {
    if (key !== 'camera' && key !== 'dot' && key !== 'trail' && previous[key] !== next[key]) return false;
  }
  return true;
});
