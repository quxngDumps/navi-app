// Metro resolves WatchMap.ios.tsx to MapKit; all other targets retain MapLibre.
export { WatchMap, mapStyleUrl } from './maps/MapLibreMap';
export type { LonLat, WatchMapProps } from './maps/contract';
