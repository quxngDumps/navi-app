import { useMapProvider } from '@/state/mapProvider';

import { WatchMap as AppleWatchMap } from './maps/AppleWatchMap';
import { WatchMap as MapLibreWatchMap, mapStyleUrl } from './maps/MapLibreMap';
import type { WatchMapProps } from './maps/contract';

export function WatchMap(props: WatchMapProps) {
  const provider = useMapProvider();
  if (provider === 'apple') return <AppleWatchMap {...props} />;
  return <MapLibreWatchMap {...props} />;
}

export { mapStyleUrl };
export type { LonLat, WatchMapProps } from './maps/contract';
