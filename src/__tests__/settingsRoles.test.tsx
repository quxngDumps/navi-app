// Navi Safety roles: Quản trị viên (admin) and Trưởng nhóm (manager) change device settings; Điều hành viên (operator) handles
// incidents but does not. The server lets an operator write, so the app hides the settings (docs/SERVER_REQUESTS_PLATFORM_HSE.md, S33).
import i18next from 'i18next';
import { screen } from 'expo-router/testing-library';

import { canConfigure, type Account, type Role } from '@/api/account';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';
import { DEMO_IDS } from '@/api/fake/fixtures';

let mockCan = true;
jest.mock('@/session/session', () => {
  const actual = jest.requireActual('@/session/session');
  return { ...actual, useAccount: () => ({ ...actual.useAccount(), canConfigure: mockCan }) };
});

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };
const account = (role: Role): Account => ({ user: 'u', name: 'U', role, companyId: 1, via: 'session' });

describe('who may change device settings', () => {
  it('admins and team leads may, operators and read-only accounts may not', () => {
    expect(canConfigure(account('admin'))).toBe(true);
    expect(canConfigure(account('manager'))).toBe(true);
    expect(canConfigure(account('operator'))).toBe(false);
    expect(canConfigure(account('observer'))).toBe(false);
    expect(canConfigure(null)).toBe(false);
  });
});

describe('Navi Safety: settings screens for an operator', () => {
  beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
    selectWatch(DEMO_IDS.grandpa);
  });
  afterEach(() => {
    mockCan = true;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('says the role cannot change settings instead of showing the device settings', async () => {
    mockCan = false;
    await renderFakeApp('/device');
    expect(await screen.findByText('Quyền của bạn không đổi được cài đặt thiết bị. Liên hệ quản trị viên hoặc trưởng nhóm.', {}, FIND)).toBeTruthy();
  });

  it('does the same for one setting opened by link', async () => {
    mockCan = false;
    await renderFakeApp('/device-setting?key=fall');
    expect(await screen.findByText('Quyền của bạn không đổi được cài đặt thiết bị. Liên hệ quản trị viên hoặc trưởng nhóm.', {}, FIND)).toBeTruthy();
  });

  it('an admin or team lead still reaches the settings', async () => {
    mockCan = true;
    await renderFakeApp('/device');
    await screen.findByText('Cài đặt thiết bị', {}, FIND);
    expect(screen.queryByText('Quyền của bạn không đổi được cài đặt thiết bị. Liên hệ quản trị viên hoặc trưởng nhóm.')).toBeNull();
  });
});
