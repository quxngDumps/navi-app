// "Gần <place>": reverse geocoding with MapTiler (same key as the map tiles), cached by coordinates rounded to 4
// decimals (~10 m) and language in the encrypted cache. When the server provides `position.address` (S3), that wins.
import Constants from 'expo-constants';

import type { Position } from '@/api/schemas';
import type { Lang } from '@/i18n';
import { cacheIfOpen } from '@/storage/cache';
import { PREF, prefsStore } from '@/storage/kv';

export const maptilerKey = (): string => Constants.expoConfig?.extra?.maptilerKey ?? '';
export const vietmapTileKey = (): string => Constants.expoConfig?.extra?.vietmapTileKey ?? '';
export const vietmapApiKey = (): string => Constants.expoConfig?.extra?.vietmapApiKey ?? '';
export const goongMapKey = (): string => Constants.expoConfig?.extra?.goongMapKey ?? '';
export const goongApiKey = (): string => Constants.expoConfig?.extra?.goongApiKey ?? '';

export const placeKey = (lat: number, lon: number, lang: Lang) => `geo:${lang}:${lat.toFixed(4)},${lon.toFixed(4)}`;

/** First three comma-separated parts, as the web view does. */
export const shortPlace = (name: string) =>
  name
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');

/** S3: `address` may be a string or {vi, en}. */
export function serverAddress(p: Pick<Position, 'address'>, lang: Lang): string | null {
  const a = p.address;
  if (!a) return null;
  if (typeof a === 'string') return a || null;
  return a[lang] ?? a.vi ?? a.en ?? null;
}

// One request at a time, a little apart, so a long history list does not burst the API.
let chain: Promise<unknown> = Promise.resolve();
const GAP_MS = 250;

async function reverseVietmap(lat: number, lon: number, key: string, signal: AbortSignal, fetchImpl: typeof fetch): Promise<string | null> {
  const url =
    `https://maps.vietmap.vn/api/reverse/v4?apikey=${encodeURIComponent(key)}` +
    `&lat=${lat.toFixed(5)}&lng=${lon.toFixed(5)}&display_type=1`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) return null;
  const rows = (await res.json()) as { name?: string; address?: string; display?: string }[];
  const first = Array.isArray(rows) ? rows[0] : undefined;
  if (!first) return null;
  const joined = [first.name, first.address].filter(Boolean).join(', ');
  return joined || first.display || null;
}

async function reverseGoong(lat: number, lon: number, key: string, signal: AbortSignal, fetchImpl: typeof fetch): Promise<string | null> {
  const url =
    `https://rsapi.goong.io/v2/geocode?latlng=${lat.toFixed(5)},${lon.toFixed(5)}` +
    `&api_key=${encodeURIComponent(key)}`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) return null;
  const body = (await res.json()) as { results?: { formatted_address?: string }[] };
  return body.results?.[0]?.formatted_address ?? null;
}

async function reverseMaptiler(lat: number, lon: number, lang: Lang, key: string, signal: AbortSignal, fetchImpl: typeof fetch): Promise<string | null> {
  const url =
    `https://api.maptiler.com/geocoding/${lon.toFixed(5)},${lat.toFixed(5)}.json` +
    `?key=${encodeURIComponent(key)}&language=${lang}&limit=1`;
  const res = await fetchImpl(url, { signal });
  if (!res.ok) return null;
  const j = (await res.json()) as { features?: { place_name?: string; place_name_vi?: string }[] };
  const f = j.features?.[0];
  return f ? (lang === 'vi' ? f.place_name_vi ?? f.place_name : f.place_name) ?? null : null;
}

export function reverseGeocode(lat: number, lon: number, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const vmKey = vietmapApiKey();
  const gKey = goongApiKey();
  const mtKey = maptilerKey();
  if (!vmKey && !gKey && !mtKey) return Promise.resolve(null);
  const cache = cacheIfOpen();
  const ck = placeKey(lat, lon, lang);
  const hit = cache?.getString(ck);
  if (hit !== undefined) return Promise.resolve(hit || null);

  const job = chain.then(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const preferGoong = prefsStore().getString(PREF.mapProvider) === 'goong';
      let name: string | null = null;
      if (preferGoong) {
        if (gKey) name = await reverseGoong(lat, lon, gKey, controller.signal, fetchImpl);
        if (!name && vmKey) name = await reverseVietmap(lat, lon, vmKey, controller.signal, fetchImpl);
      } else {
        if (vmKey) name = await reverseVietmap(lat, lon, vmKey, controller.signal, fetchImpl);
        if (!name && gKey) name = await reverseGoong(lat, lon, gKey, controller.signal, fetchImpl);
      }
      if (!name && mtKey) name = await reverseMaptiler(lat, lon, lang, mtKey, controller.signal, fetchImpl);
      const short = name ? shortPlace(name) : null;
      if (short !== null) cache?.set(ck, short);
      return short;
    } catch {
      return null; // not cached: try again next time
    } finally {
      clearTimeout(timer);
      await new Promise(r => setTimeout(r, GAP_MS));
    }
  });
  chain = job.catch(() => undefined);
  return job;
}
