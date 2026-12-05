import { screen, fireEvent, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(60_000);

describe('Navi Safety bulk settings', () => {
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

  it('picks workers, a setting and a value, then shows what each device answered', async () => {
    view = await renderFakeApp('/bulk');
    expect(await screen.findByText('0 selected', {}, { timeout: 15_000 })).toBeTruthy();
    // Workers load after the screen opens.
    expect(await screen.findByText(/KS\. Quân/, {}, { timeout: 15_000 })).toBeTruthy();
    await fireEvent.press(await screen.findByText('Select all'));
    expect(await screen.findByText(/^[1-9]\d* selected$/)).toBeTruthy();
    await fireEvent.press(await screen.findByText(/^Change a setting for \d+ workers$/));
    await fireEvent.press(await screen.findByText('Welfare check-in'));
    await fireEvent.press(await screen.findByText('1 h'));
    await fireEvent.press(await screen.findByText(/^Send to \d+ workers$/));
    expect(await screen.findByText(/^Sent to \d+ workers$/, {}, { timeout: 30_000 })).toBeTruthy();
    // Every worker ends with a verdict; none is left on Sending.
    await waitFor(() => expect(screen.queryAllByText('Sending...').length).toBe(0), { timeout: 45_000 });
    expect(screen.getAllByText(/^(Applied|Waiting|Refused)$/).length).toBeGreaterThan(0);
  });
});
