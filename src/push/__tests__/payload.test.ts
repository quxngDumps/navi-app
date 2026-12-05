import { parsePushData } from '../payload';

describe('parsePushData', () => {
  it('reads the server push: type, alarm_id and device', () => {
    expect(parsePushData({ type: 'sos', alarm_id: '49', device: '8627', kind: 'SOS', name: 'An' })).toEqual({ urgent: true, alarm: '49', device: '8627' });
    expect(parsePushData({ type: 'fall', alarm_id: '50', device: '8627', kind: 'FALL' })).toEqual({ urgent: true, alarm: '50', device: '8627' });
  });

  it('decides from data.type, not from the channel', () => {
    // A push on the old "urgent" channel carries the same data as one on urgent_sos.
    expect(parsePushData({ type: 'sos', alarm_id: '1', device: 'd' }).urgent).toBe(true);
  });

  it('does not treat low battery or a test push as an incident', () => {
    expect(parsePushData({ type: 'low_battery', alarm_id: '7', device: 'd', kind: 'LOW_BATTERY' }).urgent).toBe(false);
    expect(parsePushData({ type: 'test' }).urgent).toBe(false);
  });

  it('still reads the app\'s own notices', () => {
    expect(parsePushData({ kind: 'urgent', alarm: '12', device: 'd' })).toEqual({ urgent: true, alarm: '12', device: 'd' });
    expect(parsePushData({ kind: 'info', device: 'd' })).toEqual({ urgent: false, alarm: null, device: 'd' });
  });

  it('copes with missing or odd data', () => {
    expect(parsePushData(undefined)).toEqual({ urgent: false, alarm: null, device: null });
    expect(parsePushData({ alarm_id: 5 })).toEqual({ urgent: false, alarm: '5', device: null });
  });
});
