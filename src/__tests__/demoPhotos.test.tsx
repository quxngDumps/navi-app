import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';

import { Avatar } from '@/components/parts';
import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

jest.setTimeout(30_000);

describe('Fake/demo profile photos', () => {
  let mounted: { unmount: () => Promise<void> } | undefined;

  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
  });

  afterEach(async () => {
    if (mounted) {
      await mounted.unmount();
      mounted = undefined;
    }
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('picks up demo portraits on Safety Overview right on the first signed-in render', async () => {
    const view = await renderFakeApp('/');
    mounted = view;
    await waitFor(
      () => {
        const uris = view.container
          .queryAll((node: { type: unknown }) => node.type === 'Image')
          .map((img: { props: { source?: { uri?: unknown } } }) => img.props.source?.uri)
          .filter((uri: unknown): uri is string => typeof uri === 'string');
        expect(uris.some((uri: string) => uri.startsWith('https://randomuser.me/api/portraits/'))).toBe(true);
      },
      { timeout: 15_000 },
    );
  });

  it('falls back to the initial letter when Avatar fails to load an image URL', async () => {
    const view = await render(<Avatar uri="https://example.com/broken.jpg" name="Hùng" />);
    mounted = view;
    const [img] = view.container.queryAll((node: { type: unknown }) => node.type === 'Image');
    expect(img).toBeTruthy();
    await fireEvent(img!, 'error', {});
    expect(screen.getByText('H')).toBeTruthy();
  });
});
