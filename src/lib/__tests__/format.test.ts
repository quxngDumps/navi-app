import { ApiError } from '@/api/errors';
import { STRINGS } from '@/i18n/strings';

import { ago, formatTime, checkServer, errorMessage, precision, watchName, type T } from '../format';

// Minimal translator over the real string tables, so the tests also check the wording.
const tFor =
  (lang: 'vi' | 'en'): T =>
  (key, vars) =>
    String(STRINGS[lang][key]).replace(/\{(\w+)\}/g, (m, k: string) => (vars && k in vars ? String(vars[k]) : m));
const vi = tFor('vi');
const en = tFor('en');

const NOW = Date.parse('2026-10-19T12:00:00Z');
const before = (s: number) => new Date(NOW - s * 1000).toISOString();

it('formats recent times relatively and older times as local dd/mm/yyyy HH:mm without seconds', () => {
  expect(formatTime(before(52 * 60), NOW, vi)).toBe('52 phút trước');
  const old = new Date(2026, 0, 2, 9, 5, 37);
  expect(formatTime(old.toISOString(), old.getTime() + 86400_000, en)).toBe('02/01/2026 09:05');
  expect(formatTime('invalid', NOW, en)).toBe('never');
});

describe('ago', () => {
  it.each([
    [10, 'vừa xong', 'just now'],
    [5 * 60, '5 phút trước', '5 min ago'],
    [2 * 3600, '2 giờ trước', '2 h ago'],
    [3 * 86400, '3 ngày trước', '3 d ago'],
  ])('%p s ago', (s, v, e) => {
    expect(ago(vi, before(s), NOW)).toBe(v);
    expect(ago(en, before(s), NOW)).toBe(e);
  });

  it('handles missing, invalid and future timestamps', () => {
    expect(ago(vi, null, NOW)).toBe('chưa bao giờ');
    expect(ago(vi, 'garbage', NOW)).toBe('chưa bao giờ');
    expect(ago(en, new Date(NOW + 60_000).toISOString(), NOW)).toBe('just now');
  });
});

describe('precision', () => {
  it.each([
    [{ source: 'gps', accuracy: null }, 'Vị trí chính xác (GPS)'],
    [{ source: 'lbs', accuracy: 16 }, 'Trong phạm vi khoảng 20 m'],
    [{ source: 'lbs', accuracy: 3 }, 'Trong phạm vi khoảng 10 m'],
    [{ source: 'lbs', accuracy: 50 }, 'Trong phạm vi khoảng 50 m'],
    [{ source: 'lbs', accuracy: 51 }, 'Trong phạm vi vài trăm mét'],
    [{ source: 'lbs', accuracy: 400 }, 'Trong phạm vi vài trăm mét'],
    [{ source: 'lbs', accuracy: 1250 }, 'Ước tính quanh 1.3 km'],
    [{ source: 'lbs', accuracy: null }, 'Trong phạm vi khoảng 10 m'],
  ])('%p', (p, out) => {
    expect(precision(vi, p)).toBe(out);
  });
});

describe('watchName', () => {
  it('uses the name or the last four digits', () => {
    expect(watchName(vi, { id: '9705329031', name: 'Bà nội' })).toBe('Bà nội');
    expect(watchName(vi, { id: '9705329031', name: null })).toBe('Đồng hồ 9031');
    expect(watchName(en, { id: '9705329031', name: '  ' })).toBe('Watch 9031');
  });
});

describe('checkServer', () => {
  it('accepts https and bare hosts', () => {
    expect(checkServer('https://gps.example.vn/')).toEqual({ ok: true, url: 'https://gps.example.vn' });
    expect(checkServer(' gps.example.vn ')).toEqual({ ok: true, url: 'https://gps.example.vn' });
    expect(checkServer('https://gps.example.vn:8443')).toEqual({ ok: true, url: 'https://gps.example.vn:8443' });
  });
  it('refuses http and nonsense', () => {
    expect(checkServer('http://gps.example.vn')).toEqual({ ok: false, error: 'https_only' });
    expect(checkServer('not a url')).toEqual({ ok: false, error: 'bad_server' });
    expect(checkServer('')).toEqual({ ok: false, error: 'bad_server' });
  });
});

describe('errorMessage', () => {
  it('maps each error kind to plain words', () => {
    expect(errorMessage(vi, new ApiError('auth', 'unauthorized', 401))).toBe('Sai tên đăng nhập hoặc mật khẩu.');
    expect(errorMessage(en, new ApiError('network', 'x'))).toMatch(/Could not reach the server/);
    expect(errorMessage(en, new ApiError('timeout', 'x'))).toBe('The server did not answer. Try again.');
    expect(errorMessage(en, new ApiError('http', 'unknown device', 404))).toBe('This watch was not found.');
    expect(errorMessage(en, new ApiError('http', 'JSON required', 415))).toBe('The server reported an error: JSON required');
  });
  it('gives the onboarding refusals their own words, not the generic "no access"', () => {
    expect(errorMessage(vi, new ApiError('http', 'team_not_allowed', 403))).toBe('Bạn chỉ làm việc được với các đội được giao. Chọn một đội của bạn.');
    expect(errorMessage(en, new ApiError('http', 'team_not_allowed', 403))).toBe('You can only work with the teams assigned to you. Pick one of your teams.');
    expect(errorMessage(vi, new ApiError('http', 'company_mismatch', 409))).toBe('Thiết bị thuộc công ty khác. Cần đổi công ty trước khi gán.');
    expect(errorMessage(vi, new ApiError('http', 'name required', 400))).toBe('Cần nhập tên.');
    expect(errorMessage(en, new ApiError('http', 'name required (max 40 characters)', 400))).toBe('A name is required.');
    expect(errorMessage(vi, new ApiError('http', 'company_required', 400))).toBe('Chọn công ty.');
    expect(errorMessage(en, new ApiError('http', 'company_required', 400))).toBe('Choose a company.');
    // Other refusals stay generic.
    expect(errorMessage(en, new ApiError('http', 'admins_only', 403))).toMatch(/do not have access/);
  });
});

describe('string tables', () => {
  it('have the same keys and placeholders in both languages', () => {
    const keys = Object.keys(STRINGS.vi).sort();
    expect(Object.keys(STRINGS.en).sort()).toEqual(keys);
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of keys) {
      expect([k, ph(STRINGS.en[k as keyof typeof STRINGS.en])]).toEqual([k, ph(STRINGS.vi[k as keyof typeof STRINGS.vi])]);
    }
  });
});
