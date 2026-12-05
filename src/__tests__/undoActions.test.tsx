// Deleting a zone has no confirm dialog; the toast offers "Hoàn tác" and saving the zone again undoes it.
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';
import { Alert } from 'react-native';

import { FakeApi } from '@/api/fake/fakeApi';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(60_000);
const FIND = { timeout: 15_000 };

describe('undo instead of a confirm dialog', () => {
  let view: any;

  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });
  beforeEach(() => {
    clearServerIncidents();
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.demoRole, 'admin');
    prefsStore().set(PREF.onboarded, '1');
  });
  afterEach(async () => {
    if (view && typeof view.unmount === 'function') await view.unmount();
    view = undefined;
    jest.restoreAllMocks();
    clearServerIncidents();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('deleting a zone asks nothing, offers Hoàn tác, and Hoàn tác saves the same zone again', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert');
    const deleteZone = jest.spyOn(FakeApi.prototype, 'deleteZone');
    const saveZone = jest.spyOn(FakeApi.prototype, 'saveZone');
    view = await renderFakeApp('/zones');
    const del = await screen.findByLabelText('Xóa Kho vật tư A', {}, FIND);
    void fireEvent.press(del); // not awaited: the toast's own animation keeps act() open

    await waitFor(() => expect(deleteZone).toHaveBeenCalledTimes(1), FIND);
    expect(alertSpy).not.toHaveBeenCalled();
    void fireEvent.press(await screen.findByText('Hoàn tác', {}, FIND));
    await waitFor(() => expect(saveZone).toHaveBeenCalledWith(expect.objectContaining({ name: 'Kho vật tư A' })), FIND);
    expect(await screen.findByText('Đã khôi phục vùng an toàn.', {}, FIND)).toBeTruthy();
  });
});
