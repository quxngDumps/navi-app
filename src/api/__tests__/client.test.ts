/// <reference types="node" />
import { base64, basicAuth, utf8Bytes } from '../base64';
import { HttpApi } from '../client';
import { ApiError } from '../errors';

const creds = { server: 'https://example.test/', username: 'bà', password: 'mật khẩu:1' };

type Call = { url: string; init: RequestInit };

function mockFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url, init);
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('base64 / basic auth', () => {
  it.each(['', 'a', 'ab', 'abc', 'user:pass', 'bà:mật khẩu', '😀:x'])('matches Buffer for %p', s => {
    expect(base64(utf8Bytes(s))).toBe(Buffer.from(s, 'utf8').toString('base64'));
  });

  it('encodes user:password as UTF-8', () => {
    expect(basicAuth('bà', 'mật')).toBe('Basic ' + Buffer.from('bà:mật', 'utf8').toString('base64'));
  });
});

describe('HttpApi', () => {
  it('sends Basic auth preemptively on every request and trims the server URL', async () => {
    const m = mockFetch(() => json([]));
    const api = new HttpApi(creds, m.fetch);
    await api.devices();
    await api.zones();
    expect(m.calls.map(c => c.url)).toEqual(['https://example.test/api/devices', 'https://example.test/api/zones']);
    for (const c of m.calls) {
      expect((c.init.headers as Record<string, string>).Authorization).toBe(basicAuth(creds.username, creds.password));
      expect(c.init.method).toBe('GET');
    }
  });

  it('maps 401 with an empty body to an auth error without parsing', async () => {
    const m = mockFetch(() => new Response('', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="restricted"' } }));
    await expect(new HttpApi(creds, m.fetch).devices()).rejects.toMatchObject({ kind: 'auth', status: 401 });
  });

  it('uses the server error message for other errors', async () => {
    const m = mockFetch(() => json({ error: 'unknown device' }, 404));
    await expect(new HttpApi(creds, m.fetch).device('9')).rejects.toMatchObject({ kind: 'http', status: 404, message: 'unknown device' });
  });

  it('handles a non-JSON error page', async () => {
    const m = mockFetch(() => new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }));
    await expect(new HttpApi(creds, m.fetch).devices()).rejects.toMatchObject({ kind: 'http', status: 502 });
  });

  it('reports invalid JSON on success as a parse error', async () => {
    const m = mockFetch(() => new Response('<html>login</html>', { status: 200 }));
    await expect(new HttpApi(creds, m.fetch).devices()).rejects.toMatchObject({ kind: 'parse' });
  });

  it('reports the wrong shape as a parse error', async () => {
    const m = mockFetch(() => json({ not: 'a list' }));
    await expect(new HttpApi(creds, m.fetch).devices()).rejects.toMatchObject({ kind: 'parse' });
  });

  it('maps fetch failures to network errors', async () => {
    const m = mockFetch(() => {
      throw new TypeError('Network request failed');
    });
    const err = await new HttpApi(creds, m.fetch).devices().catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe('network');
  });

  it('times out after 15 s', async () => {
    jest.useFakeTimers();
    try {
      const m = mockFetch(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );
      const p = new HttpApi(creds, m.fetch).devices();
      const assertion = expect(p).rejects.toMatchObject({ kind: 'timeout' });
      jest.advanceTimersByTime(15_000);
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });

  it('builds query strings and posts JSON', async () => {
    const m = mockFetch((url, init) =>
      init.method === 'POST'
        ? json({ sent: true, content: 'profile,4', collector: 'sent', after_event: 7 })
        : json([]),
    );
    const api = new HttpApi(creds, m.fetch);
    await api.alarms('1000000001', '41');
    await api.events('1000000001', { since: '7', limit: 50, hideLk: true });
    await api.positions('1', { from: new Date('2026-10-19T00:00:00.000Z'), to: new Date('2026-10-19T12:00:00.000Z') });
    const r = await api.command('1000000001', 'profile', { mode: 4 });

    expect(m.calls[0]!.url).toBe('https://example.test/api/alarms?id=1000000001&since_id=41');
    expect(m.calls[1]!.url).toBe('https://example.test/api/events?id=1000000001&since=7&limit=50&hide_lk=1');
    expect(m.calls[2]!.url).toBe(
      'https://example.test/api/positions?id=1&from=2026-10-19T00%3A00%3A00Z&to=2026-10-19T12%3A00%3A00Z',
    );
    const post = m.calls[3]!;
    expect(post.init.method).toBe('POST');
    expect((post.init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(post.init.body))).toEqual({ id: '1000000001', command: 'profile', args: { mode: 4 } });
    expect(r).toMatchObject({ sent: true, after_event: 7 });
  });

  it('filters zone events by device when the server ignores the filter (no S1)', async () => {
    const row = (id: string, device: string) => ({ id, zone_id: '1', zone_name: 'Nhà', device, ts: 't', kind: 'exit' });
    const m = mockFetch(() => json([row('3', 'A'), row('2', 'B'), row('1', 'A')]));
    const rows = await new HttpApi(creds, m.fetch).zoneEvents({ device: 'A' });
    expect(m.calls[0]!.url).toBe('https://example.test/api/zone_events?device=A');
    expect(rows.map(r => r.id)).toEqual(['3', '1']);
  });
});

describe('HttpApi session mode (ANDROID_SERVER_UPDATE §2–4)', () => {
  const server = { server: 'https://example.test/' };
  const headersOf = (c: Call) => c.init.headers as Record<string, string>;

  it('never sends Authorization, always sends X-Requested-With, and POSTs carry Origin', async () => {
    const m = mockFetch(() => json({ ok: true }));
    const api = new HttpApi(server, m.fetch);
    await api.zones().catch(() => undefined);
    await api.setDeviceName('1', 'x');
    const [get, post] = m.calls;
    expect(headersOf(get!)).toMatchObject({ Accept: 'application/json', 'X-Requested-With': 'nc' });
    expect(headersOf(get!)).not.toHaveProperty('Authorization');
    expect(headersOf(get!)).not.toHaveProperty('Origin');
    expect(headersOf(post!)).toMatchObject({ Origin: 'https://example.test', 'Content-Type': 'application/json' });
    expect(get!.init.credentials).toBe('include');
  });

  it('login returns the stable username separately from the display name and normalizes the role', async () => {
    const m = mockFetch(() => json({ ok: true, user: 'demo-manager', name: 'Demo Manager', role: 'weird', company_id: '12' }));
    const account = await new HttpApi(server, m.fetch).login('demo-manager', 'pw');
    expect(account).toEqual({ user: 'demo-manager', name: 'Demo Manager', role: 'observer', companyId: 12, via: 'session' });
  });

  it('session() is null when unauthenticated (HTTP 200) and does not run the unauthorized hook', async () => {
    const onUnauthorized = jest.fn();
    const m = mockFetch(() => json({ authenticated: false }));
    expect(await new HttpApi(server, m.fetch, { onUnauthorized }).session()).toBeNull();
    const m401 = mockFetch(() => new Response('', { status: 401 }));
    await expect(new HttpApi(server, m401.fetch, { onUnauthorized }).session()).rejects.toMatchObject({ kind: 'auth' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('a 401 on a protected call runs the hook; a failed login does not', async () => {
    const onUnauthorized = jest.fn();
    const m = mockFetch(() => json({ error: 'unauthorized' }, 401));
    const api = new HttpApi(server, m.fetch, { onUnauthorized });
    await expect(api.devices()).rejects.toMatchObject({ kind: 'auth', code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    await expect(api.login('a', 'b')).rejects.toMatchObject({ kind: 'auth' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('a 403 on a protected call runs the forbidden hook so the role can be re-read; bad_origin and failed logins do not', async () => {
    const onForbidden = jest.fn();
    const refused = new HttpApi(server, mockFetch(() => json({ error: 'read_only' }, 403)).fetch, { onForbidden });
    await expect(refused.devices()).rejects.toMatchObject({ kind: 'http', code: 'read_only', status: 403 });
    expect(onForbidden).toHaveBeenCalledTimes(1);
    await expect(refused.deviceAssign('1', 2)).rejects.toMatchObject({ status: 403 });
    expect(onForbidden).toHaveBeenCalledTimes(2);
    await expect(new HttpApi(server, mockFetch(() => json({ error: 'bad_origin' }, 403)).fetch, { onForbidden }).devices()).rejects.toMatchObject({ code: 'bad_origin' });
    await expect(refused.login('a', 'b')).rejects.toMatchObject({ status: 403 });
    expect(onForbidden).toHaveBeenCalledTimes(2);
    // Not for other refusals.
    await expect(new HttpApi(server, mockFetch(() => json({ error: 'unknown device' }, 404)).fetch, { onForbidden }).devices()).rejects.toMatchObject({ status: 404 });
    expect(onForbidden).toHaveBeenCalledTimes(2);
  });

  it('sends X-Company only after a platform view is chosen, on reads and writes alike', async () => {
    const m = mockFetch(() => json([]));
    const api = new HttpApi(server, m.fetch);
    await api.devices();
    api.setViewCompany(12);
    await api.devices();
    await api.incidentAck('5').catch(() => undefined);
    api.setViewCompany(null);
    await api.devices();
    expect(m.calls.map(c => headersOf(c)['X-Company'])).toEqual([undefined, '12', '12', undefined]);
  });

  it('keeps the server code and Retry-After for 403/429/503', async () => {
    const m429 = mockFetch(() => json({ error: 'too_many_attempts', retry_after: 90 }, 429));
    await expect(new HttpApi(server, m429.fetch).devices()).rejects.toMatchObject({ status: 429, code: 'too_many_attempts', retryAfter: 90 });
    // A JSON `retry_after: null` must not hide the header (Number(null) is 0).
    const mNull = mockFetch(() => new Response(JSON.stringify({ error: 'busy', retry_after: null }), { status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '12' } }));
    await expect(new HttpApi(server, mNull.fetch).devices()).rejects.toMatchObject({ status: 503, retryAfter: 12 });
    const m503 = mockFetch(() => new Response('', { status: 503, headers: { 'Retry-After': '7' } }));
    await expect(new HttpApi(server, m503.fetch).devices()).rejects.toMatchObject({ status: 503, retryAfter: 7 });
    const m403 = mockFetch(() => json({ error: 'read_only' }, 403));
    await expect(new HttpApi(server, m403.fetch).incidentAck('1')).rejects.toMatchObject({ status: 403, code: 'read_only' });
  });

  it('tolerates the new device fields being absent, null or numeric strings', async () => {
    const m = mockFetch(() => json([{ id: '1', status: 'alert', expected_s: '600', open_incidents: 1, person_id: null }, { id: '2' }]));
    const [a, b] = await new HttpApi(server, m.fetch).devices();
    expect(a).toMatchObject({ status: 'alert', expected_s: 600, open_incidents: 1, person_id: null });
    expect(b!.status ?? null).toBeNull();
  });
});

describe('request timeout', () => {
  it('also covers reading the body, so a stalled response cannot hang the caller', async () => {
    jest.useFakeTimers();
    try {
      const stalled = (_url: string, init: RequestInit) => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: () => new Promise<string>((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
      }) as unknown as Response;
      const m = mockFetch(stalled);
      const pending = expect(new HttpApi(creds, m.fetch).devices()).rejects.toMatchObject({ kind: 'timeout' });
      await jest.advanceTimersByTimeAsync(60_000);
      await pending;
    } finally {
      jest.useRealTimers();
    }
  });
});
