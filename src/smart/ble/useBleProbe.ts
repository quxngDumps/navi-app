// Finds nearby EView devices. Only devices that broadcast the EView signature are listed: only those support Bluetooth.
import { useEffect, useRef, useState } from 'react';

import { isEviewAdvert } from './frame';
import { EVIEW_MANUFACTURER_KEY, loadBle, message, permitted, ready } from './session';

const SCAN_SECONDS = 10;

export type Nearby = { id: string; name: string; rssi: number };
type Trouble = 'denied' | 'off' | 'failed' | null;

export function useBleProbe() {
  const [scanning, setScanning] = useState(false);
  const [devices, setDevices] = useState<Nearby[]>([]);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const [troubleText, setTroubleText] = useState('');
  const scanSubs = useRef<{ remove(): void }[]>([]);
  const dropScanSubs = () => { scanSubs.current.forEach(s => s.remove()); scanSubs.current = []; };

  useEffect(() => () => {
    scanSubs.current.forEach(s => s.remove());
    scanSubs.current = [];
  }, []);

  const scan = async () => {
    setTrouble(null);
    setDevices([]);
    try {
      if (!(await permitted())) return setTrouble('denied');
      const ble = await loadBle();
      if (!(await ready(ble))) return setTrouble('off');
      dropScanSubs();
      scanSubs.current = [
        ble.onDiscoverPeripheral(p => {
          const name = p.name ?? p.advertising?.localName;
          const mfgMap = p.advertising?.manufacturerData as Record<string, { bytes?: number[] } | undefined> | undefined;
          let payload: readonly number[] | undefined = mfgMap?.[EVIEW_MANUFACTURER_KEY]?.bytes;
          if (!payload) {
            const raw = (p.advertising as { manufacturerRawData?: { bytes?: number[] } } | undefined)?.manufacturerRawData?.bytes;
            // Little-endian company ID 0x1234 -> [0x34, 0x12]
            if (Array.isArray(raw) && raw.length >= 4 && raw[0] === 0x34 && raw[1] === 0x12) {
              payload = raw.slice(2);
            }
          }
          if (!name || !isEviewAdvert(payload)) return;
          // Some models broadcast one name from two addresses, so a name is listed once, at its strongest signal.
          setDevices(list => {
            const known = list.find(d => d.name === name);
            if (known && known.rssi >= p.rssi) return list;
            return [...list.filter(d => d.name !== name), { id: p.id, name, rssi: p.rssi }].sort((a, b) => b.rssi - a.rssi);
          });
        }),
        ble.onStopScan(() => { setScanning(false); dropScanSubs(); }),
      ];
      setScanning(true);
      await ble.scan({ serviceUUIDs: [], seconds: SCAN_SECONDS });
    } catch (e) {
      setScanning(false);
      setTrouble('failed');
      setTroubleText(message(e));
    }
  };

  return { scan, scanning, devices, trouble, troubleText };
}
