// The connection to one device lives here, above its pages: leaving the device closes it.
import { Stack, useLocalSearchParams } from 'expo-router';

import { LinkContext } from '@/smart/ble/LinkContext';
import { useBleLink } from '@/smart/ble/useBleLink';
import { useM3 } from '@/smart/m3';

export default function BluetoothDeviceLayout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useM3();
  const link = useBleLink(id);
  return (
    <LinkContext.Provider value={link}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.surface }, animation: 'default' }} />
    </LinkContext.Provider>
  );
}
