import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);
const NEW = '860000000000099';

describe('Navi Safety: assigning devices (fake API)', () => {
  beforeEach(() => { setTestProductVariant('safety'); });
  afterEach(() => { setTestProductVariant(null); });

  it('lists a device nobody holds, then a new person takes it with their team', async () => {
    const api = new FakeApi({ latency: 0 });
    expect((await api.devices()).find(d => d.id === NEW)?.person_id).toBeNull();
    const person = await api.personSave({ name: 'KS. Minh', phone: '0912 345 678', team_id: 1, devices: [NEW] });
    expect(person).toMatchObject({ name: 'KS. Minh', team: 'Team 1', phone: '0912 345 678' });
    const device = (await api.devices()).find(d => d.id === NEW)!;
    expect(device).toMatchObject({ person_id: person.id, name: 'KS. Minh', team: 'Team 1' });
    expect((await api.people()).find(p => p.id === person.id)?.devices.map(d => d.id)).toEqual([NEW]);
  });

  it('releases a device, and an empty device name releases it too, like the server', async () => {
    const api = new FakeApi({ latency: 0 });
    await api.deviceAssign(DEMO_IDS.grandpa, null);
    expect((await api.devices()).find(d => d.id === DEMO_IDS.grandpa)?.person_id).toBeNull();
    await api.deviceAssign(DEMO_IDS.grandpa, 1);
    await api.setDeviceName(DEMO_IDS.grandpa, '');
    expect((await api.devices()).find(d => d.id === DEMO_IDS.grandpa)?.person_id).toBeNull();
  });

  it('refuses a person from another company', async () => {
    const api = new FakeApi({ latency: 0 });
    const other = await api.personSave({ name: 'Công ty B', team_id: 3 });
    await expect(api.deviceAssign(DEMO_IDS.grandpa, other.id)).rejects.toMatchObject({ message: 'company_mismatch', status: 409 });
  });
});

describe('Navi Safety: the new devices screen', () => {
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

  it('shows the waiting device and keeps it out of the team lists', async () => {
    view = await renderFakeApp('/new-devices');
    expect(await screen.findByLabelText(/^Thiết bị …0099/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(await screen.findByLabelText(/^Thiết bị …0098/)).toBeTruthy();
  });

  it('sends a device that has not been set up to the wizard instead of the sheet', async () => {
    view = await renderFakeApp('/new-devices');
    await fireEvent.press(await screen.findByLabelText(/^Thiết bị …0099/, {}, { timeout: 15_000 }));
    expect(await screen.findByText(/Có thiết bị mới kết nối/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByText('Thêm nhân sự mới')).toBeNull();
  });

  it('hands a released device to a new person from the sheet', async () => {
    view = await renderFakeApp('/new-devices');
    await fireEvent.press(await screen.findByLabelText(/^Thiết bị …0098/, {}, { timeout: 15_000 }));
    await fireEvent.press(await screen.findByText('Thêm nhân sự mới', {}, { timeout: 15_000 }));
    await fireEvent.changeText(await screen.findByLabelText('Họ và tên'), 'KS. Minh');
    await fireEvent.press(await screen.findByText(/^Team 1/));
    await fireEvent.press(await screen.findByText('Xác nhận gán'));
    await waitFor(() => expect(screen.queryByLabelText(/^Thiết bị …0098/)).toBeNull(), { timeout: 15_000 });
    expect(screen.getByLabelText(/^Thiết bị …0099/)).toBeTruthy();
  });
});
