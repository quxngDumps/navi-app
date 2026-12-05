import type { StyleProp, ViewStyle } from 'react-native';
import type { MapIntent, MapPadding, MapPoint } from '@/lib/locationMap';
import type { PhoneFix } from '@/lib/phoneLocation';
import type { WearerColor } from '@/lib/wearerIdentity';

export type LonLat = [number, number];

export type WatchMapProps = {
  style?: StyleProp<ViewStyle>;
  className?: string;
  accessibilityLabel: string;
  camera: { center: LonLat; zoom: number } | { bounds: [number, number, number, number] };
  dot?: LonLat | null;
  /** Accuracy radius in metres (cell/WiFi estimates only). */
  accuracy?: number | null;
  trail?: LonLat[];
  points?: { lonlat: LonLat; gps: boolean }[];
  circles?: { id: string; center: LonLat; radius: number; strong?: boolean; name?: string }[];
  onLongPress?: (lonlat: LonLat) => void;
  interactive?: boolean;
  /** Show the wearer as a photo pin (design) instead of the pulsing dot. */
  photo?: string;
  name?: string;
  pinColor?: string;
  identityColor?: WearerColor;
  stale?: boolean;
  mapTheme?: 'light' | 'dark';
  /** Pulse around the photo pin ("Định vị ngay" is running). */
  pulsing?: boolean;
  /** Pause looping feedback on an unfocused tab while preserving the native map and camera. */
  active?: boolean;
  /** Location scene only: camera changes are explicit intents, never marker/polling updates. */
  cameraIntent?: MapIntent;
  mapPadding?: MapPadding;
  mapOrnaments?: { bottom: number; left: number };
  devices?: MapPoint[];
  selectedId?: string;
  onSelectDevice?: (id: string) => void;
  onChooseDevices?: (ids: string[]) => void;
  onSelectZone?: (id: string) => void;
  onPressMap?: () => void;
  onMapFailure?: () => void;
  retryToken?: number;
  phone?: PhoneFix;
  /** Invalidate a pending phone fix after a manual map gesture or cluster expansion. */
  onCameraInteraction?: () => void;
  /** Address text to show in the map marker tooltip */
  calloutAddress?: string;
  /** Updated relative time to show in the map marker tooltip */
  calloutUpdated?: string;
};

