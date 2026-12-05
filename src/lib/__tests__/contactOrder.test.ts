import { applyContactOrder, closeGaps, contactDropIndex, contactOrder, type EmergencyContact } from '../contactOrder';

const contacts: EmergencyContact[] = [
  { slot: 1, number: '0900000001', label: 'Son', sms: true, call: true },
  { slot: 3, number: '0900000003', label: 'Daughter', sms: false, call: true },
];

it('hit-tests variable-height contact rows instead of assuming a fixed text size', () => {
  const layouts = [{ top: 0, height: 80 }, { top: 80, height: 160 }, { top: 240, height: 80 }];
  expect(contactDropIndex(layouts, 0, 120)).toBe(1);
  expect(contactDropIndex(layouts, 1, 120)).toBe(2);
  expect(contactDropIndex(layouts, 2, -240)).toBe(0);
  expect(contactDropIndex([], 0, 200)).toBe(0);
});

it('moves labels and delivery flags with the person while preserving device slots', () => {
  const next = contactOrder(contacts, 1, 0);
  expect(next.map(c => [c.slot, c.number, c.label, c.sms])).toEqual([[1, '0900000003', 'Daughter', false], [3, '0900000001', 'Son', true]]);
  expect(contacts[0]?.label).toBe('Son');
});

it('serializes slot writes and keeps queued changes pending', async () => {
  const order: number[] = [];
  const result = await applyContactOrder(contacts, contactOrder(contacts, 1, 0), async contact => { order.push(contact.slot); return 'queued'; });
  expect(order).toEqual([1, 3]);
  expect(result.state).toBe('queued');
});

it('compensates all attempted slots after a partial failure and only claims restoration after confirmation', async () => {
  const writes: [number, string, boolean][] = [];
  const result = await applyContactOrder(contacts, contactOrder(contacts, 1, 0), async (contact, restoring) => {
    writes.push([contact.slot, contact.number, restoring]);
    if (contact.slot === 3 && !restoring) throw new Error('synthetic refusal');
    return 'ok';
  });
  expect(result).toMatchObject({ state: 'partial', restored: true, attempted: [1, 3] });
  expect(writes.slice(2)).toEqual([[1, '0900000001', true], [3, '0900000003', true]]);
  const uncertain = await applyContactOrder(contacts, contactOrder(contacts, 1, 0), async (_, restoring) => restoring ? 'queued' : 'wait');
  expect(uncertain).toMatchObject({ state: 'partial', restored: false });
});

it('closes the gap when the first number is removed, so the call order starts at slot 1', () => {
  const after = closeGaps([{ slot: 2, number: '0900000002' }, { slot: 3, number: '0900000003' }, { slot: 1, number: '' }]);
  expect(after).toEqual([{ slot: 1, number: '0900000002' }, { slot: 2, number: '0900000003' }]);
  expect(closeGaps([])).toEqual([]);
});
