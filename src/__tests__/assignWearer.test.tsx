// Stage 2 of the two-stage onboarding: the company gives a wearer to a device it owns. Navi Safety only.
import { fireEvent, screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { demoRole } from '@/api/fake/demoAccounts';
import { FakeApi } from '@/api/fake/fakeApi';
import { ApiError } from '@/api/errors';
import { DEMO_IDS } from '@/api/fake/fixtures';
import { devicesSchema, peopleSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { holdsNoDevice, waitingForWearer } from '@/lib/wearerQueue';
import { clearProfiles } from '@/state/profiles';
import { selectWatch } from '@/state/selection';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };
// A device of Demo Company A that its person released: nobody wears it.
const FREE = '860000000000098';

describe('which devices wait for a wearer', () => {
  const devices = devicesSchema.parse([
    { id: 'a', protocol: 'eview', company_id: 1, person_id: null },
    { id: 'b', protocol: 'eview', company_id: 1, person_id: 5 },
    { id: 'c', protocol: 'eview', company_id: null, person_id: null },
    { id: 'd', protocol: 'radar', company_id: 1, person_id: null },
    { id: 'e', protocol: 'eview', company_id: 1, person_id: null },
    { id: 'f', protocol: 'eview' },
  ]);
  const people = peopleSchema.parse([{ id: 9, name: 'An', company_id: 1, devices: [{ id: 'e' }] }, { id: 8, name: 'Bình', company_id: 1, devices: [] }]);

  it('is a device in a company, not a room sensor, that nobody holds', () => {
    expect(waitingForWearer(devices, people).map(d => d.id)).toEqual(['a']);
  });
  it('trusts the people list: a device it lists under a person is held even if the device row says otherwise', () => {
    expect(waitingForWearer(devices, people).some(d => d.id === 'e')).toBe(false);
  });
  it('offers people without a device first', () => {
    expect(people.filter(holdsNoDevice).map(p => p.name)).toEqual(['Bình']);
  });
});

describe('Navi Safety: assign a wearer (company admin)', () => {
  let view: any;
  beforeAll(async () => { initI18n('vi'); await i18next.changeLanguage('vi'); });
  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.demoRole, 'admin');
    prefsStore().set(PREF.onboarded, '1');
    selectWatch(DEMO_IDS.grandpa);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    if (view && typeof view.unmount === 'function') view.unmount();
    view = undefined;
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  const holder = async () => {
    const api = new FakeApi({ latency: 0 });
    api.setDemoRole(demoRole('admin')!);
    const all = await api.people();
    return { api, person: all.find(p => p.company_id === 1 && p.devices.length > 0 && p.team_id !== null)!, others: await api.teams() };
  };
  const save = () => fireEvent.press(screen.getAllByText('Gán người đeo').at(-1)!);

  it('shows the device, asks who wears it, and starts with people who hold no device', async () => {
    view = await renderFakeApp('/assign-wearer');
    expect(await screen.findByText('Thiết bị …0098', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Ai đeo?')).toBeTruthy();
    // Everybody in the demo company already holds a device, so the list starts empty and says how to go on.
    expect(await screen.findByText(/Mọi người đều đã có thiết bị/, {}, FIND)).toBeTruthy();
    expect(screen.getByText('Thêm người mới')).toBeTruthy();
    expect(screen.getByText('Để sau')).toBeTruthy();
    // No team question until somebody is chosen.
    expect(screen.queryByText('Đội nào?')).toBeNull();
  });

  it('"Hiện cả người đã có thiết bị" lists the others with their team and a note that they hold a device', async () => {
    const { person } = await holder();
    view = await renderFakeApp('/assign-wearer');
    await screen.findByText(/Mọi người đều đã có thiết bị/, {}, FIND);
    await fireEvent.press(screen.getByText('Hiện cả người đã có thiết bị'));
    expect(await screen.findByText(person.name, {}, FIND)).toBeTruthy();
    expect(screen.getAllByText(/Đang giữ \d+ thiết bị/).length).toBeGreaterThan(0);
  });

  it('hides the team picker and keeps the person\'s existing team when they already belong to one', async () => {
    const { person } = await holder();
    const assign = jest.spyOn(FakeApi.prototype, 'deviceAssign');
    const saveP = jest.spyOn(FakeApi.prototype, 'personSave');
    view = await renderFakeApp('/assign-wearer');
    await screen.findByText(/Mọi người đều đã có thiết bị/, {}, FIND);
    await fireEvent.press(screen.getByText('Hiện cả người đã có thiết bị'));
    await fireEvent.press(await screen.findByText(person.name, {}, FIND));
    expect(screen.queryByText('Đội nào?')).toBeNull();
    expect(screen.queryByText('Đổi đội cũng đổi đội của các thiết bị khác của người này.')).toBeNull();
    await save();
    expect(await screen.findByText(new RegExp(`Thiết bị …0098 cho .*đội ${person.team}`), {}, FIND)).toBeTruthy();
    expect(assign).toHaveBeenCalledWith(FREE, person.id);
    expect(saveP).not.toHaveBeenCalled();
    expect(await screen.findByText('Mọi thiết bị đã có người đeo.', {}, FIND)).toBeTruthy();
  });

  it('asks for a team and updates it only when the chosen person has no team yet', async () => {
    const realPeople = FakeApi.prototype.people;
    let seededId: number | null = null;
    jest.spyOn(FakeApi.prototype, 'people').mockImplementation(async function (this: FakeApi) {
      if (seededId === null) {
        const created = await this.personSave({ name: 'NV. Chưa Có Đội', company_id: 1, team_id: null });
        seededId = created.id;
      }
      return realPeople.call(this);
    });
    view = await renderFakeApp('/assign-wearer');
    await fireEvent.press(await screen.findByText('NV. Chưa Có Đội', {}, FIND));
    expect(await screen.findByText('Đội nào?', {}, FIND)).toBeTruthy();
    expect((await screen.findByLabelText('Không thuộc đội nào', {}, FIND)).props.accessibilityState.checked).toBe(true);
    const assign = jest.spyOn(FakeApi.prototype, 'deviceAssign');
    const saveP = jest.spyOn(FakeApi.prototype, 'personSave');
    await fireEvent.press(await screen.findByLabelText('Team 1', {}, FIND));
    await save();
    expect(await screen.findByText(/NV\. Chưa Có Đội, đội Team 1/, {}, FIND)).toBeTruthy();
    expect(assign).toHaveBeenCalledWith(FREE, seededId);
    expect(saveP).toHaveBeenCalledWith(expect.objectContaining({ id: seededId, team_id: 1 }));
    expect(assign.mock.invocationCallOrder[0]!).toBeLessThan(saveP.mock.invocationCallOrder[0]!);
  });

  it('adds a new person inline with a name and a phone, and offers only the company\'s teams', async () => {
    const saveP = jest.spyOn(FakeApi.prototype, 'personSave');
    view = await renderFakeApp('/assign-wearer');
    await screen.findByText(/Mọi người đều đã có thiết bị/, {}, FIND);
    await fireEvent.press(screen.getByText('Thêm người mới'));
    expect(await screen.findByText('Đội nào?', {}, FIND)).toBeTruthy();
    expect(await screen.findByLabelText('Không thuộc đội nào', {}, FIND)).toBeTruthy();
    expect(await screen.findByLabelText('Team 1', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText('Team 3')).toBeNull(); // another company's team
    // The phone is checked before anything is sent.
    await fireEvent.changeText(screen.getByLabelText('Họ và tên'), 'KS. Lan');
    await fireEvent.changeText(screen.getByLabelText('Số điện thoại (không bắt buộc)'), 'abc');
    expect(await screen.findByText('Số điện thoại không đúng định dạng.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Số điện thoại (không bắt buộc)'), '0900 000 001');
    await fireEvent.press(await screen.findByLabelText('Team 1', {}, FIND));
    await save();
    expect(await screen.findByText('Thiết bị …0098 cho KS. Lan, đội Team 1', {}, FIND)).toBeTruthy();
    expect(saveP).toHaveBeenCalledWith(expect.objectContaining({ name: 'KS. Lan', phone: '0900000001', team_id: 1, company_id: 1, devices: [FREE] }));
    expect(await screen.findByText('Mọi thiết bị đã có người đeo.', {}, FIND)).toBeTruthy();
  });

  it('takes the device off the screen at once, even while the lists are still reloading', async () => {
    view = await renderFakeApp('/assign-wearer');
    await screen.findByText(/Mọi người đều đã có thiết bị/, {}, FIND);
    // From now on a reload of the device list never answers.
    jest.spyOn(FakeApi.prototype, 'devices').mockReturnValue(new Promise(() => undefined));
    await fireEvent.press(screen.getByText('Thêm người mới'));
    await screen.findByLabelText('Team 1', {}, FIND); // the teams have loaded
    await fireEvent.changeText(screen.getByLabelText('Họ và tên'), 'KS. Lan');
    await save();
    expect(await screen.findByText('Mọi thiết bị đã có người đeo.', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Thiết bị …0098')).toBeNull();
    expect(screen.queryByLabelText('Họ và tên')).toBeNull();
  });

  it('never changes a teamless person\'s team, nor assigns, while the teams have not loaded', async () => {
    const realPeople = FakeApi.prototype.people;
    let seeded = false;
    jest.spyOn(FakeApi.prototype, 'people').mockImplementation(async function (this: FakeApi) {
      if (!seeded) {
        seeded = true;
        await this.personSave({ name: 'NV. Chưa Có Đội', company_id: 1, team_id: null });
      }
      return realPeople.call(this);
    });
    jest.spyOn(FakeApi.prototype, 'teams').mockRejectedValue(new ApiError('network', 'x'));
    view = await renderFakeApp('/assign-wearer');
    await fireEvent.press(await screen.findByText('NV. Chưa Có Đội', {}, FIND));
    expect(await screen.findByText(/Không kết nối được máy chủ/, {}, FIND)).toBeTruthy();
    const assign = jest.spyOn(FakeApi.prototype, 'deviceAssign');
    const saveP = jest.spyOn(FakeApi.prototype, 'personSave');
    await save();
    expect(assign).not.toHaveBeenCalled();
    expect(saveP).not.toHaveBeenCalled();
  });

  it('shows the count on Overview, and Settings keeps a permanent way in', async () => {
    view = await renderFakeApp('/');
    const badge = await screen.findByLabelText('Có 1 thiết bị chưa có người đeo', {}, FIND);
    expect(badge).toBeTruthy();
    // A company admin never sees the stage 1 badge.
    expect(screen.queryByLabelText(/thiết bị mới chờ thiết lập/)).toBeNull();
    await fireEvent.press(badge);
    expect(await screen.findByText('Thiết bị …0098', {}, FIND)).toBeTruthy();
  });

  it('keeps the Settings entry', async () => {
    view = await renderFakeApp('/settings');
    expect(await screen.findByText('Thiết bị chưa gán', {}, FIND)).toBeTruthy();
    await fireEvent.press(await screen.findByText('Gán người đeo', {}, FIND));
    expect(await screen.findByText('Ai đeo?', {}, FIND)).toBeTruthy();
  });
});

describe('Navi Safety: who gets the stage 2 flow', () => {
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

  it('a team lead sees nothing waiting: a device with no team is outside their teams', async () => {
    prefsStore().set(PREF.demoRole, 'team_lead');
    view = await renderFakeApp('/assign-wearer');
    expect(await screen.findByText('Mọi thiết bị đã có người đeo.', {}, FIND)).toBeTruthy();
  });

  it('an operator gets it, like an admin', async () => {
    prefsStore().set(PREF.demoRole, 'operator');
    view = await renderFakeApp('/assign-wearer');
    expect(await screen.findByText('Thiết bị …0098', {}, FIND)).toBeTruthy();
  });
});
