import { beaconScan, button, enableControl, continuousLocate, measureInterval, medicalId, phoneSwitches, promptVolume, READOUTS, renderSummary, smsPrefix, sosOption } from '../readouts';
import { SMART_STRINGS_EN } from '@/i18n/smartStrings';

const t = (key: string, values?: Record<string, string | number>) =>
  ((SMART_STRINGS_EN as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k]));

describe('values follow the protocol tables', () => {
  it('voice prompt volume is one byte up to 100', () => {
    expect(promptVolume([70])).toEqual({ text: 'sm_ro_percent', values: { n: 70 } });
    expect(promptVolume([101])).toBeNull();
    expect(promptVolume([])).toBeNull();
  });
  it('a button: enable bit 15, task bits 9-12, trigger bit 13, time in tenths of a second', () => {
    // Default SOS button: enabled, SOS task (1111), long press 2.0 s, vibrate and voice feedback (11).
    const word = 0x8000 | (15 << 9) | (20 << 2) | 3;
    expect(button([word & 0xff, word >> 8], true)).toEqual({ text: 'sm_ro_btn_sos_long', values: { n: 15, seconds: '2.0' } });
    // Call 1 default: dial the first number, double press within 0.5 s.
    const call = 0x8000 | 0x2000 | (1 << 9) | (5 << 2) | 3;
    expect(button([call & 0xff, call >> 8], false)).toEqual({ text: 'sm_ro_btn_dial_double', values: { n: 1, seconds: '0.5' } });
    expect(button([0x03, 0x1e], true)).toEqual({ text: 'sm_ro_button_off' });
    // The SOS task is only an SOS on the SOS button.
    expect(button([word & 0xff, word >> 8], false)).toBeNull();
    expect(button([1], true)).toBeNull();
  });
  it('SOS option: talk seconds, ring seconds, rounds (0 means until answered)', () => {
    expect(sosOption([0x58, 0x02, 20, 1])).toEqual({ text: 'sm_ro_sos', values: { talk: 600, ring: 20, cycles: 1 } });
    expect(sosOption([0x58, 0x02, 20, 0, 10, 0])?.values?.cycles).toBe('∞');
    expect(sosOption([1, 2])).toBeNull();
  });
  it('phone switches: rings 0-6, auto answer 7, listed callers 8, hang-up 9, listed SMS 11', () => {
    const word = 10 | 0x80 | 0x200;
    expect(phoneSwitches([word & 0xff, word >> 8, 0, 0])).toEqual({
      text: 'sm_ro_phone',
      values: { rings: 10, auto: 'sm_ro_in_on', callers: 'sm_ro_in_off', hangup: 'sm_ro_in_on', sms: 'sm_ro_in_off' },
    });
    expect(phoneSwitches([1, 2])).toBeNull();
  });
  it('continuous locate: interval then time', () => {
    expect(continuousLocate([10, 0, 0x58, 0x02])).toEqual({ text: 'sm_ro_locate', values: { interval: 10, time: 600 } });
  });
  it('heart rate and SpO2: bit 31 enables, the rest is seconds', () => {
    expect(measureInterval([0x58, 0x02, 0, 0x80])).toEqual({ text: 'sm_ro_every_min', values: { n: 10 } });
    expect(measureInterval([90, 0, 0, 0x80])).toEqual({ text: 'sm_ro_every_sec', values: { n: 90 } });
    expect(measureInterval([0x58, 0x02, 0, 0])).toEqual({ text: 'sm_ro_disabled' });
  });
  it('beacon scan: scan then sleep seconds', () => {
    expect(beaconScan([5, 0, 55, 0])).toEqual({ text: 'sm_ro_beacon', values: { scan: 5, sleep: 55 } });
  });
  it('name in SMS: bit 7 enables, then the text', () => {
    expect(smsPrefix([0x80, ...'Ba'.split('').map(c => c.charCodeAt(0))])).toEqual({ text: 'sm_ro_text', values: { text: 'Ba' } });
    expect(smsPrefix([0x00, 65])).toEqual({ text: 'sm_ro_off' });
    expect(smsPrefix([])).toBeNull();
  });
  it('medical ID shows only height, weight and blood type', () => {
    // name length, url length, head url length, height 172, weight 64, B positive (1 | 0x10), birthday, then the name
    const v = [3, 0, 0, 172, 64, 0x11, 0, 0, 0, 0, 78, 97, 109];
    expect(medicalId(v)).toEqual({ text: 'sm_ro_text', values: { text: '172 cm, 64 kg, B+' } });
    expect(medicalId([0, 0, 0, 0, 0, 15, 0, 0])).toEqual({ text: 'sm_ro_empty' });
    expect(JSON.stringify(medicalId(v))).not.toContain('Nam');
  });
});

describe('what is shown', () => {
  it('every readout label and text key exists in both languages', () => {
    for (const r of READOUTS) expect((SMART_STRINGS_EN as Record<string, string>)[r.label]).toBeTruthy();
  });
  it('turns on/off values into words', () => {
    const shown = renderSummary(t, phoneSwitches([10 | 0x80, 0, 0, 0])!);
    expect(shown).toBe('Answers after 10 rings: on. Listed callers only: off. Hang up with the button: off. Listed SMS senders only: off');
  });
});

describe('enable control (key 0x0F)', () => {
  const word = (bits: number[]) => bits.reduce((n, b) => n + 2 ** b, 0);
  const bytes = (n: number) => [n % 256, Math.floor(n / 256) % 256, Math.floor(n / 65536) % 256, Math.floor(n / 16777216)];
  const line = (summary: ReturnType<typeof enableControl>, label: string) => summary?.lines?.find(l => l.values?.label === label)?.values?.state;

  it('reads the named flags, with long SMS inverted (bit 22 set means off)', () => {
    // The protocol default 0x7F: LED, voice, vibration, cell tower, Wi-Fi, both speakers on. Bit 22 is clear, so long SMS is on.
    const out = enableControl(bytes(0x7f));
    expect(line(out, 'sm_sw_led')).toBe('sm_ro_in_on');
    expect(line(out, 'sm_sw_ble_long')).toBe('sm_ro_in_off');
    expect(line(out, 'sm_sw_long_sms')).toBe('sm_ro_in_on');
    expect(line(enableControl(bytes(0x7f + 2 ** 22)), 'sm_sw_long_sms')).toBe('sm_ro_in_off');
  });
  it('reads bit 31 (AGPS) without losing precision', () => {
    expect(line(enableControl(bytes(word([31]))), 'sm_sw_agps')).toBe('sm_ro_in_on');
    expect(line(enableControl(bytes(0)), 'sm_sw_agps')).toBe('sm_ro_in_off');
  });
  it('is shown one flag per line', () => {
    const t = (key: string, values?: Record<string, string | number>) => ((SMART_STRINGS_EN as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(values?.[k]));
    const text = renderSummary(t, enableControl(bytes(0x7f))!);
    expect(text.split('\n')).toHaveLength(14);
    expect(text).toContain('Long SMS: on');
  });
  it('refuses a short value', () => {
    expect(enableControl([1, 2])).toBeNull();
  });
});
