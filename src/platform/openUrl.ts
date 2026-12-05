import { Linking } from 'react-native';

import { tr } from '@/i18n';

/**
 * Open a `tel:` or maps link. A device without a dialer or a maps app rejects; say so instead of an unhandled rejection,
 * because these buttons are the emergency path (115, directions to the worker).
 */
export function openUrl(url: string) {
  // Loaded on failure only: this module sits under small pure components that must not pull in the toast host.
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- deferred on purpose, and `import()` is unavailable under Jest
  const fail = () => (require('@/components/Toast') as typeof import('@/components/Toast')).toast(tr('open_failed'), true);
  try {
    void Promise.resolve(Linking.openURL(url)).catch(fail);
  } catch {
    fail();
  }
}
