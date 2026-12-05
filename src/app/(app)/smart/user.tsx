// User Info: who is signed in, and log out.
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useAccount, useSession } from '@/session/session';
import { ChoiceRow, FormBox, Group, Page, SaveButton } from '@/smart/kit';

export default function SmartUser() {
  const { t } = useTranslation();
  const { account } = useAccount();
  const { session, signOut } = useSession();
  const real = session.status === 'signedIn' && session.mode === 'real';
  const confirm = () =>
    Alert.alert(t('sm_log_out'), t('sm_log_out_q'), [
      { text: t('sm_cancel'), style: 'cancel' },
      { text: t('sm_log_out'), style: 'destructive', onPress: () => void signOut() },
    ]);
  return (
    <Page title={t('sm_user_info')}>
      <FormBox>
        <Group>
          <ChoiceRow label={t('sm_name')} value={account?.name || t('sm_demo_user')} />
          <ChoiceRow label={t('sm_username')} value={account?.user ?? '—'} />
          <ChoiceRow label={t('sm_role')} value={account ? t(`sm_role_${account.role}`) : '—'} />
          {real ? <ChoiceRow label={t('sm_server')} value={session.server ? t('navicare_server') : '—'} /> : null}
        </Group>
        {session.status === 'signedIn' && session.mode !== 'fake' ? <SaveButton label={t('sm_log_out')} tone="error" onPress={confirm} /> : null}
      </FormBox>
    </Page>
  );
}
