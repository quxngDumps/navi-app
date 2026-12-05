import { missingPhoneIds } from '../profile';

jest.mock('@/config/variant', () => ({ isSafetyVariant: () => true }));

it('lists workers whose profile has no callable phone number', () => {
  const wearers = { a: { phone: '0912345678' }, b: { phone: 'abc' }, c: {} } as never;
  expect(missingPhoneIds(['a', 'b', 'c', 'd'], wearers)).toEqual(['b', 'c', 'd']);
});
