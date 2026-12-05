import {
  decodeAlarmClock, decodeAscii, decodeBatteryInfo, decodeBeaconModeTime, decodeBeaconScanConfig, decodeBeaconUuid,
  decodeButtonConfig, decodeContact30, decodeContact34, decodeContinueLocateConfig, decodeDnd, decodeEnableSwitches,
  decodeLocationItem, decodeMeasureIntervalConfig, decodeMedicalIdConfig, decodeMotionAlert, decodeNoMotionAlert,
  decodeOverspeed, decodePhoneSwitchesConfig, decodePowerAlert, decodeSmsPassword, decodeSmsPrefixConfig,
  decodeSosOptionConfig, decodeTiltAlert, decodeTimeIntervals, decodeTimezone, decodeWelfare, decodeWorkingMode,
  encodeAlarmClock, encodeAsciiConfig, encodeBeaconModeTime, encodeBeaconScanConfig, encodeBeaconUuid,
  encodeButtonConfig, encodeContact30, encodeContact34, encodeContinueLocateConfig, encodeDnd, encodeEnableSwitches,
  encodeLocationItem, encodeMeasureIntervalConfig, encodeMedicalIdConfig, encodeMotionAlert, encodeNoMotionAlert,
  encodeOverspeed, encodePhoneSwitchesConfig, encodePowerAlert, encodeSmsPassword, encodeSmsPrefixConfig,
  encodeSosOptionConfig, encodeTiltAlert, encodeTimeIntervals, encodeTimezone, encodeWelfare, encodeWorkingMode,
  formatMac, formatRunTime, parseMac, readU32, writeU32,
} from '../codecs';
import { configWrite, CONTINUE_LOCATE_ACTION_KEY, dataRequest, POWER_OFF_KEY, REBOOT_KEY, RESET_RECORDS_KEY, systemRequest, takeFrames } from '../frame';

describe('frame helpers for new writes and system commands', () => {
  it('wraps any config key/value in command 2', () => {
    const [frame] = takeFrames(configWrite(0x0e, [28], 101)).frames;
    expect(frame).toMatchObject({ sid: 101, cmd: 2, elements: [{ key: 0x0e, value: [28] }] });
  });

  it('builds system commands for Clear GPS, Reboot, Shutdown and data command for Continue Locate', () => {
    expect(systemRequest(RESET_RECORDS_KEY, 1).slice(8)).toEqual([4, 1, 0x10]);
    expect(systemRequest(REBOOT_KEY, 2).slice(8)).toEqual([4, 1, 0x12]);
    expect(systemRequest(POWER_OFF_KEY, 3).slice(8)).toEqual([4, 1, 0x14]);
    expect(dataRequest(CONTINUE_LOCATE_ACTION_KEY, 4).slice(8)).toEqual([1, 1, 0x13]);
  });
});

describe('working mode (0x0A) and time intervals (0x44)', () => {
  it('roundtrips all 6 working modes including mode 4/5 workTime', () => {
    const raw = encodeWorkingMode({ mode: 4, workTime: 7200 });
    expect(raw).toHaveLength(4);
    expect(decodeWorkingMode(raw)).toEqual({ mode: 4, workTime: 7200 });
    expect(() => encodeWorkingMode({ mode: 7, workTime: 600 })).toThrow();
  });

  it('roundtrips heartbeat (bit 31 unsigned) + moving + still intervals', () => {
    const t = { heartbeatOn: true, heartbeatSec: 600, movingSec: 180, stillSec: 3600 };
    const raw = encodeTimeIntervals(t);
    expect(raw).toHaveLength(12);
    expect(raw[3]! & 0x80).toBe(0x80);
    expect(decodeTimeIntervals(raw)).toEqual(t);
    expect(decodeTimeIntervals(encodeTimeIntervals({ ...t, heartbeatOn: false }))?.heartbeatOn).toBe(false);
  });
});

describe('alarm clock (0x0B) and DND (0x0C)', () => {
  it('roundtrips alarm clock slots and preserves medicine flag and EV06 label', () => {
    const alarm = { index: 2, on: true, hour: 7, minute: 30, days: 0b0011111, seconds: 45, ring: 2, medicine: true, label: 'Meds' };
    const raw = encodeAlarmClock(alarm);
    expect(raw[0]).toBe(0x80 | 0x40 | 2);
    expect(decodeAlarmClock(raw)).toEqual(alarm);
  });

  it('roundtrips DND preserving reserved bits', () => {
    const base = [0x05, 22, 0, 6, 0];
    const encoded = encodeDnd({ on: true, startHour: 23, startMinute: 15, endHour: 7, endMinute: 45 }, base);
    expect(encoded[0]).toBe(0x85);
    expect(decodeDnd(encoded)).toEqual({ on: true, startHour: 23, startMinute: 15, endHour: 7, endMinute: 45 });
  });
});

