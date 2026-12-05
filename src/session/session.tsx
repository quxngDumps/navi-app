// Who the app is talking to: the real server (stored login), the fake API (demo mode or the fake build variant),
// or nobody yet. Screens get the ApiClient from here.
import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { canConfigure as accountCanConfigure, canWrite as accountCanWrite, isAdmin, isPlatform, type Account } from '@/api/account';
import { HttpApi, type ApiClient, type Credentials } from '@/api/client';
import { ApiError, isApiError } from '@/api/errors';
import { demoRole, type DemoRoleKey } from '@/api/fake/demoAccounts';
import { FakeApi } from '@/api/fake/fakeApi';
import { clearJobs } from '@/commands/jobs';
import { isSafetyVariant } from '@/config/variant';
import { resetAutoLocate } from '@/hooks/useAutoLocate';
import { resetPromptSession } from '@/lib/deviceSetup';
import { checkServer } from '@/lib/format';
import { clearPushState, unregisterPush } from '@/push/push';
import { resetAlertState } from '@/alerts/check';
import { unregisterAlertTask } from '@/alerts/task';
import { clearProfiles } from '@/state/profiles';
import { resetSelection } from '@/state/selection';
import { clearServerIncidents } from '@/state/serverIncidents';
import { resetSetupWhere } from '@/state/setupWhere';
import { resetTeamScope } from '@/state/teamScope';
import { clearCache } from '@/storage/cache';
import { clearAccount, clearCredentials, saveAccount, saveCredentials } from '@/storage/credentials';
import { PREF, prefsStore } from '@/storage/kv';

import { setDemoPhotos } from '@/api/fake/demoPhotos';
import { setPersistAllowed } from './persistGate';
import { isFakeVariant, newFakeSession, restoreApi, storedViewCompany, type Mode } from './restore';

export { defaultServer, isFakeVariant, restoreApi, type Mode } from './restore';

export type Session =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | {
      status: 'signedIn';
      mode: Mode;
      api: ApiClient;
      server: string | null;
      /** Null in demo/fake builds before the fixed demo account loads. */
      account: Account | null;
      /** Platform accounts: the company being viewed (X-Company); null = all companies. */
      viewCompany: number | null;
    };

type SessionApi = {
  session: Session;
  signIn(server: string, username: string, password: string): Promise<void>;
  startDemo(): void;
  signOut(): Promise<void>;
  /** Re-reads the account (role changes, disabled account). Called on resume and after a permission failure. */
  refreshAccount(): Promise<void>;
  /** On a 401, runs the existing session-restore check once; signs out to the login screen if it fails. */
  recoverSession(): Promise<boolean>;
  /** Demo and fake builds: sign in as the sample account of another role. Clears every cache so the lists reload for it. */
  setDemoAccount(key: DemoRoleKey): Promise<void>;
  /** Platform accounts: switch the company view. Clears every cache so nothing from the previous scope remains. */
  setViewCompany(id: number | null): Promise<void>;
};

