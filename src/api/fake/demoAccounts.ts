// Sample accounts for demo and fake builds: one per role, so each role's app can be seen as that role would see it.
// "platform" is the account the demo has always used (NaviCare staff, every company); the other three belong to
// Demo Company A. A team lead only sees their assigned team, as on the server.
import type { Account } from '../account';
import { DEMO_SUPERVISOR } from './fakeIncidents';

export type DemoRoleKey = 'platform' | 'admin' | 'operator' | 'team_lead';

export type DemoRole = {
  key: DemoRoleKey;
  account: Account;
  /** Which company's workers the account sees; null = every company. */
  companyId: number | null;
  /** Which teams the account sees; null = every team of its company. */
  teamIds: number[] | null;
};

export const DEMO_ROLES: DemoRole[] = [
  // The long-standing demo account. It has no `demo` flag, so the app treats it exactly as it always did.
  { key: 'platform', account: { user: DEMO_SUPERVISOR, name: 'Demo', role: 'admin', companyId: null, via: 'session' }, companyId: null, teamIds: null },
  { key: 'admin', account: { user: 'ha.quantri', name: 'Trần Thu Hà', role: 'admin', companyId: 1, via: 'session', demo: true }, companyId: 1, teamIds: null },
  { key: 'operator', account: { user: 'bao.dieuhanh', name: 'Lê Quốc Bảo', role: 'operator', companyId: 1, via: 'session', demo: true }, companyId: 1, teamIds: null },
  { key: 'team_lead', account: { user: 'duc.nhom1', name: 'Phạm Minh Đức', role: 'manager', companyId: 1, via: 'session', demo: true }, companyId: 1, teamIds: [1] },
];

export const demoRole = (key: string | null | undefined): DemoRole | null => DEMO_ROLES.find(r => r.key === key) ?? null;
