import { alarmSchema, serverIncidentSchema, type ServerIncident } from '@/api/schemas';
import { incidents, overlayServerIncidents, registerServerOverlay } from '@/lib/incidents';

const alarm = (id: string, minutesAgo: number, kind = 'SOS') =>
  alarmSchema.parse({ id, device: 'd1', ts: new Date(Date.now() - minutesAgo * 60_000).toISOString(), kind, lat: 21, lon: 105, historical: 0 });
const row = (id: string, patch: Record<string, unknown> = {}): ServerIncident =>
  serverIncidentSchema.parse({ id, device: 'd1', ts: new Date().toISOString(), kind: 'SOS', severity: 'critical', lifecycle: 'new', ...patch });

describe('overlayServerIncidents', () => {
  it('keeps an unresolved incident open past the 2-hour phone expiry', () => {
    const local = incidents([alarm('1', 5 * 60)], new Map());
    expect(local[0]?.state).toBe('closed'); // phone rule: expired
    const out = overlayServerIncidents(local, new Map([['1', row('1')]]));
    expect(out[0]).toMatchObject({ state: 'open' });
    expect(out[0]?.closedReason).toBeUndefined();
  });

  it('an accepted or responding incident is acknowledged, with its owner', () => {
    const local = incidents([alarm('1', 5), alarm('2', 5)], new Map());
    const out = overlayServerIncidents(local, new Map([
      ['1', row('1', { lifecycle: 'acknowledged', owner: 'minh' })],
      ['2', row('2', { lifecycle: 'responding', owner: 'lan' })],
    ]));
    expect(out.map(i => i.state)).toEqual(['acknowledged', 'acknowledged']);
    expect(out.find(i => i.id === '1')?.server?.owner).toBe('minh');
  });

  it('resolved: a false alarm stays distinguishable from other outcomes', () => {
    const local = incidents([alarm('1', 5), alarm('2', 5)], new Map());
    const out = overlayServerIncidents(local, new Map([
      ['1', row('1', { lifecycle: 'resolved', outcome: 'false_alarm' })],
      ['2', row('2', { lifecycle: 'resolved', outcome: 'assisted' })],
    ]));
    expect(out.find(i => i.id === '1')?.state).toBe('false_alarm');
    expect(out.find(i => i.id === '2')?.state).toBe('closed');
  });

  it('an incident the server does not know keeps its phone state, never all clear', () => {
    const local = incidents([alarm('9', 5)], new Map());
    expect(overlayServerIncidents(local, new Map())[0]?.state).toBe('open');
  });

  it('ignores a server row for another device with the same id', () => {
    const local = incidents([alarm('1', 5)], new Map());
    expect(overlayServerIncidents(local, new Map([['1', row('1', { device: 'other', lifecycle: 'resolved' })]]))[0]?.state).toBe('open');
  });
});

describe('registered server overlay', () => {
  afterEach(() => registerServerOverlay(null));
  it('applies to every caller of incidents()', () => {
    registerServerOverlay(() => new Map([['1', row('1', { lifecycle: 'acknowledged', owner: 'minh' })]]));
    expect(incidents([alarm('1', 5 * 60)], new Map())[0]).toMatchObject({ state: 'acknowledged' });
  });
  it('null means the phone rules apply', () => {
    registerServerOverlay(() => null);
    expect(incidents([alarm('1', 5 * 60)], new Map())[0]?.state).toBe('closed');
  });
});
