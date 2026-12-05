import { useTranslation } from 'react-i18next';

import type { Incident } from '@/lib/incidents';

import { Chip } from './ui';

export function IncidentChip({ incident }: { incident: Incident }) {
  const { t } = useTranslation();
  // A case a person closed says how it ended ("Assisted"), not just that it did ("Ended").
  const outcome = incident.state === 'closed' ? incident.server?.outcome : null;
  const label = outcome ? t(`inc_out_${outcome}` as 'inc_out_other', { defaultValue: t('incident_closed') }) : t(`incident_${incident.state}`);
  return <Chip label={label} tone={incident.state === 'open' ? 'danger' : 'neutral'} />;
}
