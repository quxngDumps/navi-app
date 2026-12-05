// One settings tile: a form (src/smart/forms.ts), the motion menu, contacts, alarm clock, Do Not Disturb or device info.
// Find the Device is an action, not a screen: it sends the command and shows a toast, then returns.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useSmartFamily } from '@/smart/hooks';
import { Message, Page } from '@/smart/kit';
import { ReachfarContacts, ReachfarFall } from '@/smart/reachfar';
import { useDeviceActions } from '@/smart/save';
import { DeviceInfo, FormScreen, MotionMenu } from '@/smart/screens';
import { ClockList, ContactList, DndScreen } from '@/smart/screens2';
import { AdminDeviceActionScreen, ButtonsScreen, MedicalIdScreen, NameInSmsScreen } from '@/smart/screens3';
import { FORMS } from '@/smart/forms';
import { tileByKey } from '@/smart/tiles';

function FindAction({ id }: { id: string }) {
  const actions = useDeviceActions(id);
  useEffect(() => {
    void actions.find();
    router.back();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export default function SmartSettingScreen() {
  const { id, key } = useLocalSearchParams<{ id: string; key: string }>();
  const { t } = useTranslation();
  const tile = tileByKey(key ?? '');
  const isForm = !!FORMS[key ?? ''];
  const family = useSmartFamily(id);
  const title = tile ? t(`sm_tile_${tile.key}`) : key === 'motionAlarm' ? t('sm_motion_alarm') : key === 'noMotionAlarm' ? t('sm_nomotion_alarm') : t('sm_device_settings');
  if (!id || !key || (!tile && !isForm) || tile?.state === 'soon') return <Page title={title}><Message>{t(key === 'internet' ? 'sm_tile_internet_ble' : 'sm_tile_na')}</Message></Page>;
  // A ReachFar watch has its own two screens; everything else in the grid is EView only.
  if (family === 'reachfar') {
    if (key === 'contacts') return <ReachfarContacts id={id} title={t('sm_contact_list')} />;
    if (key === 'fall') return <ReachfarFall id={id} title={title} />;
    if (key !== 'find') return <Page title={title}><Message>{t('sm_tile_na')}</Message></Page>;
  }
  switch (key) {
    case 'find': return <FindAction id={id} />;
    case 'contacts': return <ContactList id={id} title={t('sm_contact_list')} />;
    case 'motion': return <MotionMenu id={id} title={title} />;
    case 'alarmClock': return <ClockList id={id} title={t('sm_clock_list')} />;
    case 'dnd': return <DndScreen id={id} title={title} />;
    case 'deviceInfo': return <DeviceInfo id={id} title={title} />;
    case 'nameInSms': return <NameInSmsScreen id={id} title={title} />;
    case 'buttons': return <ButtonsScreen id={id} title={title} />;
    case 'medicalId': return <MedicalIdScreen id={id} title={title} />;
    case 'reboot': return <AdminDeviceActionScreen id={id} title={title} command="reboot" />;
    case 'shutdown': return <AdminDeviceActionScreen id={id} title={title} command="shutdown" />;
    case 'clearGps': return <AdminDeviceActionScreen id={id} title={title} command="clear_gps" />;
    default: return <FormScreen id={id} formKey={key} title={title} />;
  }
}
