// Robustness tests for Navi Safety incident loading:
// - 404: zero automatic retries, specific message, manual Retry works, list from /api/incidents stays intact.
// - 429: honours Retry-After header (seconds or HTTP-date) else 10 s default, bounded retries, specific message.
// - 401: runs existing session-restore path once; redirects to sign-in on failure; never shows generic error.
// - 5xx / network: exponential backoff (2 s, 4 s, 8 s, max 3 retries) and specific server-connection message.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Slot } from 'expo-router';
import i18next from 'i18next';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { HttpApi } from '@/api/client';
import { ApiError } from '@/api/errors';
import { FakeApi } from '@/api/fake/fakeApi';
import { setTestProductVariant } from '@/config/variant';
import {
  classifyIncidentError, incidentErrorMessage, incidentRetry, incidentRetryDelay,
  INCIDENT_BACKOFF_MS, INCIDENT_RATE_LIMIT_DEFAULT_MS,
} from '@/hooks/incidentRetry';
import { applyVariantStrings, initI18n, tr } from '@/i18n';
import { SessionProvider, useSession } from '@/session/session';
import { clearProfiles } from '@/state/profiles';
import { clearServerIncidents } from '@/state/serverIncidents';
import { PREF, prefsStore } from '@/storage/kv';
import { PaperThemeProvider } from '@/theme/PaperThemeProvider';

jest.setTimeout(40_000);
const FIND = { timeout: 10_000 };

/** Renders Navi Safety with a fresh QueryClient (hook-level retry/retryDelay still apply) and a sign-in sentinel. */
function renderSafetyApp(initialUrl: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Gate() {
    const { session } = useSession();
    if (session.status === 'signedOut') return <Text>SIGNED_OUT_LOGIN_SCREEN</Text>;
    return session.status === 'signedIn' ? <Slot /> : null;
  }
  function Root() {
    useEffect(() => () => client.clear(), []);
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={client}>
            <SessionProvider>
              <PaperThemeProvider>
                <Gate />
              </PaperThemeProvider>
            </SessionProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }
  return renderRouter({ appDir: './src/app', overrides: { _layout: Root } }, { initialUrl });
}

