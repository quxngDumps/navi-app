import i18next from 'i18next';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { setTestProductVariant } from '@/config/variant';
import { initI18n } from '@/i18n';
import { restoreApi } from '@/session/restore';
import { PREF, prefsStore } from '@/storage/kv';

const secureStore = jest.requireMock('expo-secure-store') as { __store: Map<string, string> };

const device = {
  id: '1000000009', name: 'Ông ngoại', first_seen: null, last_seen: new Date().toISOString(), battery: '64', steps: '10',
  position: { ts: new Date().toISOString(), source: 'gps', provider: null, lat: '21.03', lon: '105.85', accuracy: null },
  online: true,
};

let fetchMock: jest.SpyInstance;

jest.setTimeout(15_000);

beforeAll(async () => {
  initI18n('en');
  await i18next.changeLanguage('en');
});

beforeEach(() => {
  secureStore.__store.clear();
  prefsStore().clearAll();
  fetchMock = jest.spyOn(global, 'fetch');
});

afterEach(() => {
  fetchMock.mockRestore();
});

const renderApp = () => renderRouter('./src/app', { initialUrl: '/' });

async function fillAndSubmit(user: string, pw: string) {
  await fireEvent.changeText(await screen.findByTestId('username'), user);
  await fireEvent.changeText(screen.getByTestId('password'), pw);
  await fireEvent.press(screen.getByTestId('submit'));
}

it('keeps the password while showing and hiding it in the Paper field', async () => {
  await renderApp();
  await fireEvent.changeText(await screen.findByTestId('password'), 'mật khẩu');
  expect(screen.getByTestId('password').props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByLabelText('Show password'));
  expect(screen.getByTestId('password').props.secureTextEntry).toBe(false);
  expect(screen.getByTestId('password').props.value).toBe('mật khẩu');
  await fireEvent.press(screen.getByLabelText('Hide password'));
  expect(screen.getByTestId('password').props.secureTextEntry).toBe(true);
});

it('shows "wrong username or password" on 401 and stores nothing', async () => {
  fetchMock.mockImplementation(async () => new Response('', { status: 401 }));
  await renderApp();
  await fillAndSubmit('family', 'wrong');
  expect(await screen.findByText('Wrong username or password.')).toBeTruthy();
  expect(secureStore.__store.has('credentials.v1')).toBe(false);
  expect(secureStore.__store.has('account.v1')).toBe(false);
  expect(screen.queryByTestId('server')).toBeNull();
});

it('explains a network error', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  await renderApp();
  await fillAndSubmit('family', 'pw');
  expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
  expect(screen.queryByTestId('server')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Change server'));
  expect(screen.getByTestId('server')).toBeTruthy();
});

it('keeps the default server behind Advanced and expands a saved non-default address', async () => {
  const first = await renderApp();
  await screen.findByTestId('username');
  expect(screen.queryByTestId('server')).toBeNull();
  await first.unmount();
  prefsStore().set(PREF.server, 'https://custom.example.vn');
  await renderApp();
  expect((await screen.findByTestId('server')).props.value).toBe('https://custom.example.vn');
});

