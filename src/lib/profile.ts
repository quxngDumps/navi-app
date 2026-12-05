import { isSafetyVariant } from '@/config/variant';
import type { WearerProfile } from '@/state/profiles';

import { cleanPhone, isPhone } from './watchSettings';

export function profileCompleteness(profile: WearerProfile, year = new Date().getFullYear()) {
  if (isSafetyVariant()) {
    const missing: ('phone' | 'fullName' | 'role' | 'site')[] = [];
    if (!profile.phone || !isPhone(cleanPhone(profile.phone))) missing.push('phone');
    if (!profile.fullName?.trim()) missing.push('fullName');
    if (!profile.role?.trim()) missing.push('role');
    if (!profile.site?.trim()) missing.push('site');
    return { missing, blocksCall: missing.includes('phone') };
  }
  const missing: ('phone' | 'fullName' | 'birthYear')[] = [];
  if (!profile.phone || !isPhone(cleanPhone(profile.phone))) missing.push('phone');
  if (!profile.fullName?.trim()) missing.push('fullName');
  if (!profile.birthYear || profile.birthYear <= 1900 || profile.birthYear > year) missing.push('birthYear');
  return { missing, blocksCall: missing.includes('phone') };
}

/** Workers a supervisor cannot call yet: no valid phone number in their profile. */
export function missingPhoneIds(ids: string[], wearers: Record<string, WearerProfile>, devices: { id: string; phone?: string | null }[] = []): string[] {
  // The server's phone for the holder counts, so a worker with a number on the server is never reported as missing one.
  return ids.filter(id => profileCompleteness({ ...(wearers[id] ?? {}), phone: wearers[id]?.phone?.trim() || devices.find(d => d.id === id)?.phone?.trim() || undefined }).blocksCall);
}
