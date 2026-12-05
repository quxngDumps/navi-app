// Platform accounts pick which company they are looking at (X-Company). Everyone else never reaches this screen.
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { QueryRecovery } from '@/components/QueryRecovery';
import { toast } from '@/components/Toast';
import { Banner, Txt } from '@/components/ui';
import { useCompanies } from '@/hooks/queries';
import { GroupCard, ListRow, Screen, TopBar } from '@/components/parts';
import { errorMessage } from '@/lib/format';
import { useAccount, useSession } from '@/session/session';

export default function CompanyView() {
  const { t } = useTranslation();
  const { platform, viewCompany } = useAccount();
  const { setViewCompany } = useSession();
  const q = useCompanies(platform);

  const pick = async (id: number | null) => {
    try {
      await setViewCompany(id);
      router.back();
    } catch (e) {
      toast(errorMessage(t, e), true);
    }
  };

  // Only a platform account may switch company; anyone else who reaches this link sees why, not a list that does nothing.
  if (!platform) return <Screen header={<TopBar title={t('company_view')} />}><Banner text={t('settings_not_allowed')} /></Screen>;

  return (
    <Screen header={<TopBar title={t('company_view')} />}>
      <Txt variant="caption" muted>{t('company_view_note')}</Txt>
      {q.isError ? <QueryRecovery error={q.error} retry={() => void q.refetch()} busy={q.isFetching} /> : null}
      {q.isLoading ? <Txt muted>{t('company_loading')}</Txt> : null}
      <GroupCard>
        <ListRow first icon={viewCompany === null ? 'check-circle-outline' : 'domain'} label={t('company_all')} onPress={() => void pick(null)} />
        {(q.data ?? []).map(c => (
          <ListRow key={c.id} icon={viewCompany === c.id ? 'check-circle-outline' : 'domain'} label={c.name}
            detail={t('company_counts', { teams: c.teams ?? 0, devices: c.devices ?? 0, people: c.people ?? 0 })} onPress={() => void pick(c.id)} />
        ))}
      </GroupCard>
    </Screen>
  );
}
