import { profileCompleteness } from '../profile';

it('distinguishes the missing phone number that blocks Call from optional emergency context', () => {
  expect(profileCompleteness({}, 2026)).toEqual({ missing: ['phone', 'fullName', 'birthYear'], blocksCall: true });
  expect(profileCompleteness({ phone: '0900 000 001' }, 2026)).toEqual({ missing: ['fullName', 'birthYear'], blocksCall: false });
  expect(profileCompleteness({ phone: '0900000001', fullName: 'Lan', birthYear: 1954 }, 2026)).toEqual({ missing: [], blocksCall: false });
  expect(profileCompleteness({ phone: 'not a number', birthYear: 2100 }, 2026).blocksCall).toBe(true);
});
