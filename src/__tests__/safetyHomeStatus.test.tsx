import { act, screen } from 'expo-router/testing-library';
import i18next from 'i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Navi Safety Overview: what it says and what it knows', () => {
  let view: any;

  beforeAll(async () => {
    initI18n('en');
    await i18next.changeLanguage('en');
  });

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

  it('lists a check-in the device reported as overdue, names it, and offers the call', async () => {
    view = await renderFakeApp('/');
    expect(await screen.findByLabelText(/KT\. Phúc.*Missed check-in/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByLabelText(/Call KT\. Phúc/)).toBeTruthy();
  });

  it('hides the 7-day HSE summary strip while SHOW_SAFETY_SUMMARY is off and shows other workers quietly', async () => {
    view = await renderFakeApp('/');
    expect(await screen.findByLabelText(/^Missed check-in: \d+$/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByLabelText(/HSE 7d/)).toBeNull();
    expect(screen.getByText(/other workers/)).toBeTruthy();
  });

  it('lists open incidents once, under one name, and never calls them "Handled"', async () => {
    view = await renderFakeApp('/');
    expect(await screen.findByText(/^Active incidents \(\d+\)$/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByLabelText(/^Handled/)).toBeNull();
    expect(screen.queryByLabelText(/^Unassigned: \d+$/)).toBeNull();
  });
  it('counts every offline worker on the Offline tile, including one with an active incident', async () => {
    // Everyone offline: the old tile left out workers already under an incident, while the Team filter it opens counted them.
    const origDevices = FakeApi.prototype.devices;
    jest.spyOn(FakeApi.prototype, 'devices').mockImplementation(async function (this: FakeApi) {
      return (await origDevices.call(this)).map(d => ({ ...d, online: false }));
    });
    try {
      view = await renderFakeApp('/');
      expect(await screen.findByText(/^Active incidents \([1-9]\d*\)$/, {}, { timeout: 15_000 })).toBeTruthy();
      // The headline's total is the workers in view; every one of them is offline.
      const headline = await screen.findByText(/^\d+\/\d+ workers need attention$/, {}, { timeout: 15_000 });
      const total = Number(/\/(\d+)/.exec(String(headline.props.children))![1]);
      expect(screen.getByLabelText(`Offline: ${total}`)).toBeTruthy();
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('keeps the last numbers after a failed refresh and says it could not refresh, with the time', async () => {
    view = await renderFakeApp('/');
    const tile = await screen.findByLabelText(/^Offline: \d+$/, {}, { timeout: 15_000 });
    const before = tile.props.accessibilityLabel;
    jest.spyOn(FakeApi.prototype, 'alarms').mockRejectedValue(new Error('offline'));
    try {
      const scroll = screen.getByTestId('safety-home-scroll');
      await act(async () => {
        await scroll.props.refreshControl.props.onRefresh();
      });
      expect(await screen.findByText("Couldn't refresh", {}, { timeout: 15_000 })).toBeTruthy();
      expect(screen.getByText(/^Last updated /)).toBeTruthy();
      expect(screen.getByLabelText(before)).toBeTruthy();
      expect(screen.queryByText(i18next.t('loading'))).toBeNull();
    } finally {
      jest.restoreAllMocks();
    }
  });
});
