// Describe reported evidence; an empty alert response cannot establish personal safety.
import { useTranslation } from 'react-i18next';

import type { Device } from '@/api/schemas';
import { kindSeverity, kindText, splitKinds } from '@/lib/alarms';
import { isRadar } from '@/lib/family';
import { ago } from '@/lib/format';
import type { WatchStatus } from '@/lib/status';

export function useStatusText(s: WatchStatus, d: Device, name: string, check: { available: boolean; failed: boolean; checkedAt: number }): { title: string; detail: string } {
  const { t } = useTranslation();
  const updated = t('last_contact', { ago: ago(t, d.last_seen) });
  switch (s.key) {
    case 'alert': {
      const kinds = splitKinds(s.alarm?.kind);
      const kind = kinds.includes('SOS') ? 'SOS' : kinds.find(k => kindSeverity(k) === 'critical') ?? 'UNKNOWN';
      const title = t(isRadar(d) ? 'home_critical_report_room' : 'home_critical_report', { name, event: kindText(t, kind) });
      return { title, detail: ago(t, s.alarm?.ts) };
    }
    case 'acknowledged':
      return { title: t('incident_handling_name', { name }), detail: `${ago(t, s.alarm?.ts)}, ${t('handling_note')}` };
    case 'offline':
      return { title: t('st_offline'), detail: t('last_contact', { ago: ago(t, d.last_seen) }) };
    case 'removed':
      return { title: t('st_removed', { name }), detail: ago(t, s.alarm?.ts) };
    case 'lowbat':
      return { title: t('st_lowbat', { n: d.battery ?? 0 }), detail: updated };
    case 'outside':
      return { title: t('home_outside_report'), detail: t('home_location_age', { ago: ago(t, d.position?.ts) }) };
    default:
      if (!d.online) return { title: t('st_offline'), detail: updated };
      if (check.failed) return { title: t('home_alerts_failed'), detail: check.checkedAt ? t('home_alerts_checked', { ago: ago(t, new Date(check.checkedAt).toISOString()) }) : t('home_alerts_retry') };
      if (!check.available) return { title: t('home_alerts_checking'), detail: t('home_alerts_wait') };
      return { title: t('home_no_urgent_reports'), detail: check.checkedAt ? t('home_alerts_checked', { ago: ago(t, new Date(check.checkedAt).toISOString()) }) : t('home_alerts_wait') };
  }
}
