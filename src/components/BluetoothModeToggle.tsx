// Navi Safety: the toggle in the corner of a device's settings page that sends this device's settings over Bluetooth instead of
// through the server. For a device the server cannot reach, or when it fails to. The phone must be near the device.
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { bluetoothNameHint, setBluetoothMode, useBluetoothMode } from '@/commands/bluetooth';
import { toast } from '@/components/Toast';
import { PhIcon } from '@/components/safety/PhIcon';
import { useTheme } from '@/theme';

export function BluetoothModeToggle({ device }: { device: string }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const on = useBluetoothMode(device);
  const hint = bluetoothNameHint(device);
  // Without the last four digits of the IMEI there is no name to look for, so the toggle has nothing to match.
  if (!hint) return null;
  const flip = () => {
    setBluetoothMode(device, !on);
    toast(on ? t('bt_mode_off') : t('bt_mode_on', { name: hint }), false);
  };
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={t('bt_mode')}
      accessibilityHint={t('bt_mode_hint', { name: hint })}
      accessibilityState={{ checked: on }}
      onPress={flip}
      className="active:opacity-70"
      style={[styles.btn, on ? { backgroundColor: c.accent, borderColor: c.accent } : { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <PhIcon name="bluetooth" size={20} color={on ? c.deckText : c.text2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The same 48 dp square as the back button on the other side of the header.
  btn: { width: 48, height: 48, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
