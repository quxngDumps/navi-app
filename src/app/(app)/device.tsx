import { useTranslation } from 'react-i18next';

import WatchSettingsScreen from '@/components/DeviceSettingsScreen';
import { Screen, TopBar } from '@/components/parts';
import { SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { Banner } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { useAccount } from '@/session/session';

export default function DeviceSettings() {
  const { t } = useTranslation();
  const { canConfigure } = useAccount();
  // Navi Safety operators handle incidents but do not change device settings.
  if (!canConfigure) {
    if (isSafetyVariant()) {
      return (
        <SafetyScreen header={<SafetyStackHeader title={t('device_settings')} />}>
          <Banner text={t('settings_not_allowed')} />
        </SafetyScreen>
      );
    }
    return <Screen header={<TopBar title={t('device_settings')} />}><Banner text={t('settings_not_allowed')} /></Screen>;
  }
  return <WatchSettingsScreen />;
}
