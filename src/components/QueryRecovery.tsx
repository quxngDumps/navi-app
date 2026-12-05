import { useTranslation } from 'react-i18next';

import { isSafetyVariant } from '@/config/variant';
import { errorMessage } from '@/lib/format';

import { Empty } from './parts';
import { StateView } from './safety/StateView';
import { Banner, Button } from './ui';

export function QueryRecovery({ error, retry, busy = false }: { error: unknown; retry: () => void; busy?: boolean }) {
  const { t } = useTranslation();
  if (!error) return null;
  return <Banner tone="bad" text={t('load_err', { e: errorMessage(t, error) })} action={<Button small variant="ghost" label={t('retry')} onPress={retry} busy={busy} />} />;
}

export function DeviceLoadState({ error, loading, retry, busy }: { error: unknown; loading: boolean; retry: () => void; busy: boolean }) {
  const { t } = useTranslation();
  if (isSafetyVariant() && (error || !loading)) {
    return error
      ? <StateView icon="warning" title={t('state_error_title')} text={errorMessage(t, error)} action={{ label: t('retry'), onPress: retry, busy }} />
      : <StateView icon="watch" title={t('state_no_devices_title')} text={t('state_no_devices_text')} />;
  }
  return error ? <QueryRecovery error={error} retry={retry} busy={busy} /> : <Empty text={loading ? t('loading') : t('no_watch')} />;
}
