import { alarmsSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';

import { incidents } from '../incidents';

const NOW = Date.parse('2026-10-24T10:00:00Z');
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const run = (rows: unknown[]) => incidents(alarmsSchema.parse(rows), new Map(), NOW);

afterEach(() => setTestProductVariant(null));

describe('what closes a live emergency', () => {
  it('a real, current SOS_END closes it', () => {
    const [i] = run([{ id: '1', device: 'A', kind: 'SOS', ts: at(-60_000) }, { id: '2', device: 'A', kind: 'SOS_END', ts: at(-30_000) }]).filter(x => x.id === '1');
    expect(i?.state).toBe('closed');
  });

  it('a stored (offline-replayed) or future-stamped end row does not', () => {
    const stored = run([{ id: '1', device: 'A', kind: 'SOS', ts: at(-60_000) }, { id: '2', device: 'A', kind: 'SOS_END', ts: at(-30_000), historical: true }]).find(x => x.id === '1');
    const future = run([{ id: '1', device: 'A', kind: 'SOS', ts: at(-60_000) }, { id: '2', device: 'A', kind: 'SOS_END', ts: at(120_000) }]).find(x => x.id === '1');
    expect(stored?.state).toBe('open');
    expect(future?.state).toBe('open');
  });

  it('device-less rows never close each other', () => {
    const rows = run([{ id: '1', device: null, kind: 'SOS', ts: at(-60_000) }, { id: '2', device: null, kind: 'SOS_END', ts: at(-30_000) }]).find(x => x.id === '1');
    expect(rows?.state).toBe('open');
  });
});
