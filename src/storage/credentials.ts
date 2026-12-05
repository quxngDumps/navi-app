// The dashboard login, kept only in the Android Keystore / iOS Keychain. Never log it.
import * as SecureStore from 'expo-secure-store';

import { parseRole, type Account } from '@/api/account';
import type { Credentials } from '@/api/client';

const KEY = 'credentials.v1';

export async function loadCredentials(): Promise<Credentials | null> {
  const s = await SecureStore.getItemAsync(KEY);
  if (!s) return null;
  try {
    const c = JSON.parse(s) as Partial<Credentials>;
    if (typeof c.server === 'string' && typeof c.username === 'string' && typeof c.password === 'string') {
      return { server: c.server, username: c.username, password: c.password };
    }
  } catch {
    // fall through: unreadable entry is treated as signed out
  }
  return null;
}

export async function saveCredentials(c: Credentials): Promise<void> {
  // Readable by the background alert check, which may run while the phone is locked.
  await SecureStore.setItemAsync(KEY, JSON.stringify(c), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

export async function clearCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}

// Individual accounts have no password on the phone: the server session lives in the platform cookie jar, and only
// who it belongs to (no secret) is kept here so the app can start signed in while it re-checks /api/session.
const ACCOUNT_KEY = 'account.v1';
export type StoredAccount = { server: string; account: Account };

export async function loadAccount(): Promise<StoredAccount | null> {
  const s = await SecureStore.getItemAsync(ACCOUNT_KEY);
  if (!s) return null;
  try {
    const c = JSON.parse(s) as { server?: unknown; account?: Partial<Account> };
    const a = c.account;
    if (typeof c.server === 'string' && a && typeof a.user === 'string' && typeof a.name === 'string' && typeof a.role === 'string') {
      return {
        server: c.server,
        account: { user: a.user, name: a.name, role: parseRole(a.role), companyId: typeof a.companyId === 'number' ? a.companyId : null, via: 'session' },
      };
    }
  } catch {
    // unreadable entry = signed out
  }
  return null;
}

export async function saveAccount(c: StoredAccount): Promise<void> {
  await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(c), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

export async function clearAccount(): Promise<void> {
  await SecureStore.deleteItemAsync(ACCOUNT_KEY);
}
