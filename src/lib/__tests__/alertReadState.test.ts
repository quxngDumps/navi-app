import { memoryKV } from '@/storage/kv';

import { markAlertRowsRead, unreadAlertCount } from '../alertReadState';

const now = new Date('2026-10-20T12:00:00');
const event = (key: string, hour = 10) => ({ key, ts: new Date(2026, 9, 20, hour).toISOString() });

it('viewing A leaves B unread, including when both devices use the same event ID', () => {
  const kv = memoryKV({ 'alerts.viewedAt': now.toISOString() });
  const items = [event('a41')];
  expect(unreadAlertCount(kv, 'A', items, now)).toBe(1);
  expect(unreadAlertCount(kv, 'B', items, now)).toBe(1);
  markAlertRowsRead(kv, 'A', items, now);
  expect(unreadAlertCount(kv, 'A', items, now)).toBe(0);
  expect(unreadAlertCount(kv, 'B', items, now)).toBe(1);
});

it('viewing a filtered or partially scrolled list acknowledges only its visible rows', () => {
  const kv = memoryKV();
  const rows = [event('a1'), event('a2'), event('z1')];
  markAlertRowsRead(kv, 'A', [rows[0]!], now);
  expect(unreadAlertCount(kv, 'A', rows, now)).toBe(2);
  expect(markAlertRowsRead(kv, 'A', [rows[0]!], now)).toBe(false);
});

it('a late-arriving event stays unread even if its timestamp precedes another viewed event', () => {
  const kv = memoryKV();
  markAlertRowsRead(kv, 'A', [event('a2', 11)], now);
  expect(unreadAlertCount(kv, 'A', [event('a1', 9), event('a2', 11)], now)).toBe(1);
});

it('an empty or failed list does not advance read state and never counts duplicate rows twice', () => {
  const kv = memoryKV();
  expect(markAlertRowsRead(kv, 'A', [], now)).toBe(false);
  expect(unreadAlertCount(kv, 'A', [event('a1'), event('a1')], now)).toBe(1);
});

it('retains unread events across midnight after the first visible event, without importing old history', () => {
  const kv = memoryKV();
  const old = { key: 'a0', ts: new Date(2026, 9, 19, 10).toISOString() };
  markAlertRowsRead(kv, 'A', [event('a1')], now);
  const tomorrow = new Date(2026, 9, 21, 10);
  expect(unreadAlertCount(kv, 'A', [old, event('a1'), event('a2', 11)], tomorrow)).toBe(1);
});

it('keeps the viewed list bounded', () => {
  const kv = memoryKV();
  markAlertRowsRead(kv, 'A', Array.from({ length: 1200 }, (_, i) => event(`a${i}`)), now);
  const stored = JSON.parse(kv.getString('alerts.read.v2.A')!) as { seen: string[] };
  expect(stored.seen).toHaveLength(1000);
  expect(stored.seen.at(-1)).toBe('a1199');
});
