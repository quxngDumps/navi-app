// "Peripherals Nearby": scan for EView devices assigned to the logged-in account, then tap one to connect over Bluetooth.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { useDevices } from '@/hooks/queries';
import { useBleProbe, type Nearby } from '@/smart/ble/useBleProbe';
import { useRing } from '@/smart/ble/useRing';
import { Group, NoteText, Page, FormBox, SaveButton, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { NearbyRow } from '@/smart/NearbyRow';

function matchAssignedDevice(ble: Nearby, assigned: Device[]): Device | undefined {
  const bleName = ble.name.trim().toLowerCase();
  const bleId = ble.id.trim().toLowerCase();
  const trailingDigits = /(\d{4,})$/.exec(ble.name.trim())?.[1] ?? '';
  const allDigits = ble.name.replace(/\D/g, '');
  return assigned.find(dev => {
    const devId = dev.id.trim().toLowerCase();
    const devImei = (dev.imei ?? '').replace(/\D/g, '');
    const devIdDigits = dev.id.replace(/\D/g, '');
    const devName = (dev.name ?? '').trim().toLowerCase();
    if (bleId === devId || bleName === devId || (devName && bleName === devName)) return true;
    const matchDigits = (d: string) =>
      d.length >= 4 &&
      ((devImei.length >= 4 && (devImei === d || devImei.endsWith(d) || d.endsWith(devImei))) ||
        (devIdDigits.length >= 4 && (devIdDigits === d || devIdDigits.endsWith(d) || d.endsWith(devIdDigits))));
    if (matchDigits(trailingDigits) || matchDigits(allDigits)) return true;
    return false;
  });
}

export default function SmartBluetooth() {
  const { t } = useTranslation();
  const { c } = useM3();
  const probe = useBleProbe();
  const ringer = useRing();
  const devicesQ = useDevices();

  const matched = useMemo(() => {
    const assigned = devicesQ.data ?? [];
    if (!assigned.length) return [];
    return probe.devices
      .map(d => ({ ble: d, assigned: matchAssignedDevice(d, assigned) }))
      .filter((item): item is { ble: Nearby; assigned: Device } => Boolean(item.assigned));
  }, [devicesQ.data, probe.devices]);

  const trouble = probe.trouble === 'denied' ? t('sm_bt_denied') : probe.trouble === 'off' ? t('sm_bt_off') : probe.trouble === 'failed' ? probe.troubleText : null;
  return (
    <Page title={t('sm_peripherals')} hideBack>
      <FormBox>
        <SaveButton label={probe.scanning ? t('sm_bt_scanning') : t('sm_scan')} busy={probe.scanning} onPress={() => void probe.scan()} />
        {trouble ? <NoteText><T variant="bodySmall" color={c.error}>{trouble}</T></NoteText> : null}
        {matched.length ? (
          <Group>
            {matched.map(({ ble, assigned }) => (
              <NearbyRow
                key={ble.id}
                device={{ ...ble, name: assigned.name || ble.name }}
                showRing={!probe.scanning}
                ringing={ringer.ringing}
                onRing={() => ringer.ring(ble)}
                onOpen={() => router.push({ pathname: '/smart/bluetooth/[id]', params: { id: ble.id, name: assigned.name || ble.name, deviceId: assigned.id } })}
              />
            ))}
          </Group>
        ) : !probe.scanning && !trouble ? <NoteText>{t('sm_bt_none')}</NoteText> : null}
      </FormBox>
    </Page>
  );
}
