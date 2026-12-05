import { NativeTabs } from 'expo-router/native-tabs';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/theme';

const BLUETOOTH_TAB_ICON = require('../../assets/tab-bluetooth.png');

/** UIKit owns the tab bar's sizing, system type, material and selection motion. */
export default function AppTabs() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const active = c.accent;
  const content = { backgroundColor: c.bg };

  return (
    <View style={{ flex: 1 }}>
      <NativeTabs
        activityEnabled
        tintColor={active}
        iconColor={{ default: c.text2, selected: active }}
        labelStyle={{ default: { color: c.text2 }, selected: { color: active } }}
        minimizeBehavior="never"
      >
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets contentStyle={content}>
          <NativeTabs.Trigger.Label>{t('watches')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'location', selected: 'location.fill' }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="alerts" disableAutomaticContentInsets contentStyle={content}>
          <NativeTabs.Trigger.Label>{t('sm_alerts')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="bluetooth" disableAutomaticContentInsets contentStyle={content}>
          <NativeTabs.Trigger.Label>{t('sm_bluetooth')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={BLUETOOTH_TAB_ICON} renderingMode="template" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="account" disableAutomaticContentInsets contentStyle={content}>
          <NativeTabs.Trigger.Label>{t('sm_settings_short')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  );
}
