// Who is signed in and what the server lets them do (ANDROID_SERVER_UPDATE §3–4). `/api/session` carries only the
// role and company, so permissions are derived from those; the server stays the authority and answers 403 otherwise.

export type Role = 'admin' | 'operator' | 'manager' | 'observer';

export type Account = {
  /** Stable login name. Incident owners and audit actors use this, never the display name. */
  user: string;
  name: string;
  role: Role;
  /** The account's own company; null for platform accounts. Not the company currently being viewed. */
  companyId: number | null;
  /** `session` = individual cookie login; `basic` = the legacy platform-owner Basic login. */
  via: 'session' | 'basic';
  /** Demo and fake builds only: a sample account for one role, so the app can be seen as that role would see it. */
  demo?: true;
};

export const parseRole = (r: string | null | undefined): Role =>
  r === 'admin' || r === 'operator' || r === 'manager' ? r : 'observer'; // unknown → least privilege

/** Observers are read only; everything else may write inside their scope. */
export const canWrite = (a: Account | null): boolean => !!a && a.role !== 'observer';

/**
 * Changing device settings (contacts, alarms, volume and so on). Admins and team leads (manager) may; an operator
 * handles incidents but does not. The server lets an operator write, so this is a guard in the app (docs/SERVER_REQUESTS_PLATFORM_HSE.md, S33).
 */
export const canConfigure = (a: Account | null): boolean => !!a && (a.role === 'admin' || a.role === 'manager');

/** admin/operator without a company see every company and may pick one with X-Company. */
export const isPlatform = (a: Account | null): boolean => !!a && (a.role === 'admin' || a.role === 'operator') && a.companyId === null;

/** Organisation controls (teams, users) are shown to admins, as on the website; the server does not enforce it for teams. */
export const isAdmin = (a: Account | null): boolean => !!a && a.role === 'admin';

/** Company IDs are numeric, but accept what a stored value or JSON may hand us. */
export const toCompanyId = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
};
