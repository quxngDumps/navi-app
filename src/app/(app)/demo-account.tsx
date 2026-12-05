// Demo and fake builds only: sign in as the sample account of another role, to see the app as that role would.
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { DEMO_ROLES, type DemoRoleKey } from '@/api/fake/demoAccounts';
import { FakeApi } from '@/api/fake/fakeApi';
import { Avatar } from '@/components/parts';
import { PhIcon } from '@/components/safety/PhIcon';
import { SafetyCard, SafetyScreen, SafetyStackHeader } from '@/components/safety/SafetyChrome';
import { Banner, Txt } from '@/components/ui';
import type { StringKey } from '@/i18n';
import { useAccount, useSession } from '@/session/session';
import { useTheme } from '@/theme';

const ROLE_NAME: Record<DemoRoleKey, StringKey> = { platform: 'demo_role_platform', admin: 'role_admin', operator: 'role_operator', team_lead: 'role_manager' };
const ROLE_NOTE: Record<DemoRoleKey, StringKey> = {
  platform: 'demo_role_platform_d',
  admin: 'demo_role_admin_d',
  operator: 'demo_role_operator_d',
  team_lead: 'demo_role_team_lead_d',
};

export default function DemoAccount() {
  const { t } = useTranslation();
  const { c } = useTheme();
  const { session, setDemoAccount } = useSession();
  const { account } = useAccount();
  const active: DemoRoleKey = DEMO_ROLES.find(r => r.account.user === account?.user && !!r.account.demo === !!account?.demo)?.key ?? 'platform';
  const available = session.status === 'signedIn' && session.api instanceof FakeApi;

  return (
    <SafetyScreen header={<SafetyStackHeader title={t('demo_account_title')} />}>
      {!available ? null : (
        <>
          <Banner tone="info" text={t('demo_account_note')} />
          <SafetyCard>
            {DEMO_ROLES.map((r, i) => {
              const selected = r.key === active;
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${r.account.name}, ${t(ROLE_NAME[r.key])}`}
                  onPress={() => void setDemoAccount(r.key)}
                  style={[
                    styles.row,
                    selected && { backgroundColor: c.accentWeak },
                  ]}
                  className="active:opacity-75"
                >
                  <Avatar name={r.account.name} size={40} />
                  <View style={styles.flex}>
                    <Txt weight="semibold" numberOfLines={1} style={{ color: c.title }}>{r.account.name}</Txt>
                    <Txt variant="caption" weight="medium" style={{ color: c.title, fontSize: 12.5 }}>{t(ROLE_NAME[r.key])}</Txt>
                    <Txt variant="caption" style={{ color: c.text2, fontSize: 12.5 }}>{t(ROLE_NOTE[r.key])}</Txt>
                  </View>
                  <View style={[styles.radio, { borderColor: selected ? c.accent : c.borderStrong, backgroundColor: selected ? c.accent : c.surface }]}>
                    {selected ? <PhIcon name="check" size={12} color={c.onAccent} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </SafetyCard>
        </>
      )}
    </SafetyScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0, gap: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
