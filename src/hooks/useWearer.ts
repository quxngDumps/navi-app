// How a watch's wearer is shown: the local profile (nickname "Mẹ", full name, age, photo, phone) on top of the
// server's watch name, falling back to "Đồng hồ 1234".
import { useTranslation } from 'react-i18next';

import { demoPhotoFor } from '@/api/fake/demoPhotos';
import type { Device } from '@/api/schemas';
import { isSafetyVariant } from '@/config/variant';
import { watchName } from '@/lib/format';
import { ageFrom } from '@/lib/status';
import { wearerColor, wearerDetail } from '@/lib/wearerIdentity';
import { useProfiles } from '@/state/profiles';

export function useWearer(d: (Pick<Device, 'id' | 'name'> & Partial<Pick<Device, 'protocol' | 'role' | 'site' | 'phone' | 'team'>>) | null | undefined) {
  const { t } = useTranslation();
  const p = useProfiles();
  const w = d ? p.wearers[d.id] ?? {} : {};
  const name = w.nickname?.trim() || (d ? watchName(t, d) : '');
  const safety = isSafetyVariant();
  const age = ageFrom(w.birthYear);
  const role = w.role?.trim() || (d as unknown as { role?: string })?.role?.trim();
  const site = w.site?.trim() || (d as unknown as { site?: string })?.site?.trim();
  const team = (d as unknown as { team?: string | null })?.team?.trim();
  const parts = safety
    ? [role, site, team, w.fullName?.trim()].filter(Boolean)
    : [w.fullName?.trim(), age !== null ? t('age_n', { n: age }) : null].filter(Boolean);
  return {
    name,
    subtitle: parts.length ? parts.join(', ') : null,
    // A photo the supervisor chose wins; the demo's stock portrait only fills the gap.
    photo: w.photo ?? (d ? demoPhotoFor(d.id) : undefined),
    // The server's number for the holder is the fallback, so a supervisor's own phone never blocks a call it could make.
    phone: w.phone?.trim() || (d as unknown as { phone?: string | null })?.phone?.trim() || null,
    profile: w,
    color: wearerColor(d?.id ?? '', w.color),
    identity: d ? (safety && parts.length ? parts.join(', ') : wearerDetail(t, d, w)) : '',
  };
}

export function useMyName(): string | null {
  return useProfiles().me.name ?? null;
}
