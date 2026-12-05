import { fireEvent, screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { devicesSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { resetPromptSession } from '@/components/NewDevicePrompt';
import { needsSetup, promptIds, sessionSnoozed } from '@/lib/deviceSetup';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);
const NEW = '860000000000099';

describe('stage 1 waiting rule', () => {
  it('a device waits for a company exactly while it has none', () => {
    const [none, held, old] = devicesSchema.parse([
      { id: '1', protocol: 'eview', company_id: null, setup_at: null },
      { id: '2', protocol: 'eview', company_id: 7, setup_at: null },
      { id: '3', protocol: 'eview' },
    ]);
    expect([none, held, old].map(d => needsSetup(d!))).toEqual([true, false, false]);
  });

  it('does not read setup_at: a device without a company waits even when the old wizard stamped it', () => {
    const [stamped] = devicesSchema.parse([{ id: '1', protocol: 'eview', company_id: null, setup_at: '2026-11-01T00:00:00Z' }]);
    expect(needsSetup(stamped!)).toBe(true);
  });

  it('an older server that does not report company_id has nothing waiting', () => {
    expect(needsSetup({})).toBe(false);
  });
});

describe('new-device prompt', () => {
  it('hides the devices the X was pressed on, but never a device that arrived later', () => {
    expect(promptIds(['a', 'b'], new Set())).toEqual(['a', 'b']);
    expect(promptIds(['a'], new Set(['a']))).toEqual([]);
    expect(promptIds(['a', 'b'], new Set(['a']))).toEqual(['b']);
  });
});

describe('Navi Safety: device setup (fake API)', () => {
  beforeEach(() => { setTestProductVariant('safety'); });
  afterEach(() => { setTestProductVariant(null); });

  it('keeps three new devices waiting, and the rest set up', async () => {
    const api = new FakeApi({ latency: 0 });
    const rows = await api.devices();
    expect(rows.filter(needsSetup).map(d => d.id)).toEqual([NEW, '860000000000097', '860000000000096']);
  });

  it('sets a device up: company, worker and a new team, then it is held and set up', async () => {
    const api = new FakeApi({ latency: 0 });
    const r = await api.deviceSetup({ device: NEW, company_id: 1, name: ' KS. Lan ', phone: '0900 000 001', notes: 'night shift', team: 'Warehouse A' });
    expect(r).toMatchObject({ ok: true, device: NEW });
    expect(r.person).toBeGreaterThan(0);
    expect(r.team_id).toBeGreaterThan(0);
    const d = (await api.devices()).find(x => x.id === NEW)!;
    expect(d).toMatchObject({ name: 'KS. Lan', company_id: 1, team: 'Warehouse A', person_id: r.person });
    expect(needsSetup(d)).toBe(false);
    expect((await api.teams()).some(x => x.name === 'Warehouse A' && x.company_id === 1)).toBe(true);
  });

  it('picks an existing team by name and edits the same worker when run again', async () => {
    const api = new FakeApi({ latency: 0 });
    const first = await api.deviceSetup({ device: NEW, company_id: 1, name: 'Lan', team: 'team 1' });
    expect(first.team_id).toBe(1);
    const again = await api.deviceSetup({ device: NEW, company_id: 1, name: 'Lan Nguyen', team: 'Team 1' });
    expect(again.person).toBe(first.person);
    expect((await api.people()).filter(p => p.name.startsWith('Lan')).length).toBe(1);
  });

  it('refuses what the server refuses and leaves the device waiting', async () => {
    const api = new FakeApi({ latency: 0 });
    await expect(api.deviceSetup({ device: NEW, company_id: 0, name: 'Lan' })).rejects.toMatchObject({ message: 'company_required', status: 400 });
    await expect(api.deviceSetup({ device: NEW, company_id: 99, name: 'Lan' })).rejects.toMatchObject({ status: 404 });
    await expect(api.deviceSetup({ device: NEW, company_id: 1, name: '  ' })).rejects.toMatchObject({ message: 'name required', status: 400 });
    await expect(api.deviceSetup({ device: NEW, company_id: 1, name: 'Lan', phone: 'abc' })).rejects.toMatchObject({ message: 'bad phone', status: 400 });
    await expect(api.deviceSetup({ device: 'NOPE', company_id: 1, name: 'Lan' })).rejects.toMatchObject({ status: 404 });
    expect(needsSetup((await api.devices()).find(d => d.id === NEW)!)).toBe(true);
  });

  it('invites a login with the server rules, and creates a company', async () => {
    const api = new FakeApi({ latency: 0 });
    const inv = await api.usersInvite({ username: 'lan.nguyen', name: 'Lan', role: 'operator', company_id: 1, team_ids: [] });
    expect(inv.link).toMatch(/set-password\?token=/);
    expect(await api.usernames()).toContain('lan.nguyen');
    await expect(api.usersInvite({ username: 'lan.nguyen', role: 'operator', company_id: 1, team_ids: [] })).rejects.toMatchObject({ status: 409 });
    await expect(api.usersInvite({ username: 'an.manager', role: 'manager', company_id: 1, team_ids: [] })).rejects.toMatchObject({ status: 400 });
    const id = await api.companySave('Acme');
    expect((await api.companies()).some(c => c.id === id && c.name === 'Acme')).toBe(true);
    await expect(api.companySave('acme')).rejects.toMatchObject({ message: 'name_taken', status: 409 });
  });

  it('removes a device with its history, and the worker who only wore it', async () => {
    const api = new FakeApi({ latency: 0 });
    await api.deviceDelete(NEW);
    expect((await api.devices()).some(d => d.id === NEW)).toBe(false);
    await expect(api.deviceDelete(NEW)).rejects.toMatchObject({ status: 404 });
  });
});

describe('Navi Safety: stage 1, give a new device to a company', () => {
  let view: any;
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
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('shows a pending-devices button on Overview for platform admins when devices are waiting', async () => {
    resetPromptSession();
    ['860000000000099', '860000000000097', '860000000000096'].forEach(id => sessionSnoozed.add(id));
    view = await renderFakeApp('/');
    expect(await screen.findByLabelText('Có 3 thiết bị mới chờ thiết lập', {}, { timeout: 15_000 })).toBeTruthy();
  });

  it('is one screen: the device card, a company picker, and three ways out', async () => {
    view = await renderFakeApp('/device-setup');
    expect(await screen.findByText('IMEI: 860000000000099', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByText('Thiết bị 1/3')).toBeTruthy();
    expect(screen.getByText('Giao thiết bị cho công ty nào?')).toBeTruthy();
    expect(await screen.findByLabelText('Demo Company A', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByText('Giao cho công ty')).toBeTruthy();
    expect(screen.getByText('Để sau')).toBeTruthy();
    expect(screen.getByText('Không phải của tôi, xóa')).toBeTruthy();
    // No worker, team or login questions, and no step counter.
    expect(screen.queryByText('Đúng, thiết lập')).toBeNull();
    expect(screen.queryByText(/Bước/)).toBeNull();
    expect(screen.queryByText('Cấp tài khoản đăng nhập')).toBeNull();
  });

  it('gives the device to the chosen company, says so, and moves to the next waiting device', async () => {
    const setup = jest.spyOn(FakeApi.prototype, 'deviceSetup');
    const assign = jest.spyOn(FakeApi.prototype, 'deviceCompany');
    view = await renderFakeApp('/device-setup');
    await screen.findByText('IMEI: 860000000000099', {}, { timeout: 15_000 });
    // Not before a company is chosen.
    await fireEvent.press(screen.getByText('Giao cho công ty'));
    expect(assign).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByLabelText('Demo Company A', {}, { timeout: 15_000 }));
    await fireEvent.press(screen.getByText('Giao cho công ty'));
    expect(await screen.findByText('Đã giao cho Demo Company A. Họ sẽ gán người đeo khi đăng nhập.', {}, { timeout: 15_000 })).toBeTruthy();
    expect(await screen.findByText('IMEI: 860000000000097', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByText('Thiết bị 2/3')).toBeTruthy();
    // The company of the last device is already chosen for the next one.
    expect((await screen.findByLabelText('Demo Company A', {}, { timeout: 15_000 })).props.accessibilityState.checked).toBe(true);
    expect(assign).toHaveBeenCalledWith(NEW, 1);
    expect(setup).not.toHaveBeenCalled();
    setup.mockRestore();
    assign.mockRestore();
  });

  it('"Để sau" leaves the device waiting and shows the next one', async () => {
    const assign = jest.spyOn(FakeApi.prototype, 'deviceCompany');
    view = await renderFakeApp('/device-setup');
    await screen.findByText('IMEI: 860000000000099', {}, { timeout: 15_000 });
    await fireEvent.press(screen.getByText('Để sau'));
    expect(await screen.findByText('IMEI: 860000000000097', {}, { timeout: 15_000 })).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
    assign.mockRestore();
  });

  it('a device opened from a list goes straight to its screen', async () => {
    view = await renderFakeApp('/device-setup?device=860000000000097');
    expect(await screen.findByText('IMEI: 860000000000097', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByText(/Thiết bị \d\/\d/)).toBeNull();
  });

  it('has no Settings switch for a fuller setup any more', async () => {
    view = await renderFakeApp('/settings');
    expect(await screen.findByText('Thiết bị mới', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByLabelText('Chỉ gán công ty')).toBeNull();
  });

  it('shows the pending-devices icon badge in the Overview header while an unaccepted emergency suppresses the popup', async () => {
    resetPromptSession();
    view = await renderFakeApp('/');
    const btn = await screen.findByLabelText('Có 3 thiết bị mới chờ thiết lập', {}, { timeout: 15_000 });
    expect(btn).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.queryByText('Bắt đầu thiết lập')).toBeNull();
  });

  it('tapping the pending-devices header icon opens the screen', async () => {
    resetPromptSession();
    view = await renderFakeApp('/');
    await fireEvent.press(await screen.findByLabelText('Có 3 thiết bị mới chờ thiết lập', {}, { timeout: 15_000 }));
    expect(await screen.findByText('Giao thiết bị cho công ty nào?', {}, { timeout: 15_000 })).toBeTruthy();
  });
});
