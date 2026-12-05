import { profileCompleteness } from '../profile';

it('distinguishes the missing phone number that blocks Call from the optional worker details', () => {
  expect(profileCompleteness({}, 2026)).toEqual({ missing: ['phone', 'fullName', 'role', 'site'], blocksCall: true });
  expect(profileCompleteness({ phone: '0900 000 001' }, 2026)).toEqual({ missing: ['fullName', 'role', 'site'], blocksCall: false });
  expect(profileCompleteness({ phone: '0900000001', fullName: 'Lan', role: 'Thợ hàn', site: 'Xưởng 2' }, 2026)).toEqual({ missing: [], blocksCall: false });
  expect(profileCompleteness({ phone: 'not a number' }, 2026).blocksCall).toBe(true);
});
