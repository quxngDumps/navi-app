import { goongMapKey, maptilerKey, vietmapTileKey } from './geocode';

/** Android/other targets render MapLibre tiles (VietMap, Goong, or MapTiler fallback). */
export const isMapAvailable = () => !!(vietmapTileKey?.() || goongMapKey?.() || maptilerKey?.());
