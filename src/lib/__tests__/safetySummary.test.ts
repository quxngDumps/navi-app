import type { ServerIncident } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';

import { classify, median, summarize } from '../safetySummary';

beforeEach(() => setTestProductVariant('safety'));
afterEach(() => setTestProductVariant(null));

const NOW = Date.parse('2026-11-16T12:00:00Z');
const min = (n: number) => n * 60_000;
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const inc = (o: Partial<ServerIncident> & { id: string }): ServerIncident => ({
  device: 'd1', name: 'A', team: null, phone: null, protocol: 'eview', ts: at(min(60)), kind: 'FALL', severity: 'critical', lat: null, lon: null,
  ack_at: null, ack_by: null, owner: null, response_at: null, outcome: null, lifecycle: 'new', resolved_at: null, resolved_by: null, note: null, cancelled: false, ...o,
} as ServerIncident);

describe('safety summary', () => {
  it('has a median that copes with empty, odd and even lists', () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([2, 4])).toBe(3);
  });

  it('sorts incidents into sos, fall, worker safety and other', () => {
    expect(classify('SOS')).toBe('sos');
    expect(classify('FALL')).toBe('fall');
    expect(classify('NO_MOTION')).toBe('worker');
    expect(classify('LOW_BATT')).toBe('other');
  });

  it('counts real incidents only, within 7 days, with outcomes and a false alarm rate', () => {
    const rows = [
      inc({ id: '1', ts: at(min(120)), ack_at: at(min(118)), lifecycle: 'resolved', resolved_at: at(min(100)), outcome: 'assisted' }),
      inc({ id: '2', ts: at(min(200)), ack_at: at(min(190)), lifecycle: 'resolved', resolved_at: at(min(180)), outcome: 'false_alarm', device: 'd2', name: 'B' }),
      inc({ id: '3', kind: 'LOW_BATT', severity: 'warning' }),
      inc({ id: '4', ts: at(8 * 86400_000) }),
      inc({ id: '5', ts: at(min(30)), kind: 'SOS' }),
    ];
    const s = summarize(rows, NOW);
    expect(s.total).toBe(3);
    expect(s.open).toBe(1);
    expect(s.unaccepted).toBe(1);
    expect(s.resolved).toBe(2);
    expect(s.falseAlarms).toBe(1);
    expect(s.falseAlarmRate).toBe(0.5);
    expect(s.medianAcceptMs).toBe(min(6)); // 2 and 10 minutes
    expect(s.medianResolveMs).toBe(min(20)); // both took 20 minutes
    expect(s.outcomes.map(o => o.outcome).sort()).toEqual(['assisted', 'false_alarm']);
  });

  it('flags slow and still-unaccepted emergencies', () => {
    const rows = [
      inc({ id: 'fast', ts: at(min(50)), ack_at: at(min(49)), lifecycle: 'acknowledged' }),
      inc({ id: 'slow', ts: at(min(50)), ack_at: at(min(40)), lifecycle: 'acknowledged' }),
      inc({ id: 'waiting', ts: at(min(20)) }),
      inc({ id: 'fresh', ts: at(min(1)) }),
    ];
    expect(summarize(rows, NOW).slow.map(x => x.id).sort()).toEqual(['slow', 'waiting']);
  });

  it('groups by team and lists workers with repeat incidents', () => {
    const rows = [inc({ id: '1' }), inc({ id: '2' }), inc({ id: '3', device: 'd2', name: 'B' })];
    const s = summarize(rows, NOW, d => (d === 'd1' ? 'Team 1' : 'Team 2'));
    expect(s.teams.map(x => [x.team, x.total])).toEqual([['Team 1', 2], ['Team 2', 1]]);
    expect(s.repeat).toEqual([{ device: 'd1', name: 'A', n: 2 }]);
  });

  it('reports nothing for an empty week without dividing by zero', () => {
    const s = summarize([], NOW);
    expect(s.total).toBe(0);
    expect(s.falseAlarmRate).toBeNull();
    expect(s.medianAcceptMs).toBeNull();
  });
});
