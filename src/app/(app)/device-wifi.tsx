import { useLocalSearchParams } from 'expo-router';

import { DeviceAnchorManager } from '@/components/DeviceAnchorManager';

export default function DeviceWifiScreen() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  return <DeviceAnchorManager deviceId={id} kind="wifi" />;
}
