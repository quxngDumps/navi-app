// The watch actions shared by Home, Vị trí and the SOS screen: call the watch (number saved in the wearer profile),
// call 115 (opens the dialer, never dials by itself), locate, ring, directions in Google Maps.
import { useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { locate, type LocateOutcome } from '@/commands/flows';
import { jobKey, runJob, useJob } from '@/commands/jobs';
import { commandErrorText } from '@/commands/useCommand';
import { askPhoneAndCall, dial } from '@/components/PhoneSheet';
import { toast } from '@/components/Toast';
import { invalidateWatch } from '@/hooks/queries';
import { appleMapsUrl, directionsUrl, googleMapsUrl, offersAppleMaps } from '@/platform/system';
import { useApi } from '@/session/session';

import { useRingDevice } from './useRingDevice';
import { useWearer } from './useWearer';
import { openUrl } from '@/platform/openUrl';

const isBusy = (e: unknown) => e instanceof Error && e.message === 'busy';

export function useWatchActions(device: Device) {
  const { t } = useTranslation();
  const api = useApi();
  const qc = useQueryClient();
  const wearer = useWearer(device);
  const id = device.id;
  const locateKey = jobKey(id, 'locate');
  const locJob = useJob(locateKey);
  const finder = useRingDevice(id);
  const p = device.position;

  const call = () => {
    // No number yet: ask for it in place, save it to the wearer profile and dial.
    if (!wearer.phone) return askPhoneAndCall(id, wearer.name);
    dial(wearer.phone);
  };

  const call115 = () => openUrl('tel:115');

  const openMap = () => {
    if (!p || p.lat === null || p.lon === null) return toast(t('no_pos_err'), true);
    const { lat, lon } = p;
    const g = googleMapsUrl(lat, lon);
    if (!offersAppleMaps()) return openUrl(g);
    Alert.alert(t('open_with'), undefined, [
      { text: t('google_maps'), onPress: () => openUrl(g) },
      { text: t('apple_maps'), onPress: () => openUrl(appleMapsUrl(lat, lon, wearer.name)) },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };

  const directions = (lat?: number | null, lon?: number | null) => {
    const la = lat ?? p?.lat;
    const lo = lon ?? p?.lon;
    if (la === null || la === undefined || lo === null || lo === undefined) return toast(t('no_pos_err'), true);
    openUrl(directionsUrl(la, lo));
  };

  /** `silent`: an automatic ask (useAutoLocate) must not pop an error toast on someone who only opened a page. */
  const refresh = (opts?: { silent?: boolean }) =>
    runJob<LocateOutcome>(locateKey, setPhase => locate(api, id, { onAsking: () => setPhase('asking') }), {
      keepMs: 8000,
      onDone: () => invalidateWatch(qc, id),
    }).catch(e => (isBusy(e) || opts?.silent === true ? undefined : toast(commandErrorText(t, e), true)));

  let message: string | null = null;
  if (locJob?.state === 'running') message = locJob.phase === 'asking' ? t('asking') : t('saving');
  else if (locJob?.state === 'done') message = locJob.result === 'fresh' ? t('updated') : locJob.result === 'unchanged' ? t('unchanged') : t('no_answer');
  else if (finder.done) message = t('ringing');

  return {
    call,
    call115,
    openMap,
    directions,
    refresh,
    ring: finder.ring,
    locating: locJob?.state === 'running',
    ringing: finder.ringing,
    message,
    messageBusy: locJob?.state === 'running',
  };
}
