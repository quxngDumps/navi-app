import type { Device } from '@/api/schemas';
import type { WearerProfile } from '@/state/profiles';

import { watchName, type T } from './format';

export const WEARER_COLORS = ['accent', 'link', 'ok', 'warn', 'sos', 'text2'] as const;
export type WearerColor = typeof WEARER_COLORS[number];

export function wearerColor(id: string, color?: WearerColor): WearerColor {
  if (color && WEARER_COLORS.includes(color)) return color;
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return WEARER_COLORS[hash % WEARER_COLORS.length]!;
}

export const wearerName = (t: T, d: Pick<Device, 'id' | 'name' | 'protocol'>, profiles: Record<string, WearerProfile>) =>
  profiles[d.id]?.nickname?.trim() || watchName(t, d);

export const wearerDetail = (t: T, d: Pick<Device, 'id'> & Partial<Pick<Device, 'protocol' | 'role' | 'site' | 'team'>>, profile: WearerProfile) => {
  const role = profile.role?.trim() || (d as unknown as { role?: string })?.role?.trim();
  const site = profile.site?.trim() || (d as unknown as { site?: string })?.site?.trim();
  const team = (d as unknown as { team?: string | null })?.team?.trim();
  // Team and site are often the same name: show a repeated value once.
  const parts: string[] = [];
  for (const x of [role, site, team]) {
    if (x && !parts.some(p => p.toLocaleLowerCase() === x.toLocaleLowerCase())) parts.push(x);
  }
  const safetyDesc = parts.join(', ');
  if (safetyDesc) return safetyDesc;
  return profile.fullName?.trim() || t(d.protocol === 'eview' ? 'wearer_device_suffix' : d.protocol === 'radar' ? 'wearer_room_suffix' : 'wearer_watch_suffix', { n: d.id.slice(-4) });
};

export function duplicateWearers(t: T, devices: Device[], profiles: Record<string, WearerProfile>, name: string, except?: string): Device[] {
  const normalize = (s: string) => s.trim().normalize('NFC').toLocaleLowerCase();
  const target = normalize(name);
  return target ? devices.filter(d => d.id !== except && normalize(wearerName(t, d, profiles)) === target) : [];
}

/** Contrast-safe initial on any of the six existing token fills, in either theme. */
export function avatarForeground(fill: string): string {
  const channels = [1, 3, 5].map(i => parseInt(fill.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  return luminance > 0.179 ? '#000000' : '#FFFFFF';
}