it('refuses an http:// server address before sending the password', async () => {
  await renderApp();
  await fireEvent.press(await screen.findByLabelText('Server settings'));
  await fireEvent.changeText(await screen.findByTestId('server'), 'http://gps.example.vn');
  await fillAndSubmit('family', 'pw');
  expect(await screen.findByText(/Only https:\/\/ addresses/)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('validates missing fields without a request and prevents overlapping keyboard submissions', async () => {
  await renderApp();
  await fireEvent.press(await screen.findByTestId('submit'));
  expect(await screen.findByText('Enter your username.')).toBeTruthy();
  expect(screen.getByText('Enter your password.')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByTestId('username'), 'family');
  await fireEvent.changeText(screen.getByTestId('password'), 'wrong');
  let finish!: (response: Response) => void;
  const first = new Promise<Response>(resolve => { finish = resolve; });
  fetchMock.mockImplementationOnce(() => first).mockImplementation(async () => new Response('', { status: 401 }));
  await act(async () => {
    const submit = screen.getByTestId('password').props.onSubmitEditing;
    void submit();
    void submit();
  });
  expect(fetchMock).toHaveBeenCalledTimes(1); // one login request, not two
  await act(async () => finish(new Response('', { status: 401 })));
  expect(await screen.findByText('Wrong username or password.')).toBeTruthy();
  expect(screen.getByTestId('username').props.editable).toBe(true);
});

const homeFetch = (extra: (path: string, init: RequestInit) => Response | null) => async (url: string, init: RequestInit) => {
  const path = new URL(url).pathname;
  const special = extra(path, init);
  if (special) return special;
  const body = path === '/api/devices' ? [device] : path === '/api/device' ? device : path === '/api/state' ? { latest: {}, phonebook: [] } : [];
  return new Response(JSON.stringify(body), { status: 200 });
};

it('signs in with a cookie session: no password stored, no Basic header, Origin on the login', async () => {
  fetchMock.mockImplementation(homeFetch(path => path === '/api/login'
    ? new Response(JSON.stringify({ ok: true, user: 'demo-manager', name: 'Demo Manager', role: 'manager', company_id: 12 }), { status: 200 })
    : path === '/api/session'
      ? new Response(JSON.stringify({ authenticated: true, user: 'demo-manager', via: 'session', name: 'Demo Manager', role: 'manager', company_id: 12 }), { status: 200 })
      : null));
  await renderApp();
  await fillAndSubmit('demo-manager', 'secret-pass-1');

  expect(await screen.findByText('Get alerts in time')).toBeTruthy();
  expect(secureStore.__store.has('credentials.v1')).toBe(false); // individual accounts keep no password
  const stored = JSON.parse(secureStore.__store.get('account.v1')!);
  expect(stored).toEqual({ server: 'https://app.example.test', account: { user: 'demo-manager', name: 'Demo Manager', role: 'manager', companyId: 12, via: 'session' } });
  expect(prefsStore().getString(PREF.mode)).toBe('real');
  const login = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/login'))!;
  const init = login[1] as RequestInit;
  expect(init.headers).toMatchObject({ Origin: 'https://app.example.test', 'X-Requested-With': 'nc', 'Content-Type': 'application/json' });
  expect(JSON.parse(init.body as string)).toEqual({ username: 'demo-manager', password: 'secret-pass-1', remember: true });
  for (const [, i] of fetchMock.mock.calls) {
    expect((i as RequestInit).headers).not.toHaveProperty('Authorization');
    expect((i as RequestInit).credentials).toBe('include');
  }
});

it('falls back to the legacy owner Basic login when the session login is refused', async () => {
  fetchMock.mockImplementation(homeFetch((path, init) => {
    if (path === '/api/login') return new Response(JSON.stringify({ error: 'invalid_credentials' }), { status: 401 });
    if (path === '/api/session') return new Response(JSON.stringify({ authenticated: true, user: 'family', via: 'basic', name: 'family', role: 'admin', company_id: null }), { status: 200 });
    const auth = (init.headers as Record<string, string>).Authorization;
    return auth ? null : new Response('', { status: 401 });
  }));
  await renderApp();
  await fillAndSubmit('family', 'mật khẩu');

  expect(await screen.findByText('Get alerts in time')).toBeTruthy();
  expect(JSON.parse(secureStore.__store.get('credentials.v1')!)).toEqual({ server: 'https://app.example.test', username: 'family', password: 'mật khẩu' });
  expect(secureStore.__store.has('account.v1')).toBe(false);
  await fireEvent.press(screen.getByText('Done'));
  expect(await screen.findByLabelText('Ông ngoại')).toBeTruthy();
});

it('does not run the Basic fallback after a rate limit or a bad origin', async () => {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: 'too_many_attempts', retry_after: 120 }), { status: 429, headers: { 'Retry-After': '120' } }));
  await renderApp();
  await fillAndSubmit('family', 'pw');
  expect(await screen.findByText('Too many attempts. Try again in 120 seconds.')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('demo mode: Home with the sample watch, status and no network', async () => {
  await renderApp();
  await fireEvent.press(await screen.findByTestId('demo'));
  await fireEvent.press(await screen.findByText('Done'));

  expect(await screen.findByLabelText('Bà nội. Change loved one', {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.getByText('Demo mode (sample data)')).toBeTruthy();
  expect(await screen.findByText('No open urgent reports', {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.queryByText('Report for Bà nội: SOS button pressed')).toBeNull();
  expect(screen.getByText(/Within about 20 m/)).toBeTruthy();
  expect(screen.getByLabelText(/^Last reported location\./)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  await waitFor(() => expect(prefsStore().getString(PREF.mode)).toBe('demo'));
});

it('drops a stored session from a retired server on Navi Safety upgrade and keeps the current one', async () => {
  setTestProductVariant('safety');
  try {
    secureStore.__store.set('account.v1', JSON.stringify({
      server: 'https://retired.example.test',
      account: { user: 'demo-manager', name: 'Demo Manager', role: 'manager', companyId: 12, via: 'session' },
    }));
    expect(await restoreApi()).toBeNull();
    expect(secureStore.__store.has('account.v1')).toBe(false);

    secureStore.__store.set('account.v1', JSON.stringify({
      server: 'https://app.example.test',
      account: { user: 'demo-manager', name: 'Demo Manager', role: 'manager', companyId: 12, via: 'session' },
    }));
    const restored = await restoreApi();
    expect(restored?.server).toBe('https://app.example.test');
  } finally {
    setTestProductVariant(null);
  }
});
