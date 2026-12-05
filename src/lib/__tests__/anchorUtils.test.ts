import { normalizeMac, parseBeaconQr, parseNaviBeaconAdvert } from '@/lib/anchorUtils';

describe('anchorUtils', () => {
  it('normalizes MAC addresses', () => {
    expect(normalizeMac('E9:77:9E:A0:81:5A')).toBe('e9:77:9e:a0:81:5a');
    expect(normalizeMac('e9779ea0815a')).toBe('e9:77:9e:a0:81:5a');
    expect(normalizeMac('bad')).toBeNull();
  });

  it('parses Navi Beacon QR payloads', () => {
    expect(parseBeaconQr('M1=E9:77:9E:A0:81:5A')).toBe('e9:77:9e:a0:81:5a');
    expect(parseBeaconQr('M1=E9779EA0815A')).toBe('e9:77:9e:a0:81:5a');
  });

  it('matches 0xBEAC manufacturer data and extracts little-endian MAC', () => {
    const payload = [0x09, 0x00, 0x5a, 0x81, 0xa0, 0x9e, 0x77, 0xe9, 0x1b, 0x01, 0x00, 0x00, 0x00, 0x00, 0x64, 0xe6, 0x28, 0x00, 0x01, 0x02, 0x03, 0x04, 0xc3];
    expect(parseNaviBeaconAdvert({ manufacturerData: { beac: { bytes: payload } } })).toEqual({
      mac: 'e9:77:9e:a0:81:5a',
    });
    expect(parseNaviBeaconAdvert({ manufacturerRawData: { bytes: [0xac, 0xbe, ...payload] } })).toEqual({
      mac: 'e9:77:9e:a0:81:5a',
    });
  });

  it('ignores non-beacon BLE peripherals', () => {
    expect(parseNaviBeaconAdvert({ manufacturerData: { '004c': { bytes: [0x02, 0x15] } } })).toBeNull();
    expect(parseNaviBeaconAdvert({})).toBeNull();
    expect(parseNaviBeaconAdvert(undefined)).toBeNull();
  });
});
