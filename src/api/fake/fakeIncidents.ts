// The tracker server's incident workflow (web/incidents.php, web/incident_events.php) for the fake API: which alarms are
// incidents, who accepted them, the append-only timeline, and how they are resolved. State lives in memory.
import type { IncidentEventInput, IncidentOutcome } from '../client';
import { ApiError } from '../errors';
import type { RawRow } from './fixtures';

const INFO = ['ENTER_FENCE', 'POWER_ON', 'GEO_IN', 'WELFARE_CHECKIN', 'WELFARE_CHECKOUT', 'AT_HOME', 'NO_MOTION_END', 'MOTION_END'];
const WINDOW_MS = 7 * 86400_000;
/** The signed-in supervisor in demo mode: the server records the real account name here. */
export const DEMO_SUPERVISOR = 'quan.ly.ca';

const parts = (kind: string) => kind.split(',').map(p => p.trim()).filter(p => p && !/_(END|CANCEL)$/.test(p) && !INFO.includes(p));
const severity = (kind: string): 'critical' | 'warning' | null => {
  const p = parts(kind);
  if (!p.length) return null;
  return p.some(k => /^(SOS|FALL|NO_MOTION)/.test(k)) ? 'critical' : 'warning';
};

export type State = { ack_at?: string; ack_by?: string; owner?: string; response_at?: string; resolved_at?: string; resolved_by?: string; outcome?: string; note?: string };
export type Event = { id: string; ts: string; actor: string; type: string; data: Record<string, unknown> | null };

export class FakeIncidents {
  private state = new Map<string, State>();
  private events = new Map<string, Event[]>();
  private seq = 0;
  /** Who the workflow records as acting: the signed-in demo account (the seeded history keeps its own names). */
  actor = DEMO_SUPERVISOR;

  constructor(private readonly alarms: () => RawRow[], private readonly devices: () => RawRow[], private readonly now: () => number) {}

  /** Demo history: incidents that were already handled before this session, with their timeline. */
  seed(entries: { id: string; state: State; events: Event[] }[]) {
    for (const e of entries) {
      this.state.set(e.id, e.state);
      this.events.set(e.id, e.events);
    }
  }

  private iso() { return new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  private lifecycle(s: State) { return s.resolved_at ? 'resolved' : s.response_at ? 'responding' : s.ack_at ? 'acknowledged' : 'new'; }

  private row(a: RawRow) {
    const s = this.state.get(String(a.id)) ?? {};
    const d = this.devices().find(x => x.id === a.device);
    return {
      id: a.id, device: a.device, name: d?.name ?? null, team: null, phone: null, protocol: d?.protocol ?? null,
      ts: a.ts, kind: a.kind, severity: severity(String(a.kind)), lat: a.lat, lon: a.lon,
      ack_at: s.ack_at ?? null, ack_by: s.ack_by ?? null, owner: s.owner ?? null, response_at: s.response_at ?? null,
      outcome: s.outcome ?? null, lifecycle: this.lifecycle(s), resolved_at: s.resolved_at ?? null, resolved_by: s.resolved_by ?? null,
      note: s.note ?? null, cancelled: false,
    };
  }

  private incidentAlarms() {
    const since = this.now() - WINDOW_MS;
    return this.alarms().filter(a => !Number(a.historical) && Date.parse(String(a.ts)) >= since && severity(String(a.kind)) !== null);
  }

  list(scope: 'open' | 'recent') {
    const rows = this.incidentAlarms().map(a => this.row(a)).filter(r => (scope === 'recent' ? r.resolved_at : !r.resolved_at));
    return scope === 'recent'
      ? rows.sort((a, b) => String(b.resolved_at).localeCompare(String(a.resolved_at)))
      : rows.sort((a, b) => Number(a.ack_at !== null) - Number(b.ack_at !== null) || Number(b.severity === 'critical') - Number(a.severity === 'critical') || String(b.ts).localeCompare(String(a.ts)));
  }

  private find(id: string) {
    const a = this.incidentAlarms().find(x => String(x.id) === id);
    if (!a) throw new ApiError('http', 'unknown incident', 404);
    return a;
  }

  detail(id: string) {
    const a = this.find(id);
    const d = this.devices().find(x => x.id === a.device);
    return { ...this.row(a), battery: d?.battery ?? null, last_seen: d?.last_seen ?? null, position: null,
      events: [{ id: '0', ts: a.ts, actor: 'system', type: 'created', data: { kind: a.kind } }, ...(this.events.get(id) ?? [])] };
  }

  private add(id: string, type: string, data: Record<string, unknown> | null = null) {
    const list = this.events.get(id) ?? [];
    list.push({ id: String(++this.seq), ts: this.iso(), actor: this.actor, type, data });
    this.events.set(id, list);
  }

  ack(id: string) {
    this.find(id);
    const s = this.state.get(id) ?? {};
    // Someone else got there first: the server answers 409 and names them.
    if (s.ack_at && s.ack_by !== this.actor && !s.resolved_at) {
      throw new ApiError('http', 'already_accepted', 409, null, { error: 'already_accepted', owner: s.owner ?? s.ack_by, ack_at: s.ack_at });
    }
    if (!s.ack_at) {
      this.state.set(id, { ...s, ack_at: this.iso(), ack_by: this.actor, owner: this.actor });
      this.add(id, 'ack');
    }
  }

  event(id: string, input: IncidentEventInput) {
    this.find(id);
    const s = this.state.get(id) ?? {};
    if (input.type === 'note') {
      if (!input.note.trim()) throw new ApiError('http', 'note required', 400);
      return this.add(id, 'note', { note: input.note });
    }
    if (s.resolved_at) throw new ApiError('http', 'incident already resolved', 409);
    if (!s.ack_at) throw new ApiError('http', 'accept the incident first', 409);
    if (input.type === 'contact') return this.add(id, 'contact', { outcome: input.outcome, who: input.who ?? null, note: input.note ?? null });
    if (input.type === 'response_start') {
      const first = !s.response_at;
      if (first) this.state.set(id, { ...s, response_at: this.iso() });
      return this.add(id, 'response', { category: input.category, note: input.note ?? null, first });
    }
    this.state.set(id, { ...s, owner: input.to });
    return this.add(id, 'transfer', { to: input.to, note: input.note ?? null });
  }

  resolve(id: string, outcome: IncidentOutcome, note?: string) {
    this.find(id);
    const s = this.state.get(id) ?? {};
    if (s.resolved_at) return;
    const now = this.iso();
    this.state.set(id, { ...s, ack_at: s.ack_at ?? now, ack_by: s.ack_by ?? this.actor, owner: s.owner ?? this.actor, resolved_at: now, resolved_by: this.actor, outcome, note: note?.trim() || undefined });
    this.add(id, 'resolve', { outcome, note: note?.trim() || null });
  }
}
