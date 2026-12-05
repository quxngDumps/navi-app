import { Share } from 'react-native';
import { screen, fireEvent } from 'expo-router/testing-library';
import i18next from 'i18next';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Navi Safety summary for HSE managers', () => {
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
    jest.restoreAllMocks();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('summarises the week, says why it is 7 days, and shares it as text', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    view = await renderFakeApp('/summary');
    expect(await screen.findByText('Last 7 days, All teams', {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.getByText(/only keeps the last 7 days/)).toBeTruthy();
    expect(screen.getByText('Time to accept (median)')).toBeTruthy();
    expect(screen.getByText('False alarms')).toBeTruthy();
    expect(screen.getByText('By type')).toBeTruthy();
    expect(screen.getByText('Outcomes')).toBeTruthy();
    expect(screen.getByText('By team')).toBeTruthy();
    // Slow cases are listed so a manager can open them.
    expect(screen.getAllByText(/Slow to accept \(over 5 min\)/).length).toBeGreaterThanOrEqual(1);

    await fireEvent.press(screen.getByText('Share summary'));
    expect(share).toHaveBeenCalledTimes(1);
    const message = (share.mock.calls[0]![0] as { message: string }).message;
    expect(message).toContain('Safety summary');
    expect(message).toContain('False alarms:');
  });
});
