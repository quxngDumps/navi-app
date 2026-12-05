// Navi Beacon / Navi Wi-Fi entries change on screen first; these keep the cached list right while the server catches up.
import { freeSlot, removeAnchor, upsertAnchor, withAnchorId, type AnchorEntry } from '../anchorCache';

const office: AnchorEntry = { id: '7', mac: 'DC:A6:32:10:20:01', name: 'Office', lat: 21, lon: 105 };

it('adds a new entry at once and gives it the server id when the save returns', () => {
  const added = upsertAnchor([office], { mac: 'aa:bb:cc:dd:ee:ff', name: 'Gate', lat: 0, lon: 0 });
  expect(added.map(a => [a.id, a.name])).toEqual([['7', 'Office'], [undefined, 'Gate']]);
  expect(withAnchorId(added, 'AA:BB:CC:DD:EE:FF', '8')?.find(a => a.name === 'Gate')?.id).toBe('8');
});

it('edits in place, keeping the id, even when the MAC itself changed', () => {
  const edited = upsertAnchor([office], { id: '7', mac: '11:22:33:44:55:66', name: 'Office 2' }, office.mac);
  expect(edited).toEqual([{ id: '7', mac: '11:22:33:44:55:66', name: 'Office 2', lat: 21, lon: 105 }]);
});

it('removes by MAC whatever its case', () => {
  expect(removeAnchor([office], 'dc:a6:32:10:20:01')).toEqual([]);
});

it('picks a free device slot counting reported, queued and pending slots, and says when the device is full', () => {
  expect(freeSlot(10, [0, 1, 3])).toBe(2);
  expect(freeSlot(3, [0, 1, 2])).toBeNull();
});
