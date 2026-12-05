import { tFor } from '@/test/t';

import { addDays, collapse, dayKey, type Pt } from '../days';
import { radiusText } from '../format';
import { placeKey, serverAddress, shortPlace } from '../geocode';

const pt = (lat: number, lon: number, ts = 't'): Pt => ({ ts, source: 'gps', provider: null, lat, lon, accuracy: null, address: null });

describe('days', () => {
  it('formats local days and steps across months', () => {
    expect(dayKey(new Date(2026, 9, 5))).toBe('2026-10-05');
    expect(dayKey(addDays(new Date(2026, 9, 1), -1))).toBe('2026-09-30');
  });

  it('collapses consecutive points at the same place', () => {
    const rows = collapse([pt(21.02851, 105.85421), pt(21.02853, 105.85424), pt(21.03, 105.85), pt(21.02851, 105.85421)]);
    expect(rows).toHaveLength(3);
  });
});

describe('geocode helpers', () => {
  it('keeps the first three parts of a place name', () => {
    expect(shortPlace('Phố Hàng Bạc, Hoàn Kiếm, Hà Nội, 100000, Việt Nam')).toBe('Phố Hàng Bạc, Hoàn Kiếm, Hà Nội');
  });

  it('prefers the server address (S3) in the right language', () => {
    expect(serverAddress({ address: 'Nhà văn hóa' }, 'en')).toBe('Nhà văn hóa');
    expect(serverAddress({ address: { vi: 'Chợ', en: 'Market' } }, 'en')).toBe('Market');
    expect(serverAddress({ address: { vi: 'Chợ' } }, 'en')).toBe('Chợ');
    expect(serverAddress({ address: null }, 'vi')).toBeNull();
  });

  it('caches by language and ~10 m', () => {
    expect(placeKey(21.028512, 105.854219, 'vi')).toBe('geo:vi:21.0285,105.8542');
  });
});

describe('radiusText', () => {
  const vi = tFor('vi');
  it('uses metres below 1 km', () => {
    expect(radiusText(vi, 150)).toBe('150 m');
    expect(radiusText(vi, 1000)).toBe('1 km');
    expect(radiusText(vi, 1500)).toBe('1.5 km');
  });
});
