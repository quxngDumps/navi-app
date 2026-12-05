import { Platform } from 'react-native';

import { mapStyleUrl } from '@/components/maps/MapLibreMap';
import { setTestProductVariant } from '@/config/variant';
import { PREF, prefsStore } from '@/storage/kv';

import { availableMapProviders, defaultMapProvider, getMapProvider, resetMapProvider, setMapProvider } from '../mapProvider';

const mockKeys = { vietmap: '', goong: '', maptiler: '' };

jest.mock('@/lib/geocode', () => ({
  vietmapTileKey: () => mockKeys.vietmap,
  goongMapKey: () => mockKeys.goong,
  maptilerKey: () => mockKeys.maptiler,
}));

const originalOs = Platform.OS;

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  setTestProductVariant(null);
  mockKeys.vietmap = '';
  mockKeys.goong = '';
  mockKeys.maptiler = '';
  resetMapProvider();
  prefsStore().clearAll();
});

describe('mapProvider state & style URLs', () => {
  it('offers VietMap / Goong on Android and Apple Maps / VietMap / Goong on iOS', () => {
    expect(availableMapProviders('android')).toEqual(['vietmap', 'goong']);
    expect(availableMapProviders('ios')).toEqual(['apple', 'vietmap', 'goong']);
    expect(defaultMapProvider('ios')).toBe('apple');
    expect(defaultMapProvider('android')).toBe('vietmap');
  });

  it('persists provider selection and rejects iOS-only Apple Maps on Android', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    resetMapProvider();
    expect(getMapProvider()).toBe('vietmap');

    setMapProvider('goong');
    expect(getMapProvider()).toBe('goong');
    expect(prefsStore().getString(PREF.mapProvider)).toBe('goong');

    // Android ignores an 'apple' value and falls back to default.
    setMapProvider('apple');
    expect(getMapProvider()).toBe('vietmap');
  });

  it('allows Apple Maps, VietMap and Goong on iOS', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    resetMapProvider();
    expect(getMapProvider()).toBe('apple');

    setMapProvider('vietmap');
    expect(getMapProvider()).toBe('vietmap');

    setMapProvider('goong');
    expect(getMapProvider()).toBe('goong');

    setMapProvider('apple');
    expect(getMapProvider()).toBe('apple');
  });

  it('builds VietMap and Goong style URLs for Navi Safety and NaviCare, falling back to MapTiler', () => {
    mockKeys.vietmap = 'vm-key';
    mockKeys.goong = 'g-key';
    mockKeys.maptiler = 'mt-key';

    setTestProductVariant('safety');
    expect(mapStyleUrl(false, 'vietmap')).toBe('https://maps.vietmap.vn/maps/styles/lm/tiles.json?apikey=vm-key');
    expect(mapStyleUrl(true, 'vietmap')).toBe('https://maps.vietmap.vn/maps/styles/dm/tiles.json?apikey=vm-key');
    expect(mapStyleUrl(false, 'goong')).toBe('https://tiles.goong.io/assets/goong_map_highlight.json?api_key=g-key');
    expect(mapStyleUrl(true, 'goong')).toBe('https://tiles.goong.io/assets/goong_map_dark.json?api_key=g-key');

    setTestProductVariant('smart');
    expect(mapStyleUrl(false, 'vietmap')).toBe('https://maps.vietmap.vn/maps/styles/tm/tiles.json?apikey=vm-key');
    expect(mapStyleUrl(false, 'goong')).toBe('https://tiles.goong.io/assets/goong_map_web.json?api_key=g-key');

    // Fallback when VietMap and Goong keys are unset.
    mockKeys.vietmap = '';
    mockKeys.goong = '';
    setTestProductVariant('safety');
    expect(mapStyleUrl(false, 'vietmap')).toBe('https://api.maptiler.com/maps/dataviz-light/style.json?key=mt-key');
  });
});
