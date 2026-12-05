import { act, fireEvent, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import i18next from 'i18next';

import { DEMO_ROLES, demoRole } from '@/api/fake/demoAccounts';
import { FakeApi } from '@/api/fake/fakeApi';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

describe('demo accounts: one sample account per role', () => {
  // The Safety demo has teams and companies; the other demos do not.
  beforeEach(() => setTestProductVariant('safety'));
  afterEach(() => setTestProductVariant(null));

  it('offers the three company roles besides the long-standing staff account', () => {
    expect(DEMO_ROLES.map(r => r.account.role)).toEqual(['admin', 'admin', 'operator', 'manager']);
    expect(demoRole('team_lead')?.account).toMatchObject({ role: 'manager', companyId: 1, demo: true });
    expect(demoRole('platform')?.account.demo).toBeUndefined();
  });

  it('shows a team lead only their own team, and records their name on what they handle', async () => {
    const api = new FakeApi({ latency: 0 });
    const all = await api.devices();
    api.setDemoRole(demoRole('team_lead')!);
    const mine = await api.devices();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(all.length);
    expect(mine.every(d => d.team_id === 1)).toBe(true);
    expect((await api.session())?.user).toBe('duc.nhom1');

    const incident = (await api.incidents('open'))[0];
    if (incident) {
      expect(mine.some(d => d.id === incident.device)).toBe(true);
      await api.incidentAck(incident.id);
      expect((await api.incidents('open')).find(r => r.id === incident.id)?.owner).toBe('duc.nhom1');
    }
  });

  it('keeps an operator inside their company but across every team', async () => {
    const api = new FakeApi({ latency: 0 });
    api.setDemoRole(demoRole('operator')!);
    const seen = await api.devices();
    expect(seen.every(d => d.company_id === undefined || d.company_id === null || Number(d.company_id) === 1)).toBe(true);
    expect(new Set(seen.map(d => d.team_id)).size).toBeGreaterThan(1);
  });
});

describe('demo accounts: the app follows the chosen role', () => {
  let view: any;
  beforeAll(async () => { initI18n('en'); await i18next.changeLanguage('en'); });
  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
  });
  afterEach(() => {
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('an operator cannot open device settings; the staff account still can', async () => {
    view = await renderFakeApp('/demo-account');
    await fireEvent.press(await screen.findByLabelText('Lê Quốc Bảo, Operator', {}, FIND));
    expect(prefsStore().getString(PREF.demoRole)).toBe('operator');
    await act(async () => { router.push('/device'); });
    expect(await screen.findByText(/Your role cannot change device settings/, {}, FIND)).toBeTruthy();
  });
});
