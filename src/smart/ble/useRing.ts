// "Ring" on a nearby device: connects, sends Find Me, and says what happened. One device at a time.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { notify } from '@/smart/save';

import { ringDevice, SetupError } from './setup';
import type { Nearby } from './useBleProbe';

export function useRing() {
  const { t } = useTranslation();
  const [ringing, setRinging] = useState<string | null>(null);
  const ring = (device: Nearby) => {
    if (ringing) return;
    setRinging(device.id);
    ringDevice(device.id).then(
      outcome => notify(t(outcome === 'ringing' ? 'sm_ring_sent' : outcome === 'sent' ? 'sm_ring_unconfirmed' : 'sm_ring_refused', { name: device.name })),
      e => notify(e instanceof SetupError ? t(e.problem === 'denied' ? 'sm_bt_denied' : 'sm_bt_off') : t('sm_ring_failed', { name: device.name })),
    ).finally(() => setRinging(null));
  };
  return { ringing, ring };
}
