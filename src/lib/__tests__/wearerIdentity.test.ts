import { devicesSchema } from '@/api/schemas';
import { tFor } from '@/test/t';
import { palettes } from '@/theme';

import { avatarForeground, duplicateWearers, wearerColor, wearerDetail, WEARER_COLORS } from '../wearerIdentity';

const t = tFor('en');
const devices = devicesSchema.parse([{ id: 'A1234', name: 'Mum' }, { id: 'B5678', name: 'Father' }]);

it('assigns a stable token from six existing colors and preserves an explicit choice', () => {
  expect(new Set(WEARER_COLORS).size).toBe(6);
  expect(wearerColor('A1234')).toBe(wearerColor('A1234'));
  for (const token of WEARER_COLORS) {
    expect(wearerColor('A1234', token)).toBe(token);
    expect(palettes.light[token]).toMatch(/^#/);
    expect(palettes.dark[token]).toMatch(/^#/);
  }
});

it('detects duplicate displayed names across local and server names, ignoring case/space', () => {
  expect(duplicateWearers(t, devices, { B5678: { nickname: '  mum  ' } }, 'MUM', 'A1234').map(d => d.id)).toEqual(['B5678']);
  expect(duplicateWearers(t, devices, {}, 'Father', 'A1234').map(d => d.id)).toEqual(['B5678']);
  expect(duplicateWearers(t, devices, {}, '', 'A1234')).toEqual([]);
  expect(duplicateWearers(t, devices, {}, 'Mum', 'A1234')).toEqual([]);
});

it('uses full names or an explicit device suffix as a second identity cue', () => {
  expect(wearerDetail(t, devices[0]!, { fullName: '  Lan Nguyen  ' })).toBe('Lan Nguyen');
  expect(wearerDetail(t, devices[0]!, {})).toBe('Watch …1234');
  expect(wearerDetail(t, { ...devices[0]!, protocol: 'eview' }, {})).toBe('Device …1234');
});

it('shows a team that matches the site or role once', () => {
  expect(wearerDetail(t, { ...devices[0]!, team: 'Tổ Bảo trì', site: undefined }, { site: 'tổ bảo trì' })).toBe('tổ bảo trì');
  expect(wearerDetail(t, { ...devices[0]!, team: 'Kho A' }, { role: 'Thợ điện' })).toBe('Thợ điện, Kho A');
});

it('keeps initials at a contrast ratio of at least 4.5 on every palette fill in both themes', () => {
  const luminance = (color: string) => {
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
  };
  for (const colors of Object.values(palettes)) for (const token of WEARER_COLORS) {
    const a = luminance(colors[token]), b = luminance(avatarForeground(colors[token]));
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});
