// Rebuilds the API client from stored state, without React. Used at app start and by the background alert check.
import Constants from 'expo-constants';

import { toCompanyId, type Account } from '@/api/account';
import { HttpApi, normalizeServer, type ApiClient, type HttpHooks } from '@/api/client';
import { demoRole } from '@/api/fake/demoAccounts';
import { FakeApi } from '@/api/fake/fakeApi';
import { isSafetyVariant } from '@/config/variant';
import { clearAccount, clearCredentials, loadAccount, loadCredentials } from '@/storage/credentials';
import { PREF, prefsStore } from '@/storage/kv';

export type Mode = 'real' | 'demo' | 'fake';

export const isFakeVariant = () => {
  const v = Constants.expoConfig?.extra?.variant;
  return v === 'fake' || v === 'safety-fake' || v === 'smart-fake';
};
/** The API server, set by DEFAULT_SERVER in .env (or a CI secret) through app.config extra. */
export const defaultServer = (): string => Constants.expoConfig?.extra?.defaultServer ?? '';

/** Company being viewed by a platform account (X-Company); null = all companies. */
export const storedViewCompany = (): number | null => toCompanyId(prefsStore().getString(PREF.viewCompany));

/**
 * A fake API acting as the sample account chosen last (Settings > Demo account). Returns the account to sign in with, or
 * null for the long-standing demo account, which the session loads itself and the app treats as it always did.
 */
export function newFakeSession(): { api: FakeApi; account: Account | null } {
  const api = new FakeApi();
  const role = demoRole(prefsStore().getString(PREF.demoRole));
  if (!role) return { api, account: null };
  api.setDemoRole(role);
  return { api, account: role.account.demo ? role.account : null };
}

export type Restored = { api: ApiClient; mode: Mode; server: string | null; account?: Account | null };

/** The API client for the stored session, or null when signed out. `account` is what was signed in; re-check it with `api.session()`. */
export async function restoreApi(hooks: Omit<HttpHooks, 'company'> = {}): Promise<Restored | null> {
  if (isFakeVariant()) return { ...newFakeSession(), mode: 'fake', server: null };
  if (prefsStore().getString(PREF.mode) === 'demo') return { ...newFakeSession(), mode: 'demo', server: null };
  const company = storedViewCompany();
  // Navi Safety has no user-editable server: drop any stored session from a retired default host on upgrade.
  const staleSafetyServer = (server: string) => isSafetyVariant() && normalizeServer(server) !== normalizeServer(defaultServer());
  // The legacy owner login (Basic) takes precedence; it never coexists with a session account.
  const creds = await loadCredentials();
  if (creds) {
    if (staleSafetyServer(creds.server)) {
      await clearCredentials();
    } else {
      const account: Account = { user: creds.username, name: creds.username, role: 'admin', companyId: null, via: 'basic' };
      return { api: new HttpApi(creds, fetch, { ...hooks, company }), mode: 'real', server: creds.server, account };
    }
  }
  const stored = await loadAccount();
  if (!stored) return null;
  if (staleSafetyServer(stored.server)) {
    await clearAccount();
    return null;
  }
  return { api: new HttpApi({ server: stored.server }, fetch, { ...hooks, company }), mode: 'real', server: stored.server, account: stored.account };
}
