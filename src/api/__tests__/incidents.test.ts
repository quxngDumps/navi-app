// The shared incident workflow (server: web/incident_events.php), exercised through the fake API.
import { ApiError } from '../errors';
import { FakeApi } from '../fake/fakeApi';
import { DEMO_SUPERVISOR } from '../fake/fakeIncidents';
import { setTestProductVariant } from '@/config/variant';

describe('server incident workflow (fake)', () => {
  beforeEach(() => setTestProductVariant('safety'));
  afterEach(() => setTestProductVariant(null));
  const api = () => new FakeApi({ latency: 0 });

  it('lists only real incidents, unaccepted critical ones first', async () => {
    const open = await api().incidents('open');
    expect(open.length).toBeGreaterThan(0);
    expect(open.every(i => i.lifecycle === 'new' && i.owner === null)).toBe(true);
    expect(open.some(i => i.kind === 'WELFARE_CHECKIN')).toBe(false);
    const severities = open.map(i => i.severity);
    expect(severities.indexOf('warning')).toBeGreaterThanOrEqual(severities.lastIndexOf('critical'));
  });

  it('refuses contact and response before the incident is accepted', async () => {
    const a = api();
    const first = (await a.incidents('open'))[0]!;
    await expect(a.incidentEvent(first.id, { type: 'contact', outcome: 'attempted' })).rejects.toMatchObject({ status: 409 });
  });

  it('accept names the owner once; a second accept changes nothing', async () => {
    const a = api();
    const first = (await a.incidents('open'))[0]!;
    await a.incidentAck(first.id);
    await a.incidentAck(first.id);
    const detail = await a.incident(first.id);
    expect(detail.lifecycle).toBe('acknowledged');
    expect(detail.owner).toBe(DEMO_SUPERVISOR);
    expect(detail.events.filter(e => e.type === 'ack')).toHaveLength(1);
  });

  it('logs a response and contact result on an accepted incident, in order', async () => {
    const a = api();
    const first = (await a.incidents('open'))[0]!;
    await a.incidentAck(first.id);
    await a.incidentEvent(first.id, { type: 'contact', outcome: 'no_answer', who: 'Worker' });
    await a.incidentEvent(first.id, { type: 'response_start', category: 'dispatch', note: 'Sent a colleague' });
    const detail = await a.incident(first.id);
    expect(detail.lifecycle).toBe('responding');
    expect(detail.events.map(e => e.type)).toEqual(['created', 'ack', 'contact', 'response']);
  });

  it('resolving moves it to recent, keeps the outcome, and only notes are allowed afterwards', async () => {
    const a = api();
    const first = (await a.incidents('open'))[0]!;
    await a.incidentResolve(first.id, 'false_alarm', 'Pressed by mistake');
    expect((await a.incidents('open')).some(i => i.id === first.id)).toBe(false);
    const recent = (await a.incidents('recent')).find(i => i.id === first.id)!;
    expect(recent).toMatchObject({ lifecycle: 'resolved', outcome: 'false_alarm', note: 'Pressed by mistake', resolved_by: DEMO_SUPERVISOR });
    await expect(a.incidentEvent(first.id, { type: 'contact', outcome: 'connected' })).rejects.toBeInstanceOf(ApiError);
    await expect(a.incidentEvent(first.id, { type: 'note', note: 'Follow-up' })).resolves.toBeUndefined();
  });

  it('an unknown incident is a 404', async () => {
    await expect(api().incident('999999')).rejects.toMatchObject({ status: 404 });
  });
});
