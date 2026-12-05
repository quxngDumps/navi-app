import { Tabs } from 'expo-router';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabIcon } from '@/components/TabIcon';
import { Txt } from '@/components/ui';
import { font, useTheme } from '@/theme';

/** 4 device-centric tabs: My Devices, Alarms, Bluetooth, Settings. */
export default function AppTabs() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const labelHeight = Math.ceil(18 * fontScale) * (fontScale >= 1.3 ? 2 : 1);
  const threeButtonNav = Platform.OS === 'android' && insets.bottom >= 36;
  const tabBarHeight = 56 + labelHeight + (threeButtonNav ? 0 : insets.bottom);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingBottom: threeButtonNav ? insets.bottom : 0 }}>
      <Tabs
        detachInactiveScreens
        safeAreaInsets={threeButtonNav ? { bottom: 0 } : undefined}
        screenOptions={{
          headerShown: false,
          lazy: true,
          animation: 'none',
          tabBarActiveTintColor: c.accent,
          tabBarInactiveTintColor: c.text2,
          tabBarStyle: {
            backgroundColor: c.surface,
            borderTopWidth: 0,
            elevation: 0,
            height: tabBarHeight,
            paddingTop: 8,
            paddingBottom: threeButtonNav ? 8 : insets.bottom + 8,
          },
          tabBarItemStyle: { flex: 1, minWidth: 0 },
          tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12, lineHeight: 18, marginTop: 4, textAlign: 'center' },
          tabBarLabel: ({ children, color }) => (
            <Txt
              variant="caption"
              weight="semibold"
              numberOfLines={2}
              style={{ color, alignSelf: 'stretch', flexShrink: 1, fontSize: 12, lineHeight: 18, marginTop: 4, textAlign: 'center' }}
            >
              {children}
            </Txt>
          ),
          tabBarLabelPosition: 'below-icon',
          tabBarHideOnKeyboard: true,
          sceneStyle: { backgroundColor: c.bg },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t('watches'),
            tabBarIcon: p => <TabIcon ph="pin" on="map-marker" off="map-marker-outline" {...p} />,
          }}
        />
        <Tabs.Screen
          name="alerts"
          options={{
            title: t('sm_alerts'),
            tabBarIcon: p => <TabIcon ph="bell" on="bell" off="bell-outline" {...p} />,
          }}
        />
        <Tabs.Screen
          name="bluetooth"
          options={{
            title: t('sm_bluetooth'),
            tabBarIcon: p => <TabIcon ph="bluetooth" on="bluetooth" off="bluetooth" {...p} />,
          }}
        />
        <Tabs.Screen
          name="account"
          options={{
            title: t('sm_settings_short'),
            tabBarIcon: p => <TabIcon ph="gear" on="cog" off="cog-outline" {...p} />,
          }}
        />
        <Tabs.Screen name="team" options={{ href: null }} />
        <Tabs.Screen name="places" options={{ href: null }} />
      </Tabs>
    </View>
  );
}
