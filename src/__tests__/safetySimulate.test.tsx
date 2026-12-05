import { fireEvent, screen } from 'expo-router/testing-library';
import i18next from 'i18next';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';
import { FakeApi } from '@/api/fake/fakeApi';

jest.setTimeout(40_000);
const FIND = { timeout: 15_000 };

describe('Navi Safety demo: simulate a fall', () => {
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

  it('raises an unaccepted fall that the Incidents list then shows', async () => {
    view = await renderFakeApp('/simulate');
    expect(await screen.findByText(/Nothing is sent to a real device/, {}, FIND)).toBeTruthy();
    // The button stays disabled until the worker list has loaded.
    await fireEvent.press(await screen.findByLabelText('KS. Quân', {}, FIND));
    await fireEvent.press(await screen.findByLabelText('Fall', {}, FIND));
    await fireEvent.press(screen.getByText('Create incident'));
    expect(await screen.findByText(/^Incident created for KS\. Quân/, {}, FIND)).toBeTruthy();
  });

  it('can post only the notification for a kind, on that kind\'s sound channel', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
    schedule.mockClear();
    try {
      view = await renderFakeApp('/simulate');
      await fireEvent.press(await screen.findByLabelText('KS. Quân', {}, FIND));
      await fireEvent.press(await screen.findByLabelText('SOS pressed', {}, FIND));
      await fireEvent.press(screen.getByText('Notification only (hear the sound)'));
      expect(await screen.findByText(/Sample notification sent/, {}, FIND)).toBeTruthy();
      expect(schedule.mock.calls.at(-1)![0].content.sound).toBe('notice_siren.wav');
      expect(schedule.mock.calls.at(-1)![0].trigger).toEqual({ channelId: 'urgent_sos' });
      await fireEvent.press(screen.getByLabelText('Low battery'));
      await fireEvent.press(screen.getByText('Notification only (hear the sound)'));
      await screen.findByText(/Sample notification sent/, {}, FIND);
      expect(schedule.mock.calls.at(-1)![0].trigger).toEqual({ channelId: 'lowbat' });
    } finally {
      Platform.OS = os;
    }
  });

  it('makes the fall an open, critical incident that nobody has accepted, at a fresh position', async () => {
    const api = new FakeApi({ latency: 0 });
    const before = (await api.incidents('open')).length;
    const id = api.simulateIncident('860000000000005', 'FALL');
    const open = await api.incidents('open');
    expect(open).toHaveLength(before + 1);
    const row = open.find(r => String(r.id) === id)!;
    expect(row.severity).toBe('critical');
    expect(row.lifecycle).toBe('new');
    expect(row.lat).not.toBeNull();
  });
});
