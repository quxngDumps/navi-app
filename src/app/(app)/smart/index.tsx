// The hub: the account, the My Devices heading and status card (its See all opens that screen), then Bluetooth, User Info, Settings & Help.
import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAccount, useSession } from '@/session/session';
import type { IconName } from '@/smart/icons';
import { FormBox, Group, Header, IconBtn, Page, Round, Row, T } from '@/smart/kit';
import { useM3 } from '@/smart/m3';
import { SmartIcon } from '@/smart/SmartIcon';
import { StatusCard } from '@/smart/StatusCard';

export default function SmartHub() {
  const { t } = useTranslation();
  const { c } = useM3();
  const { account } = useAccount();
  const { session, signOut } = useSession();
  const name = account?.name || account?.user || t('sm_demo_user');
  const canSignOut = session.status === 'signedIn' && session.mode !== 'fake';
  const confirmSignOut = () =>
    Alert.alert(t('sm_log_out'), t('sm_log_out_q'), [
      { text: t('sm_cancel'), style: 'cancel' },
      { text: t('sm_log_out'), style: 'destructive', onPress: () => void signOut() },
    ]);
  const item = (icon: IconName, label: string, to: '/smart/bluetooth' | '/smart/user' | '/smart/app-settings') => (
    <Row key={to} minHeight={72} label={label} onPress={() => router.push(to)}>
      <Round icon={icon} size={44} iconSize={24} />
      <T variant="titleMedium" style={{ flex: 1 }}>{label}</T>
      <SmartIcon name="chevronRight" size={20} color={c.onSurfaceVariant} />
    </Row>
  );
  return (
    <Page hideBack scroll>
      <Header hideBack>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
            <T variant="titleLarge" color={c.onPrimary}>{name.charAt(0).toUpperCase()}</T>
          </View>
          <T variant="titleLarge" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{name}</T>
          {canSignOut ? <IconBtn icon="logout" label={t('sm_log_out')} onPress={confirmSignOut} /> : null}
        </View>
      </Header>
      <FormBox>
        <View style={{ gap: 8 }}>
          <T variant="titleMedium" accessibilityRole="header">{t('sm_my_devices')}</T>
          <StatusCard />
        </View>
        <Group>
          {item('bluetooth', t('sm_bluetooth'), '/smart/bluetooth')}
          {item('user', t('sm_user_info'), '/smart/user')}
          {item('settings', t('sm_settings_help'), '/smart/app-settings')}
        </Group>
      </FormBox>
    </Page>
  );
}