const Ctx = createContext<SessionApi | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  const queryClient = useQueryClient();
  const current = useRef(session);
  useEffect(() => {
    current.current = session;
  }, [session]);

  const signedOutState = useCallback(
    (): Session =>
      isFakeVariant()
        ? { status: 'signedIn', mode: 'fake', ...newFakeSession(), server: null, viewCompany: null }
        : { status: 'signedOut' },
    [],
  );

  // Sync storage/photo gates before React mounts the signed-in tree so first-render hooks/memos see the right mode.
  const applySession = useCallback((next: Session) => {
    setPersistAllowed(next.status === 'signedIn' && next.mode === 'real');
    setDemoPhotos(next.status === 'signedIn' && next.mode !== 'real');
    setSession(next);
  }, []);

  // Every change of who is signed in, or which company is viewed, takes a new generation. A slow answer to an earlier
  // session (a late 401, a stale account refresh, a startup check) is then ignored instead of overwriting or signing
  // out the session that replaced it.
  const generation = useRef(0);
  const nextGeneration = () => ++generation.current;
  const companySwitch = useRef(0);

  // Nothing of the previous scope may remain: in-flight requests are cancelled first so they cannot refill what is cleared.
  const resetScope = useCallback(async (opts: { account: boolean }) => {
    await queryClient.cancelQueries();
    queryClient.clear();
    clearCache();
    clearServerIncidents();
    clearJobs();
    resetSelection();
    resetTeamScope();
    resetSetupWhere();
    resetAutoLocate();
    const kv = prefsStore();
    resetAlertState(kv);
    kv.remove(PREF.recentHandovers);
    if (opts.account) {
      clearProfiles();
      clearPushState();
      resetPromptSession();
      kv.remove(PREF.viewCompany);
      // The background check belongs to the account that registered it.
      await unregisterAlertTask().catch(() => undefined);
    }
  }, [queryClient]);

  // A protected call answered 401: try the existing session-restore check (`GET /api/session`) once per session
  // generation. If it fails (or a second 401 arrives), drop local state and send the user to the login screen.
  const expiring = useRef(false);
  const recoveryPromise = useRef<Promise<boolean> | null>(null);
  const recoveredGen = useRef<number | null>(null);

  const expireNow = useCallback(async (expectedGen: number) => {
    if (expiring.current || generation.current !== expectedGen) return;
    expiring.current = true;
    const mine = nextGeneration();
    try {
      await Promise.all([clearCredentials(), clearAccount()]);
      await resetScope({ account: true });
      if (generation.current === mine) applySession(signedOutState());
    } finally {
      expiring.current = false;
    }
  }, [applySession, resetScope, signedOutState]);

  const applyAccount = useCallback((account: Account) => {
    const s = current.current;
    // A platform admin demoted while viewing one company must not keep sending X-Company for it.
    const demoted = s.status === 'signedIn' && s.viewCompany !== null && !isPlatform(account);
    if (demoted) {
      s.api.setViewCompany(null);
      prefsStore().remove(PREF.viewCompany);
      queryClient.clear();
      clearServerIncidents();
      resetSelection();
      resetTeamScope();
    }
    setSession(prev => (prev.status === 'signedIn' ? { ...prev, account, viewCompany: demoted ? null : prev.viewCompany } : prev));
    if (account.via === 'session') {
      const server = s.status === 'signedIn' ? s.server : null;
      if (server) void saveAccount({ server, account });
    }
  }, [queryClient]);

  const recoverSession = useCallback(async (): Promise<boolean> => {
    const s = current.current;
    if (s.status !== 'signedIn') return false;
    if (recoveryPromise.current) return recoveryPromise.current;
    const born = generation.current;
    // Already attempted once in this session generation: go straight to sign-in instead of looping.
    if (recoveredGen.current === born) {
      await expireNow(born);
      return false;
    }
    recoveredGen.current = born;
    const work = (async () => {
      try {
        const account = await s.api.session();
        if (born !== generation.current) return false;
        if (account) {
          applyAccount(account);
          return true;
        }
      } catch {
        // Restore failed: fall through to sign-out below.
      }
      if (born === generation.current) await expireNow(born);
      return false;
    })();
    recoveryPromise.current = work;
    try {
      return await work;
    } finally {
      if (recoveryPromise.current === work) recoveryPromise.current = null;
    }
  }, [applyAccount, expireNow]);

  const onUnauthorized = useCallback(() => {
    const s = current.current;
    if (s.status !== 'signedIn' || s.mode !== 'real') return;
    void recoverSession();
  }, [recoverSession]);

  // An API client only reports a 401 for the session that created it.
  const unauthorizedHook = useCallback(() => {
    const born = generation.current;
    return () => { if (born === generation.current) onUnauthorized(); };
  }, [onUnauthorized]);

  const refreshAccount = useCallback(async () => {
    const s = current.current;
    if (s.status !== 'signedIn') return;
    const born = generation.current;
    try {
      const account = await s.api.session();
      if (born !== generation.current) return;
      if (account) applyAccount(account);
      else if (s.mode === 'real') onUnauthorized();
    } catch (e) {
      // Offline or busy: keep what we have. Only a definite "signed out" answer ends the session.
      if (born === generation.current && isApiError(e) && e.kind === 'auth') onUnauthorized();
    }
  }, [applyAccount, onUnauthorized]);

  // A 403 (read_only, admins_only, team_not_allowed, ...) usually means the role or the teams changed on the server. Re-read the
  // account, at most once every 15 s so a burst of refused calls costs one request. Same generation rule as the 401 hook.
  const lastForbiddenCheck = useRef(0);
  const forbiddenHook = useCallback(() => {
    const born = generation.current;
    return () => {
      if (born !== generation.current) return;
      const s = current.current;
      if (s.status !== 'signedIn' || s.mode !== 'real') return;
      const now = Date.now();
      if (now - lastForbiddenCheck.current < 15_000) return;
      lastForbiddenCheck.current = now;
      void refreshAccount();
    };
  }, [refreshAccount]);

  useEffect(() => {
    let alive = true;
    const born = generation.current;
    const current_ = () => alive && born === generation.current;
    restoreApi({ onUnauthorized: unauthorizedHook(), onForbidden: forbiddenHook() })
      .then(r => {
        if (!current_()) return;
        applySession(r ? { status: 'signedIn', mode: r.mode, api: r.api, server: r.server, account: r.account ?? null, viewCompany: storedViewCompany() } : { status: 'signedOut' });
        if (r) void r.api.session().then(a => { if (current_() && a) applyAccount(a); else if (current_() && !a && r.mode === 'real') onUnauthorized(); }).catch(e => { if (current_() && isApiError(e) && e.kind === 'auth') onUnauthorized(); });
      })
      .catch(() => current_() && applySession({ status: 'signedOut' }));
    return () => {
      alive = false;
    };
  }, [unauthorizedHook, forbiddenHook, onUnauthorized, applyAccount, applySession]);

  // Only a real account's data goes into the on-device cache.
  useEffect(() => {
    setPersistAllowed(session.status === 'signedIn' && session.mode === 'real');
    setDemoPhotos(session.status === 'signedIn' && session.mode !== 'real');
  }, [session]);

  // Role changes are read from the server on every request; refresh the account whenever the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') void refreshAccount();
    });
    return () => sub.remove();
  }, [refreshAccount]);

  const signIn = useCallback(async (server: string, username: string, password: string) => {
    const s = checkServer(server);
    if (!s.ok) throw new ApiError('http', s.error, null);
    const user = username.trim();
    const mine = nextGeneration();
    let api: HttpApi = new HttpApi({ server: s.url }, fetch, { onUnauthorized: unauthorizedHook(), onForbidden: forbiddenHook() });
    let account: Account;
    let basic: Credentials | null = null;
    try {
      account = await api.login(user, password, true);
    } catch (e) {
      // Individual accounts only log in with a session. The platform owner may still be Basic-only, and an older
      // server without the session login answers 404 instead of 401.
      const noSessionLogin = isApiError(e) && (e.kind === 'auth' || (e.kind === 'http' && e.status === 404));
      if (!noSessionLogin) throw e;
      const creds: Credentials = { server: s.url, username: user, password };
      await new HttpApi(creds).devices(); // verifies the owner login; throws ApiError('auth') on 401
      basic = creds;
      api = new HttpApi(creds, fetch, { onUnauthorized: unauthorizedHook(), onForbidden: forbiddenHook() });
      account = { user, name: user, role: 'admin', companyId: null, via: 'basic' };
    }
    if (generation.current !== mine) return; // another sign-in or sign-out overtook this one
    if (basic) {
      await saveCredentials(basic);
      await clearAccount();
    } else {
      await saveAccount({ server: s.url, account });
      await clearCredentials();
    }
    await resetScope({ account: true }); // another account must never see the previous one's data
    prefsStore().set(PREF.mode, 'real');
    prefsStore().set(PREF.server, s.url);
    if (generation.current !== mine) return;
    applySession({ status: 'signedIn', mode: 'real', api, server: s.url, account, viewCompany: null });
  }, [applySession, resetScope, unauthorizedHook, forbiddenHook]);

  const startDemo = useCallback(() => {
    const mine = nextGeneration();
    void (async () => {
      await resetScope({ account: true }); // the demo must not inherit a real company's data, nor leave its own behind
      if (generation.current !== mine) return;
      prefsStore().set(PREF.mode, 'demo');
      const { api, account } = newFakeSession();
      applySession({ status: 'signedIn', mode: 'demo', api, server: null, account, viewCompany: null });
      // The demo supervisor is a real account in the app's eyes, so "mine" and "someone else's" read the same as live.
      void api.session().then(a => { if (a && generation.current === mine) applyAccount(a); }).catch(() => undefined);
    })();
  }, [resetScope, applyAccount, applySession]);

  const setDemoAccount = useCallback(async (key: DemoRoleKey) => {
    const s = current.current;
    const role = demoRole(key);
    if (s.status !== 'signedIn' || s.mode === 'real' || !(s.api instanceof FakeApi) || !role) return;
    const mine = nextGeneration();
    s.api.setDemoRole(role);
    prefsStore().set(PREF.demoRole, role.key);
    await resetScope({ account: false });
    if (generation.current !== mine) return;
    setSession(prev => (prev.status === 'signedIn' ? { ...prev, account: role.account.demo ? role.account : null } : prev));
    // The long-standing demo account is loaded the way a fresh demo loads it.
    if (!role.account.demo) void s.api.session().then(a => { if (a && generation.current === mine) applyAccount(a); }).catch(() => undefined);
  }, [resetScope, applyAccount]);

  const signOut = useCallback(async () => {
    // Push registration goes first, while the session is still valid (§9). Then the server session, credentials,
    // cached data, seen-alert state and running jobs; the language choice stays.
    await unregisterPush();
    const mine = nextGeneration();
    const s = current.current;
    if (s.status === 'signedIn' && s.mode === 'real') await s.api.logout().catch(() => undefined);
    await Promise.all([clearCredentials(), clearAccount()]);
    await resetScope({ account: true });
    await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
    const store = prefsStore();
    const lang = store.getString(PREF.lang);
    const server = store.getString(PREF.server);
    store.clearAll();
    if (lang) store.set(PREF.lang, lang);
    if (server) store.set(PREF.server, server);
    if (generation.current === mine) applySession(signedOutState());
  }, [applySession, resetScope, signedOutState]);

  const setViewCompany = useCallback(async (id: number | null) => {
    const s = current.current;
    if (s.status !== 'signedIn' || !isPlatform(s.account) || s.viewCompany === id) return;
    // The API client stays the same across a company switch, so this must not take a new session generation (that would
    // silence its 401s); a separate sequence only drops a switch that a newer switch or a sign-out overtook.
    const mine = ++companySwitch.current;
    const born = generation.current;
    s.api.setViewCompany(id);
    await resetScope({ account: false });
    if (mine !== companySwitch.current || born !== generation.current) return;
    if (id === null) prefsStore().remove(PREF.viewCompany);
    else prefsStore().set(PREF.viewCompany, String(id));
    setSession(prev => (prev.status === 'signedIn' ? { ...prev, viewCompany: id } : prev));
  }, [resetScope]);

  const value = useMemo(
    () => ({ session, signIn, startDemo, setDemoAccount, signOut, refreshAccount, recoverSession, setViewCompany }),
    [session, signIn, startDemo, setDemoAccount, signOut, refreshAccount, recoverSession, setViewCompany],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** True while talking to the owner's real server (not the demo or fake data). */
export function useIsRealServer(): boolean {
  const { session } = useSession();
  return session.status === 'signedIn' && session.mode === 'real';
}

/** The API client of a signed-in session (use only under the signed-in routes). */
export function useApi(): ApiClient {
  const { session } = useSession();
  if (session.status !== 'signedIn') throw new Error('useApi without a session');
  return session.api;
}

/** What the signed-in account may do. Demo/fake builds are fully writable. */
export function useAccount() {
  const { session } = useSession();
  if (session.status !== 'signedIn') return { account: null, canWrite: false, canConfigure: false, platform: false, canSetupDevices: false, canAssignWearers: false, viewCompany: null as number | null };
  const account = session.account;
  // Demo and fake builds act as a platform administrator, unless a sample account of a role was chosen: then the role's rules apply.
  const byRole = session.mode === 'real' || !!account?.demo;
  return {
    account,
    canWrite: byRole ? accountCanWrite(account) : true,
    /** Navi Safety: only admins and team leads change device settings. Other apps and demo builds are not restricted by role. */
    canConfigure: byRole && isSafetyVariant() ? accountCanConfigure(account) : byRole ? accountCanWrite(account) : true,
    platform: byRole ? isPlatform(account) : false,
    /** The wizard for new devices: a platform admin on the all-companies view (the server answers 403 to anyone else). Demo and fake builds act as one. */
    canSetupDevices: byRole ? isPlatform(account) && isAdmin(account) && session.viewCompany === null : true,
    /**
     * Stage 2, "Gán người đeo": anyone who can write for a company (admin, operator, team lead; never an observer). A platform
     * account only while it views one company, as on the website. Demo and fake builds without a chosen role act as staff.
     */
    canAssignWearers: byRole ? accountCanWrite(account) && (!isPlatform(account) || session.viewCompany !== null) : true,
    viewCompany: session.viewCompany,
  };
}
