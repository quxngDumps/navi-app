// App-wide preferences and account settings. Wearer-specific tasks live in Care / Worker Dossier.
import * as Application from 'expo-application';
import { router, type Href } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { FakeApi } from '@/api/fake/fakeApi';
import { Menu, type MenuAction } from '@/components/Menu';
import { Avatar, GroupCard, Icon, ListRow, Screen, TopBar } from '@/components/parts';
import { SafetyCard, SafetyListRow, SafetyScreen, SafetySectionLabel, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { SafetyActionBtn } from '@/components/safety/SafetyPrimitives';
import { Banner, Button, Card, Txt } from '@/components/ui';
import { isSafetyVariant } from '@/config/variant';
import { useCompanies, useDevicesToSetup, useWearerQueue } from '@/hooks/queries';
import { useAlertHealth } from '@/hooks/useAlertHealth';
import { useMyName } from '@/hooks/useWearer';
import { currentLang, setLang } from '@/i18n';
import { hapticSelection } from '@/platform/haptics';
import { useAccount, useSession } from '@/session/session';
import { APPEARANCE_MODES, setAppearanceMode, useAppearanceMode, type AppearanceMode } from '@/state/appearance';
import { availableMapProviders, setMapProvider, useMapProvider, type MapProvider } from '@/state/mapProvider';
import { useTheme } from '@/theme';

const SHOW_PLATFORM_TOOLS = true;

export default function Settings() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { session, signOut } = useSession();
  const me = useMyName();
  const mode = session.status === 'signedIn' ? session.mode : null;
  const server = session.status === 'signedIn' && session.mode === 'real' ? session.server : null;
  const { account, canWrite, canConfigure, platform, canSetupDevices, canAssignWearers, viewCompany } = useAccount();
  const companies = useCompanies(platform);
  const waitingSetup = useDevicesToSetup().data ?? [];
  const waitingWearers = useWearerQueue().data ?? [];
  const health = useAlertHealth();
  const notifDetail = health.perm === 'denied' ? t('home_notifications_off') : health.backgroundStale ? t('home_background_limited') : t('notification_delivery');
  const accountLine = account && (mode === 'real' || account.demo) ? `${account.name}, ${t(`role_${account.role}`)}` : null;

  const languages: MenuAction[] = [
    { key: 'vi', label: t('lang_vi'), onSelect: () => setLang('vi') },
    { key: 'en', label: t('lang_en'), onSelect: () => setLang('en') },
  ];
  const languageName = currentLang() === 'vi' ? t('lang_vi') : t('lang_en');
  const appearance = useAppearanceMode();
  const appearanceLabel = (m: AppearanceMode) => t(`appearance_${m}`);
  const appearanceName = appearanceLabel(appearance);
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
  const mapProviderName = mapProviderLabel(mapProvider);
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

  if (isSafetyVariant()) {
    const roleLabel = account ? t(`role_${account.role}`) : t('demo_mode');
    return (
      <SafetyScreen header={<SafetyStackHeader title={t('app_settings')} />}>
        {/* Clean native grouped profile card */}
        <View style={[styles.accountCard, { backgroundColor: c.surface, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth }]}>
          <Avatar name={account?.name ?? 'D'} size={48} />
          <View style={styles.flex}>
            <Txt variant="h3" numberOfLines={1} style={[styles.accountName, { color: c.title }]}>
              {account?.name ?? t('demo_mode')}
            </Txt>
            <Txt variant="caption" weight="medium" numberOfLines={1} style={[styles.roleText, { color: c.text2 }]}>
              {roleLabel}
            </Txt>
            {server ? (
              <Txt variant="caption" numberOfLines={1} style={[styles.serverText, { color: c.text2 }]}>
                {t('navicare_server')}
              </Txt>
            ) : null}
          </View>
        </View>

        {mode === 'real' && !canWrite ? <Banner tone="info" text={t('account_read_only')} /> : null}

        {/* 1. Daily manager operations first */}
        <View>
          <SafetySectionLabel icon="users" label={t('settings_sec_ops')} />
          <SafetyCard>
            {canConfigure ? (
              <SafetyListRow
                first
                icon="pulse"
                tone="navy"
                title={t('summary_title')}
                onPress={() => router.push('/summary')}
              />
            ) : null}
            <SafetyListRow
              first={!canConfigure}
              icon="geofence"
              tone="navy"
              title={t('tab_zones')}
              detail={t('zones_scope_note')}
              onPress={() => router.push('/zones')}
            />
            {canConfigure ? (
              <SafetyListRow
                icon="sliders"
                tone="navy"
                title={t('settings_bulk')}
                onPress={() => router.push('/bulk')}
              />
            ) : null}
          </SafetyCard>
        </View>

        {/* 2. Device provisioning & wearer assignment */}
        {(SHOW_PLATFORM_TOOLS && canSetupDevices) || canAssignWearers || canConfigure ? (
          <View>
            <SafetySectionLabel icon="watch" label={t('nd_set_title')} />
            <SafetyCard>
              {SHOW_PLATFORM_TOOLS && canSetupDevices ? (
                <SafetyListRow
                  first
                  icon="watch"
                  tone="navy"
                  title={t('new_devices_title')}
                  badge={waitingSetup.length ? String(waitingSetup.length) : undefined}
                  onPress={() => router.push(waitingSetup.length ? '/device-setup' : '/new-devices')}
                />
              ) : null}
              {canAssignWearers ? (
                <SafetyListRow
                  first={!(SHOW_PLATFORM_TOOLS && canSetupDevices)}
                  icon="users"
                  tone="navy"
                  title={t('aw_title')}
                  detail={t('unassigned_devices_row_d')}
                  badge={waitingWearers.length ? String(waitingWearers.length) : undefined}
                  onPress={() => router.push('/assign-wearer')}
                />
              ) : null}
              {(SHOW_PLATFORM_TOOLS && canSetupDevices) || canConfigure ? (
                <SafetyListRow
                  first={!(SHOW_PLATFORM_TOOLS && canSetupDevices) && !canAssignWearers}
                  icon="bluetooth"
                  tone="navy"
                  title={t('ble_srv_title')}
                  detail={t('ble_srv_row_d')}
                  onPress={() => router.push('/ble-server')}
                />
              ) : null}
            </SafetyCard>
          </View>
        ) : null}

        {/* 3. Personal app & device preferences (including per-phone notifications) */}
        <View>
          <SafetySectionLabel icon="sliders" label={t('app_settings')} />
          <SafetyCard>
            <SafetyListRow
              first
              icon="bell"
              tone={health.perm === 'denied' || health.backgroundStale ? 'warn' : 'navy'}
              title={t('notif_settings')}
              detail={notifDetail}
              onPress={() => router.push('/alert-settings')}
            />
            <Menu label={`${t('language')}, ${languageName}`} actions={languages}>
              <SafetyListRow icon="language" tone="navy" title={t('language')} value={languageName} />
            </Menu>
            <Menu label={`${t('appearance')}, ${appearanceName}`} actions={appearances}>
              <SafetyListRow icon="sliders" tone="navy" title={t('appearance')} value={appearanceName} />
            </Menu>
            <Menu label={`${t('map_provider')}, ${mapProviderName}`} actions={mapProviders}>
              <SafetyListRow icon="map" tone="navy" title={t('map_provider')} value={mapProviderName} />
            </Menu>
            <SafetyListRow
              icon="info"
              tone="neutral"
              title={t('about')}
              value={t('version', { v: Application.nativeApplicationVersion ?? '?' })}
            />
          </SafetyCard>
        </View>

        {/* 4. Demo / testing tools kept cleanly separated from production fleet settings */}
        {session.status === 'signedIn' && session.api instanceof FakeApi ? (
          <View>
            <SafetySectionLabel icon="flask" label={t('settings_sec_demo')} />
            <SafetyCard>
              <SafetyListRow
                first
                icon="flask"
                tone="neutral"
                title={t('sim_title')}
                detail={t('sim_row_detail')}
                onPress={() => router.push('/simulate' as Href)}
              />
              <SafetyListRow
                icon="user"
                tone="neutral"
                title={t('demo_account_title')}
                detail={t('demo_account_row')}
                value={account?.demo ? t(`role_${account.role}`) : t('demo_role_platform')}
                onPress={() => router.push('/demo-account' as Href)}
              />
            </SafetyCard>
          </View>
        ) : null}

        {mode === 'real' ? (
          <SafetyActionBtn variant="dangerSoft" label={t('sign_out')} onPress={confirmSignOut} />
        ) : mode === 'demo' ? (
          <SafetyActionBtn variant="dangerSoft" label={t('demo_exit')} onPress={() => void signOut()} />
        ) : null}
      </SafetyScreen>
    );
  }

  return (
    <Screen header={<TopBar title={t('app_settings')} />}>
      <Card onPress={() => router.push('/me')} accessibilityLabel={`${me ?? t('set_my_name')}. ${t('edit_profile')}`} className="flex-row items-center gap-4">
        <Avatar name={me ?? '?'} size={60} />
        <View className="flex-1">
          <Txt variant="h3">{me ?? t('set_my_name')}</Txt>
          <Txt variant="caption" muted numberOfLines={1}>
            {accountLine ?? (server ? t('navicare_server') : t('demo_mode'))}
          </Txt>
          {accountLine && server ? <Txt variant="caption" muted numberOfLines={1}>{t('navicare_server')}</Txt> : null}
        </View>
        <Icon name="chevron-right" color={c.text2} />
      </Card>


      {mode === 'real' && !canWrite ? <Banner tone="info" text={t('account_read_only')} /> : null}
      {platform ? (
        <GroupCard>
          <ListRow first icon="domain" label={t('company_view')} value={viewCompany === null ? t('company_all') : companies.data?.find(x => x.id === viewCompany)?.name ?? `#${viewCompany}`} onPress={() => router.push('/company' as Href)} />
        </GroupCard>
      ) : null}

      <GroupCard title={t('all_devices')}>
        <ListRow first icon="shield-home-outline" label={t('tab_zones')} detail={t('zones_scope_note')} onPress={() => router.push('/zones')} />
        <ListRow icon="bell-outline" label={t('notif_settings')} detail={notifDetail} onPress={() => router.push('/alert-settings')} />
      </GroupCard>
      <GroupCard title={t('app_settings')}>
        <Menu label={`${t('language')}, ${languageName}`} actions={languages}>
          <ListRow first icon="translate" label={t('language')} value={languageName} right={<Icon name="chevron-right" size={22} color={c.text2} />} />
        </Menu>
        <Menu label={`${t('appearance')}, ${appearanceName}`} actions={appearances}>
          <ListRow icon="theme-light-dark" label={t('appearance')} value={appearanceName} right={<Icon name="chevron-right" size={22} color={c.text2} />} />
        </Menu>
        <Menu label={`${t('map_provider')}, ${mapProviderName}`} actions={mapProviders}>
          <ListRow icon="map-outline" label={t('map_provider')} value={mapProviderName} right={<Icon name="chevron-right" size={22} color={c.text2} />} />
        </Menu>
        <ListRow icon="information-outline" label={t('about')} value={t('version', { v: Application.nativeApplicationVersion ?? '?' })} />
      </GroupCard>

      {mode === 'real' ? (
        <Button variant="danger" label={t('sign_out')} icon={<Icon name="logout" color={c.sos} />} onPress={confirmSignOut} />
      ) : mode === 'demo' ? (
        <Button variant="danger" label={t('demo_exit')} icon={<Icon name="logout" color={c.sos} />} onPress={() => void signOut()} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 4 },
  accountCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  accountName: { fontSize: 18, lineHeight: 23 },
  roleText: { fontSize: 13, lineHeight: 17 },
  serverText: { fontSize: 12 },
});