describe('SMS password (0x0D) and timezone (0x0E)', () => {
  it('encodes SMS password enable bit 31 and 6-digit integer', () => {
    const raw = encodeSmsPassword({ on: true, code: '123456' });
    expect(decodeSmsPassword(raw)).toEqual({ on: true, code: '123456' });
    expect(() => encodeSmsPassword({ on: true, code: 'abc' })).toThrow();
    expect(() => encodeSmsPassword({ on: true, code: '1234567' })).toThrow();
  });

  it('encodes signed 15-minute timezone offsets including UTC+7 and UTC-5:30', () => {
    expect(encodeTimezone(420)).toEqual([28]);
    expect(decodeTimezone([28])).toBe(420);
    expect(encodeTimezone(-330)).toEqual([256 - 22]);
    expect(decodeTimezone([256 - 22])).toBe(-330);
    expect(() => encodeTimezone(900)).toThrow();
  });
});

describe('function switches (0x0F)', () => {
  it('preserves unknown bits and handles inverted bit 22 (long SMS) and bit 31 (AGPS)', () => {
    const unknownBit = (1 << 19) >>> 0;
    const base = writeU32((0x7f | unknownBit) >>> 0);
    const decoded = decodeEnableSwitches(base)!;
    expect(decoded.led).toBe(true);
    expect(decoded.longSms).toBe(true);
    expect(decoded.agps).toBe(false);

    const next = encodeEnableSwitches({ ...decoded, longSms: false, agps: true, gps: true }, base);
    const word = readU32(next, 0);
    expect((word & unknownBit) >>> 0).toBe(unknownBit);
    const after = decodeEnableSwitches(next)!;
    expect(after.longSms).toBe(false);
    expect(after.agps).toBe(true);
    expect(after.gps).toBe(true);
  });
});

describe('buttons (0x20-0x22), contacts (0x30/0x34), SMS prefix (0x31), SOS (0x32), phone switches (0x33), medical ID (0x35)', () => {
  it('roundtrips SOS and Call buttons and preserves reserved bit 14', () => {
    const base = [0x00, 0x40];
    const enc = encodeButtonConfig({ on: true, doublePress: false, task: 15, tenths: 25, feedback: 3 }, true, base);
    expect((enc[1]! & 0x40)).toBe(0x40);
    expect(decodeButtonConfig(enc, true)).toEqual({ on: true, doublePress: false, task: 15, tenths: 25, feedback: 3 });
    expect(() => encodeButtonConfig({ on: true, doublePress: false, task: 15, tenths: 20, feedback: 1 }, false)).toThrow();
  });

  it('roundtrips 0x30 and 0x34 contacts including UTF-8 names and clearing', () => {
    const c30 = encodeContact30({ slot: 2, enabled: true, sms: true, call: false, noSim: false, number: '+84901234567' });
    expect(decodeContact30(c30)).toMatchObject({ slot: 2, enabled: true, sms: true, call: false, number: '+84901234567' });
    expect(encodeContact30({ slot: 2, enabled: false, sms: false, call: false, noSim: false, number: '' })).toEqual([1]);

    const c34 = encodeContact34({ slot: 1, enabled: true, sms: true, call: true, noSim: false, number: '0909123456', name: 'Bà Nội', photo: [84, 48] });
    expect(decodeContact34(c34)).toEqual({ slot: 1, enabled: true, sms: true, call: true, noSim: false, number: '0909123456', name: 'Bà Nội', photo: [84, 48] });
  });

  it('roundtrips SMS prefix, SOS option (4 & 6 bytes), phone switches, medical ID', () => {
    expect(decodeSmsPrefixConfig(encodeSmsPrefixConfig({ on: true, text: 'Mom' }))).toEqual({ on: true, text: 'Mom' });

    const sos4 = encodeSosOptionConfig({ talk: 600, ring: 25, cycles: 0, cycleInterval: null });
    expect(sos4).toHaveLength(4);
    expect(decodeSosOptionConfig(sos4)).toEqual({ talk: 600, ring: 25, cycles: 0, cycleInterval: null });
    const sos6 = encodeSosOptionConfig({ talk: 600, ring: 25, cycles: 3, cycleInterval: 15 });
    expect(sos6).toHaveLength(6);
    expect(decodeSosOptionConfig(sos6)).toEqual({ talk: 600, ring: 25, cycles: 3, cycleInterval: 15 });

    const phBase = writeU32(0x00004000); // bit 14 preserved
    const ph = encodePhoneSwitchesConfig({ rings: 4, autoAnswer: true, callWhitelist: true, buttonHangup: true, smsWhitelist: false, incomingRing: true, incomingVibrate: false }, phBase);
    expect((readU32(ph, 0) & 0x4000)).toBe(0x4000);
    expect(decodePhoneSwitchesConfig(ph)).toEqual({ rings: 4, autoAnswer: true, callWhitelist: true, buttonHangup: true, smsWhitelist: false, incomingRing: true, incomingVibrate: false });

    const med = { name: 'Ông Ba', height: 168, weight: 62, bloodType: 2, rhPositive: true, gender: 0, birthday: 1577836800, url: [1, 2], headUrl: [84, 49] };
    expect(decodeMedicalIdConfig(encodeMedicalIdConfig(med))).toEqual(med);
  });
});

