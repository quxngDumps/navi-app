import * as Location from 'expo-location';

/** Normalize any MAC string (with/without colons/dashes, any case) to lowercase `aa:bb:cc:dd:ee:ff`, or null if invalid. */
export function normalizeMac(raw: string): string | null {
  const hex = raw.trim().replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  if (hex.length !== 12) return null;
  return hex.match(/.{2}/g)!.join(':');
}

/**
 * Parse a Navi Beacon QR code payload.
 * Supports `M1=AA:BB:CC:DD:EE:FF`, `M1=AABBCCDDEEFF`, query/semicolon lists containing `M1=...`, or a raw MAC.
 */
export function parseBeaconQr(raw: string): string | null {
  const text = raw.trim();
  const m1 = text.match(/(?:^|[?;&,\s])M1\s*=\s*([0-9a-fA-F:\-]{12,17})/i);
  if (m1?.[1]) return normalizeMac(m1[1]);
  return normalizeMac(text);
}

export type PhoneCoords = { lat: number; lon: number; accuracy: number | null };

/** Request foreground location permission and return the phone's current GPS coordinates. */
export async function fetchPhoneCoords(): Promise<{ ok: true; coords: PhoneCoords } | { ok: false; reason: 'denied' | 'failed' }> {
  try {
    const existing = await Location.getForegroundPermissionsAsync();
    const granted = existing.granted ? existing : await Location.requestForegroundPermissionsAsync();
    if (!granted.granted) return { ok: false, reason: 'denied' };
    let pos: Location.LocationObject | null = null;
    try {
      pos = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 6000)),
      ]);
    } catch {
      pos = null;
    }
    if (!pos) {
      pos = await Location.getLastKnownPositionAsync({ maxAge: 300_000 }).catch(() => null);
    }
    if (!pos) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      coords: {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lon: Number(pos.coords.longitude.toFixed(6)),
        accuracy: pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : null,
      },
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export function formatCoords(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

type BleAdvertLike = {
  manufacturerData?: Record<string, { bytes?: readonly number[] } | undefined> | null;
  manufacturerRawData?: { bytes?: readonly number[] } | null;
};

/**
 * Match a Navi Beacon BLE advertisement (Manufacturer Company ID `0xBEAC`) and extract its hardware MAC.
 * Payload bytes 2..7 store the 6-byte MAC in little-endian order (e.g. `09 00 5A 81 A0 9E 77 E9 ...` -> `e9:77:9e:a0:81:5a`).
 * Returns `null` if the peripheral is not a Navi Beacon.
 */
export function parseNaviBeaconAdvert(
  advertising: BleAdvertLike | null | undefined,
  fallbackId?: string,
): { mac: string | null } | null {
  if (!advertising) return null;
  let payload: readonly number[] | null = null;

  const mfgMap = advertising.manufacturerData;
  if (mfgMap && typeof mfgMap === 'object') {
    for (const [key, entry] of Object.entries(mfgMap)) {
      if (key.toLowerCase() === 'beac' && Array.isArray(entry?.bytes)) {
        payload = entry.bytes;
        break;
      }
    }
  }

  if (!payload) {
    const raw = advertising.manufacturerRawData?.bytes;
    // Little-endian company ID 0xBEAC -> [0xAC, 0xBE]
    if (Array.isArray(raw) && raw.length >= 2 && raw[0] === 0xac && raw[1] === 0xbe) {
      payload = raw.slice(2);
    }
  }

  if (!payload) return null;

  if (payload.length >= 8) {
    const macBytes = payload.slice(2, 8).reverse();
    const hex = macBytes.map(b => (b & 0xff).toString(16).padStart(2, '0')).join(':');
    const parsed = normalizeMac(hex);
    if (parsed) return { mac: parsed };
  }

  return { mac: fallbackId ? normalizeMac(fallbackId) : null };
}
