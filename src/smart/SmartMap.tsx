// The device map: MapTiler streets (or satellite), the vendor's blue pin and, anchored above the pin, its white info
// window. Written for Smart only; it shares nothing with NaviCare's own map component.
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { maptilerKey } from '@/lib/geocode';

export const smartMapStyle = (satellite: boolean) => {
  const key = maptilerKey();
  return key ? `https://api.maptiler.com/maps/${satellite ? 'hybrid' : 'streets-v2-light'}/style.json?key=${encodeURIComponent(key)}` : null;
};

export function SmartMap({ lon, lat, satellite, children, label, trail, fit, lineColor = '#1B2F4E' }: { lon: number; lat: number; satellite: boolean; children: ReactElement; label: string; trail?: [number, number][]; fit?: [number, number, number, number] | null; lineColor?: string }) {
  const url = smartMapStyle(satellite);
  if (!url) {
    // No MapTiler key in this build: a plain placeholder rather than a broken map.
    return (
      <View accessibilityLabel={label} style={[StyleSheet.absoluteFill, { backgroundColor: '#E9E5DD', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 60 }]}>
        {children}
      </View>
    );
  }
  return (
    <Map
      style={StyleSheet.absoluteFill}
      accessibilityLabel={label}
      // TextureView: a SurfaceView map froze the main thread on a Xiaomi when the screen was left.
      androidView="texture"
      mapStyle={url}
      attribution
      // Clear of the panel that overlaps the bottom of the map.
      attributionPosition={{ bottom: 32, left: 6 }}
      logo={false}
      compass={false}
      touchRotate={false}
      touchPitch={false}
    >
      {fit ? <Camera bounds={fit} padding={{ top: 40, bottom: 40, left: 40, right: 40 }} duration={600} easing="ease" /> : <Camera center={[lon, lat]} zoom={16} duration={600} easing="ease" />}
      {trail && trail.length > 1 ? (
        <GeoJSONSource id="smart-trail" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail } } as GeoJSON.Feature}>
          <Layer id="smart-trail-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': lineColor, 'line-width': 4, 'line-opacity': 0.8 }} />
        </GeoJSONSource>
      ) : null}
      <Marker lngLat={[lon, lat]} anchor="bottom">
        {children}
      </Marker>
    </Map>
  );
}
