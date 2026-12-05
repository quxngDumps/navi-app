import { getMapProvider } from '@/state/mapProvider';

import { goongMapKey, maptilerKey, vietmapTileKey } from './geocode';

/** MapKit needs neither a tile key nor phone-location permission; VietMap/Goong on iOS use MapLibre tiles. */
export const isMapAvailable = () =>
  getMapProvider() === 'apple' || !!(vietmapTileKey?.() || goongMapKey?.() || maptilerKey?.());
