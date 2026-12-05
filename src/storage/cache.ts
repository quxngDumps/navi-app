// Encrypted on-device cache for anything derived from the wearer's location: the persisted query cache (instant
// start, offline display) and reverse-geocoded addresses. The MMKV encryption key lives in SecureStore.
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createMMKV } from 'react-native-mmkv';

import type { KV } from './kv';

const KEY_NAME = 'cache.key.v1';
let store: KV | null = null;
let raw: ReturnType<typeof createMMKV> | null = null;
let opening: Promise<KV> | null = null;

const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

/** Opens the encrypted cache (creating its key on first use). Safe to call more than once. */
export function openCache(): Promise<KV> {
  // Two callers racing past the null check would each create a key (the second overwriting the first's), leaving the
  // data written through the first unreadable. They share one attempt instead.
  opening ??= open().finally(() => { opening = null; });
  return opening;
}

async function open(): Promise<KV> {
  if (store) return store;
  let key = await SecureStore.getItemAsync(KEY_NAME);
  if (!key) {
    key = hex(Crypto.getRandomBytes(8)); // 16 characters = MMKV's AES-128 key length
    await SecureStore.setItemAsync(KEY_NAME, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  }
  const m = createMMKV({ id: 'cache', encryptionKey: key });
  raw = m;
  store = {
    getString: k => m.getString(k),
    set: (k, v) => m.set(k, v),
    remove: k => {
      m.remove(k);
    },
    clearAll: () => m.clearAll(),
  };
  return store;
}

/** The cache if it is already open (null before openCache resolved). */
export const cacheIfOpen = (): KV | null => store;

export function clearCache() {
  if (raw) raw.clearAll();
  // Cleared while still opening: clear again once it is open, so nothing written by the opener's first user survives.
  else if (opening) void opening.then(() => raw?.clearAll()).catch(() => undefined);
}
