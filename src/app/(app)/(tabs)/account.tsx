import * as Application from 'expo-application';
import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Menu, type MenuAction } from '@/components/Menu';
import { Avatar } from '@/components/parts';
import { SafetyCard, SafetyListRow, SafetyScreen, SafetySectionLabel } from '@/components/safety/SafetyChrome';
import { SafetyTopBar } from '@/components/safety/SafetyPrimitives';
import { Txt } from '@/components/ui';
import { useAlertHealth } from '@/hooks/useAlertHealth';
import { currentLang, setLang } from '@/i18n';
import { hapticSelection } from '@/platform/haptics';
import { useAccount, useSession } from '@/session/session';
import { APPEARANCE_MODES, setAppearanceMode, useAppearanceMode, type AppearanceMode } from '@/state/appearance';
import { availableMapProviders, setMapProvider, useMapProvider, type MapProvider } from '@/state/mapProvider';
import { useTheme } from '@/theme';

export default function AccountTab() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { signOut } = useSession();
  const { account } = useAccount();
  const health = useAlertHealth();
  const notifDetail = health.perm === 'denied' ? t('home_notifications_off') : t('notification_delivery');

  const languages: MenuAction[] = [
    { key: 'vi', label: t('lang_vi'), onSelect: () => setLang('vi') },
    { key: 'en', label: t('lang_en'), onSelect: () => setLang('en') },
  ];
  const languageName = currentLang() === 'vi' ? t('lang_vi') : t('lang_en');

  const appearance = useAppearanceMode();
  const appearanceLabel = (m: AppearanceMode) => t(`appearance_${m}`);
  const appearances: MenuAction[] = APPEARANCE_MODES.map(m => ({
    key: m,
    label: appearanceLabel(m),
    onSelect: () => {
      if (m !== appearance) hapticSelection();
      setAppearanceMode(m);
    },
  }));

  const mapProvider = useMapProvider();
  const mapProviderLabel = (p: MapProvider) => t(`map_provider_${p}`);
  const mapProviders: MenuAction[] = availableMapProviders().map(p => ({
    key: p,
    label: mapProviderLabel(p),
    onSelect: () => {
      if (p !== mapProvider) hapticSelection();
      setMapProvider(p);
    },
  }));

  const confirmSignOut = () =>
    Alert.alert(t('sign_out'), t('sign_out_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('sign_out'), style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <SafetyScreen header={<SafetyTopBar title={t('app_settings')} hideSettings />}>
      <View
        style={[
          styles.accountCard,
          { backgroundColor: c.surface, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
        ]}
      >
        <Avatar name={account?.name ?? 'N'} size={48} />
        <View style={{ flex: 1 }}>
          <Txt variant="h3" numberOfLines={1} style={{ color: c.title, fontSize: 17 }}>
            {account?.name ?? t('demo_mode')}
          </Txt>
          {account?.user ? (
            <Txt variant="caption" muted numberOfLines={1} style={{ marginTop: 2 }}>
              @{account.user}
            </Txt>
          ) : null}
        </View>
      </View>

      <SafetySectionLabel label={t('settings_app_section')} />
      <SafetyCard>
        <Menu label={t('language')} actions={languages}>
          <SafetyListRow icon="language" title={t('language')} value={languageName} first />
        </Menu>
        <Menu label={t('appearance')} actions={appearances}>
          <SafetyListRow icon="info" title={t('appearance')} value={appearanceLabel(appearance)} />
        </Menu>
        {mapProviders.length > 1 ? (
          <Menu label={t('map_provider')} actions={mapProviders}>
            <SafetyListRow icon="map" title={t('map_provider')} value={mapProviderLabel(mapProvider)} />
          </Menu>
        ) : null}
        <SafetyListRow
          icon="bell"
          title={t('notif_settings')}
          detail={notifDetail}
          onPress={() => router.push('/alert-settings')}
        />
      </SafetyCard>

      <SafetySectionLabel label={t('account')} />
      <SafetyCard>
        <SafetyListRow
          icon="power"
          tone="danger"
          title={t('sign_out')}
          onPress={confirmSignOut}
          first
        />
      </SafetyCard>

      {Application.nativeApplicationVersion ? (
        <Txt variant="caption" muted style={{ textAlign: 'center', marginTop: 18 }}>
          v{Application.nativeApplicationVersion}
        </Txt>
      ) : null}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    marginBottom: 8,
  },
});