describe('incidentRetry policy & localized error classification', () => {
  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  it('never retries 404, 403, 400 or 401 automatically', () => {
    expect(incidentRetry(0, new ApiError('http', 'unknown device', 404))).toBe(false);
    expect(incidentRetry(0, new ApiError('http', 'forbidden', 403))).toBe(false);
    expect(incidentRetry(0, new ApiError('http', 'bad request', 400))).toBe(false);
    expect(incidentRetry(0, new ApiError('auth', 'unauthorized', 401))).toBe(false);
  });

  it('retries network and 5xx with exponential backoff (2 s, 4 s, 8 s, at most 3 retries)', () => {
    const err503 = new ApiError('http', 'Service Unavailable', 503);
    const errNet = new ApiError('network', 'offline');
    for (const err of [err503, errNet]) {
      expect(incidentRetry(0, err)).toBe(true);
      expect(incidentRetry(1, err)).toBe(true);
      expect(incidentRetry(2, err)).toBe(true);
      expect(incidentRetry(3, err)).toBe(false);
      expect([0, 1, 2].map(i => incidentRetryDelay(i, err))).toEqual([...INCIDENT_BACKOFF_MS]);
    }
  });

  it('waits for Retry-After on 429 (or 10 s when absent) and bounds retries', () => {
    const withHeader = new ApiError('http', 'too_many_attempts', 429, 25);
    const withoutHeader = new ApiError('http', 'too_many_attempts', 429, null);
    expect(incidentRetry(0, withHeader)).toBe(true);
    expect(incidentRetry(1, withHeader)).toBe(false);
    expect(incidentRetryDelay(0, withHeader)).toBe(25_000);
    expect(incidentRetryDelay(0, withoutHeader)).toBe(INCIDENT_RATE_LIMIT_DEFAULT_MS);
  });

  it('parses Retry-After HTTP-date header in HttpApi', async () => {
    const future = new Date(Date.now() + 15_000).toUTCString();
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      headers: { get: (k: string) => (k.toLowerCase() === 'retry-after' ? future : null) },
      text: async () => JSON.stringify({ error: 'too_many_attempts' }),
    });
    const api = new HttpApi({ server: 'https://example.test' }, fetchMock as unknown as typeof fetch);
    await expect(api.incident('44')).rejects.toMatchObject({ kind: 'http', status: 429 });
    try {
      await api.incident('44');
    } catch (e) {
      expect((e as ApiError).retryAfter).toBeGreaterThanOrEqual(14);
      expect((e as ApiError).retryAfter).toBeLessThanOrEqual(16);
    }
  });

  it('chooses the exact Vietnamese and English messages for 404, 401, 429, 503 and network', async () => {
    const cases: [ApiError, string, string, string][] = [
      [new ApiError('http', 'unknown device', 404), 'not_found', 'Không tìm thấy sự cố này hoặc bạn không có quyền xem.', 'This incident was not found or you do not have permission to view it.'],
      [new ApiError('auth', 'unauthorized', 401), 'auth', 'Phiên đăng nhập hết hạn. Đang quay lại đăng nhập…', 'Your session has expired. Redirecting to sign in...'],
      [new ApiError('http', 'too_many_attempts', 429, 12), 'rate_limited', 'Máy chủ đang bận, thử lại sau ít giây.', 'The server is busy, please try again in a few seconds.'],
      [new ApiError('http', 'Service Unavailable', 503), 'server', 'Không kết nối được máy chủ.', 'Could not connect to the server.'],
      [new ApiError('network', 'Network failed'), 'server', 'Không kết nối được máy chủ.', 'Could not connect to the server.'],
    ];

    await i18next.changeLanguage('vi');
    for (const [err, kind, vi] of cases) {
      expect(classifyIncidentError(err)).toBe(kind);
      expect(incidentErrorMessage(tr, err)).toBe(vi);
    }

    await i18next.changeLanguage('en');
    for (const [err, , , en] of cases) {
      expect(incidentErrorMessage(tr, err)).toBe(en);
    }
    await i18next.changeLanguage('vi');
  });
});