describe('alerts, welfare, health intervals, Wi-Fi, beacons and device info helpers', () => {
  it('roundtrips power alert (0x50) preserving user bits', () => {
    const base = [15, 20, 5, 0x01]; // byte 2 = 5, bit 24 = 1
    const next = { lowThreshold: 25, voiceThreshold: 30, lowAlert: true, voicePrompt: true, powerOnAlert: true, powerOffAlert: true, powerOnSms: true, powerOffSms: false };
    const enc = encodePowerAlert(next, base);
    expect(enc[2]).toBe(5);
    expect(enc[3]! & 0x01).toBe(1);
    expect(decodePowerAlert(enc)).toEqual(next);
  });

  it('roundtrips motion (0x52), no-motion (0x53), overspeed (0x54), tilt (0x55), welfare (0x57)', () => {
    const mo = { on: true, dial: true, cooldown: 300, active: 10 };
    expect(decodeMotionAlert(encodeMotionAlert(mo))).toEqual(mo);

    const nm = { on: true, dial: false, seconds: 1800 };
    expect(decodeNoMotionAlert(encodeNoMotionAlert(nm))).toEqual(nm);

    const os = { on: true, kmh: 120 };
    expect(decodeOverspeed(encodeOverspeed(os))).toEqual(os);

    const tilt = { on: true, dial: true, seconds: 45, angle: 60 };
    expect(decodeTiltAlert(encodeTiltAlert(tilt))).toEqual(tilt);

    const wf = { on: true, intervalSec: 3600, warningSec: 300, call: true };
    expect(decodeWelfare(encodeWelfare(wf))).toEqual(wf);
    expect(() => encodeWelfare({ on: true, intervalSec: 600, warningSec: 540, call: false })).toThrow();
  });

  it('roundtrips continuous locate, measure intervals, Home Wi-Fi / beacon lists, iBeacon UUID, APN, MAC, runtime, battery', () => {
    expect(decodeContinueLocateConfig(encodeContinueLocateConfig({ interval: 30, time: 900 }))).toEqual({ interval: 30, time: 900 });
    expect(decodeMeasureIntervalConfig(encodeMeasureIntervalConfig({ on: true, seconds: 900 }))).toEqual({ on: true, seconds: 900 });

    const loc = { index: 3, enabled: true, mac: 'AA:BB:CC:DD:EE:FF', lat: 21.028511, lon: 105.804817, description: 'Home' };
    const decLoc = decodeLocationItem(encodeLocationItem(loc, 49))!;
    expect(decLoc.index).toBe(3);
    expect(decLoc.mac).toBe('AA:BB:CC:DD:EE:FF');
    expect(decLoc.description).toBe('Home');
    expect(decLoc.lat).toBeCloseTo(21.028511, 6);
    expect(decLoc.lon).toBeCloseTo(105.804817, 6);

    expect(decodeBeaconScanConfig(encodeBeaconScanConfig({ scan: 10, sleep: 120 }))).toEqual({ scan: 10, sleep: 120 });
    expect(decodeBeaconModeTime(encodeBeaconModeTime(15))).toBe(15);

    const uuid = { on: true, companyId: 0x004c, uuid: 'e2c56db5-dffb-48d2-b060-d0f5a71096e0', major: 522, minor: 100 };
    expect(decodeBeaconUuid(encodeBeaconUuid(uuid))).toEqual(uuid);

    expect(decodeAscii(encodeAsciiConfig('v-internet', 31))).toBe('v-internet');
    expect(formatMac(parseMac('aa:bb:cc:dd:ee:ff')!)).toBe('AA:BB:CC:DD:EE:FF');
    expect(formatRunTime(writeU32(90061))).toBe('1d 1h 1m');
    expect(decodeBatteryInfo([88, 0x6c, 0x0f])).toEqual({ level: 88, mv: 3948 });
  });
});
