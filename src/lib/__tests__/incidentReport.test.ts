import type { IncidentDetail } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { initI18n, tr } from '@/i18n';

import { duration, incidentRecord, summaryText } from '../incidentReport';
import { summarize } from '../safetySummary';

beforeAll(() => initI18n('en'));
beforeEach(() => setTestProductVariant('safety'));
afterEach(() => setTestProductVariant(null));

const NOW = Date.parse('2026-11-16T12:00:00Z');
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const detail = {
  id: '7', device: 'd1', name: 'BV. Hùng', team: null, phone: null, protocol: 'eview', ts: iso(60), kind: 'FALL', severity: 'critical', lat: 21.03, lon: 105.85,
  ack_at: iso(57), ack_by: 'quan.ly.ca', owner: 'quan.ly.ca', response_at: null, outcome: 'assisted', lifecycle: 'resolved', resolved_at: iso(30), resolved_by: 'quan.ly.ca',
  note: 'Worker was fine', cancelled: false, battery: 80, last_seen: iso(1), position: null,
  events: [
    { id: '3', ts: iso(30), actor: 'quan.ly.ca', type: 'resolve', data: { outcome: 'assisted' } },
    { id: '1', ts: iso(60), actor: 'system', type: 'created', data: null },
    { id: '2', ts: iso(57), actor: 'quan.ly.ca', type: 'ack', data: null },
  ],
} as unknown as IncidentDetail;

describe('shareable records', () => {
  it('formats durations', () => {
    expect(duration(tr as never, null)).toBe('-');
    expect(duration(tr as never, 20_000)).toBe('under 1 min');
    expect(duration(tr as never, 4 * 60_000)).toBe('4 min');
    expect(duration(tr as never, 65 * 60_000)).toBe('1 h 05 min');
  });

  it('writes one incident with who accepted it, how long it took and the timeline in order', () => {
    const text = incidentRecord(tr as never, detail, { name: 'BV. Hùng', place: 'Kho A', team: 'Team 1' });
    expect(text).toContain('Incident record');
    expect(text).toContain('Worker: BV. Hùng, Team 1');
    expect(text).toContain('Location: Kho A');
    expect(text).toMatch(/Accepted: .*quan\.ly\.ca \(3 min\)/);
    expect(text).toMatch(/Closed: .*\(30 min\)/);
    expect(text).toContain('Note: Worker was fine');
    expect(text.indexOf('Alarm recorded')).toBeLessThan(text.indexOf('Incident accepted'));
    expect(text.indexOf('Incident accepted')).toBeLessThan(text.indexOf('Closed, Help reached the worker'));
  });

  it('writes the weekly summary', () => {
    const s = summarize([detail as never], NOW);
    const text = summaryText(tr as never, s, NOW);
    expect(text).toContain('Safety summary');
    expect(text).toContain('Incidents: 1 (Still open: 0)');
    expect(text).toContain('Time to accept (median): 3 min');
    expect(text).toContain('Fall: 1');
  });

  it('says the false-alarm share is of closed incidents', () => {
    const s = summarize([detail as never], NOW);
    const text = summaryText(tr as never, { ...s, total: 11, resolved: 8, falseAlarms: 5, falseAlarmRate: 5 / 8 }, NOW);
    expect(text).toContain('False alarms: 5 of 8 closed (63%)');
    expect(summaryText(tr as never, { ...s, falseAlarms: 0, falseAlarmRate: null }, NOW)).toContain('False alarms: 0');
  });
});