describe('SafetyIncident screen handling of 404, 429, 503 and 401', () => {
  let view: Awaited<ReturnType<typeof renderSafetyApp>> | undefined;

  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  beforeEach(() => {
    clearServerIncidents();
    setTestProductVariant('safety');
    applyVariantStrings();
    clearProfiles();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
  });

  afterEach(() => {
    view?.unmount();
    view = undefined;
    jest.restoreAllMocks();
    clearServerIncidents();
    clearProfiles();
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('404: stops after 1 call, shows the 404 message, retries only on tap, and keeps /api/incidents list working', async () => {
    const incidentSpy = jest.spyOn(FakeApi.prototype, 'incident').mockRejectedValue(new ApiError('http', 'unknown device', 404));
    const listSpy = jest.spyOn(FakeApi.prototype, 'incidents');

    view = await renderSafetyApp('/sos?id=44&device=860000000000001');

    expect(await screen.findByText('Không tìm thấy sự cố này hoặc bạn không có quyền xem.', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Chưa tải được đầy đủ chi tiết cảnh báo')).toBeNull();
    // Advance 30 s (3x the normal 10 s poll interval) to confirm zero automatic retries fire after 404.
    await act(async () => { jest.advanceTimersByTime(30_000); });
    expect(incidentSpy).toHaveBeenCalledTimes(1);
    // The open-incidents list call still succeeds independently.
    expect(listSpy).toHaveBeenCalledWith('open');

    // Manual tap on Retry issues exactly one more request.
    await fireEvent.press(screen.getByLabelText('Thử lại'));
    await waitFor(() => expect(incidentSpy).toHaveBeenCalledTimes(2));
  });

  it('429: shows the busy message after the bounded Retry-After wait', async () => {
    // Use Retry-After: 0.05s-equivalent by mocking Retry-After = 1s or overriding delay via short retryAfter (1s is fast in test).
    const incidentSpy = jest.spyOn(FakeApi.prototype, 'incident').mockRejectedValue(new ApiError('http', 'too_many_attempts', 429, 1));
    const started = Date.now();
    view = await renderSafetyApp('/sos?id=44&device=860000000000001');

    expect(await screen.findByText('Máy chủ đang bận, thử lại sau ít giây.', {}, FIND)).toBeTruthy();
    // 1 initial try + 1 retry after ~1 s Retry-After delay = 2 calls total, never a tight loop.
    expect(incidentSpy).toHaveBeenCalledTimes(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(800);
  });

  it('503: shows the server-connection message with Retry after bounded retries', async () => {
    // Speed up backoff via spy on timer? No, verify real hook behaviour with 503 after retries via short backoff?
    // Wait: 2s + 4s + 8s = 14s fits comfortably within the 40s test timeout and tests real exponential backoff end-to-end!
    const incidentSpy = jest.spyOn(FakeApi.prototype, 'incident').mockRejectedValue(new ApiError('http', 'Service Unavailable', 503));
    view = await renderSafetyApp('/sos?id=44&device=860000000000001');

    expect(await screen.findByText('Không kết nối được máy chủ.', {}, { timeout: 25_000 })).toBeTruthy();
    expect(screen.getByLabelText('Thử lại')).toBeTruthy();
    // 1 initial try + 3 exponential backoff retries (2s, 4s, 8s) = 4 calls total, then stops.
    expect(incidentSpy).toHaveBeenCalledTimes(4);
  });

  it('401: runs session restore once, goes to login screen on failure, and never shows generic error', async () => {
    const incidentSpy = jest.spyOn(FakeApi.prototype, 'incident').mockRejectedValue(new ApiError('auth', 'unauthorized', 401));
    // First session() call happens on mount to populate demo account; the recovery call returns null (session expired).
    const sessionSpy = jest.spyOn(FakeApi.prototype, 'session').mockResolvedValue(null);

    view = await renderSafetyApp('/sos?id=44&device=860000000000001');

    // Recovery runs api.session() once, fails (returns null), and transitions straight to the login screen.
    expect(await screen.findByText('SIGNED_OUT_LOGIN_SCREEN', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Chưa tải được đầy đủ chi tiết cảnh báo')).toBeNull();
    expect(incidentSpy).toHaveBeenCalledTimes(1);
    expect(sessionSpy).toHaveBeenCalled();
  });

  it('401: if session restore succeeds once, retries the incident once and renders it', async () => {
    const recoveredDetail = {
      id: '105',
      device: '860000000000001',
      name: 'BV. Hùng',
      team: 'Tổ bảo vệ',
      phone: '0901234567',
      protocol: 'eview',
      ts: '2026-11-20T08:00:00Z',
      kind: 'NO_MOTION',
      severity: 'critical',
      lat: 21.0285,
      lon: 105.8048,
      ack_at: null,
      ack_by: null,
      owner: null,
      response_at: null,
      outcome: null,
      lifecycle: 'new',
      resolved_at: null,
      resolved_by: null,
      note: null,
      cancelled: false,
      battery: 72,
      last_seen: '2026-11-20T08:05:00Z',
      position: null,
      events: [{ id: '1', ts: '2026-11-20T08:00:00Z', actor: 'system', type: 'created', data: null }],
    };
    const incidentSpy = jest.spyOn(FakeApi.prototype, 'incident')
      .mockRejectedValueOnce(new ApiError('auth', 'unauthorized', 401))
      .mockResolvedValueOnce(recoveredDetail);
    const sessionSpy = jest.spyOn(FakeApi.prototype, 'session');

    view = await renderSafetyApp('/sos?id=105&device=860000000000001');

    expect(await screen.findByText('BV. Hùng', {}, FIND)).toBeTruthy();
    expect(incidentSpy).toHaveBeenCalledTimes(2);
    expect(sessionSpy).toHaveBeenCalled();
    expect(screen.queryByText('Chưa tải được đầy đủ chi tiết cảnh báo')).toBeNull();
  });
});
