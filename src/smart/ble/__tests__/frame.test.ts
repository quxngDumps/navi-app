import { encodeServer, validServer, findRequest, decodeServer, sameServer, serverWrite, crc16, decodeFall, encodeFall, fallAlarmWrite, isAccepted, ringtoneWrite, describeValue, firmwareVersion, INFO_KEYS, isEviewAdvert, moduleNumber, PRIVATE_KEYS, SETTING_KEYS, readRequest, takeFrames } from '../frame';

const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** Builds a device reply the same way the device frames one. */
function reply(sid: number, elements: [number, number[]][], flags = 0) {
  const body = [2, ...elements.flatMap(([key, value]) => [value.length + 1, key, ...value])];
  const crc = crc16(body);
  return [0xab, flags, body.length & 0xff, body.length >> 8, crc & 0xff, crc >> 8, sid & 0xff, sid >> 8, ...body];
}

// The real reply from an EV07BA over Bluetooth, 2026-11-09.
const EV07BA = 'ab 00 1e 00 dd 25 00 01 02 05 01 04 05 18 20 05 02 02 2d 00 01 10 03 38 36 32 35 39 36 30 38 35 39 33 32 37 31 37'.split(' ').map(h => parseInt(h, 16));

it('decodes a real EV07BA reply', () => {
  const [frame] = takeFrames(EV07BA).frames;
  expect(frame).toMatchObject({ sid: 256, cmd: 2, failed: false });
  expect(moduleNumber(frame!.elements[0]!.value)).toBe('20180504');
  expect(firmwareVersion(frame!.elements[1]!.value)).toBe('v1.0.45.2');
  expect(describeValue(frame!.elements[2]!.value)).toBe('862596085932717');
});

it('recognises an EView broadcast by its signature', () => {
  const data = [0, 4, 5, 24, 32, 90, 1, 0];
  const crc = crc16([0x34, 0x12, ...data]);
  expect(isEviewAdvert([...data, crc & 0xff, crc >> 8])).toBe(true);
  expect(isEviewAdvert([...data, 0, 0])).toBe(false);
  expect(isEviewAdvert(undefined)).toBe(false);
});

it('never reads passwords or mobile-network credentials', () => {
  const keys = SETTING_KEYS.map(([key]) => key);
  for (const secret of [13, 64, 65, 66, 67]) expect(keys).not.toContain(secret);
  for (const key of PRIVATE_KEYS) expect(keys).toContain(key);
});

it('builds the ringtone write for 0 to 100', () => {
  const body = [2, 2, 16, 90];
  const crc = crc16(body);
  expect(ringtoneWrite(90, 257)).toEqual([0xab, 0x10, 4, 0, crc & 0xff, crc >> 8, 1, 1, ...body]);
  expect(() => ringtoneWrite(101, 1)).toThrow();
  expect(() => ringtoneWrite(-1, 1)).toThrow();
  expect(ringtoneWrite(50, 1).slice(8)).toEqual([2, 2, 16, 50]);
});

it('reads the device acknowledgement of a write', () => {
  const ack = (code: number) => ({ sid: 1, failed: false, cmd: 127, elements: [{ key: code, value: [] }] });
  expect(isAccepted(ack(0))).toBe(true);
  expect(isAccepted(ack(19))).toBe(false);
});

it('computes CRC-16/XMODEM', () => {
  expect(crc16(ascii('123456789'))).toBe(0x31c3);
});

it('builds the read request for model, firmware and IMEI', () => {
  const body = [2, 4, 0xf0, 1, 2, 3];
  const crc = crc16(body);
  expect(readRequest([INFO_KEYS.model, INFO_KEYS.firmware, INFO_KEYS.imei], 0x0100)).toEqual([0xab, 0x10, 6, 0, crc & 0xff, crc >> 8, 0x00, 0x01, ...body]);
});

it('reads a reply and its elements', () => {
  const { frames, rest } = takeFrames(reply(256, [[1, ascii('EV07BA')], [2, ascii('V1.05')]]));
  expect(rest).toEqual([]);
  expect(frames).toEqual([{ sid: 256, failed: false, cmd: 2, elements: [{ key: 1, value: ascii('EV07BA') }, { key: 2, value: ascii('V1.05') }] }]);
});

it('waits for the rest of a reply split across notifications', () => {
  const whole = reply(7, [[3, ascii('860000000010001')]]);
  const first = takeFrames(whole.slice(0, 11));
  expect(first.frames).toEqual([]);
  expect(takeFrames([...first.rest, ...whole.slice(11)]).frames).toHaveLength(1);
});

it('rejects a corrupted reply and skips stray bytes', () => {
  const bad = reply(1, [[1, ascii('EV04')]]);
  bad[bad.length - 1] = bad.at(-1)! ^ 0xff;
  expect(takeFrames(bad).frames).toEqual([]);
  expect(takeFrames([0x00, 0x11, ...reply(2, [[1, [1]]])]).frames[0]?.sid).toBe(2);
});

it('reports the error flag', () => {
  expect(takeFrames(reply(3, [], 0x20)).frames[0]?.failed).toBe(true);
});

it('shows readable values as text and others as hex', () => {
  expect(describeValue([...ascii('V1.05'), 0])).toBe('V1.05');
  expect(describeValue([0x86, 0x01])).toBe('86 01');
});

describe('fall alarm', () => {
  it('packs on, call and level into one byte', () => {
    expect(encodeFall({ on: true, call: false, level: 5 })).toBe(0x85);
    expect(encodeFall({ on: true, call: true, level: 9 })).toBe(0xc9);
    expect(encodeFall({ on: false, call: false, level: 1 })).toBe(0x01);
  });
  it('reads it back', () => {
    expect(decodeFall([0xc9])).toEqual({ on: true, call: true, level: 9 });
    expect(decodeFall([])).toBeNull();
  });
  it('builds a write for key 86 and refuses levels outside 1 to 9', () => {
    const frame = fallAlarmWrite({ on: true, call: false, level: 5 }, 7);
    expect(frame.slice(8)).toEqual([2, 2, 86, 0x85]);
    expect(() => fallAlarmWrite({ on: true, call: false, level: 0 }, 7)).toThrow();
    expect(() => fallAlarmWrite({ on: true, call: false, level: 10 }, 7)).toThrow();
  });
});

describe('server address (key 0x43)', () => {
  const ascii = (text: string) => [...text].map(ch => ch.charCodeAt(0));
  // Shaped like the vendor's default from the protocol table: TCP, mobile data on, port 5050, a host name.
  const vendor = [0x80, 5050 & 0xff, 5050 >> 8, ...ascii('vendor.example.test')];

  it('decodes flag, port and host', () => {
    expect(decodeServer(vendor)).toEqual({ gprs: true, udp: false, port: 5050, host: 'vendor.example.test' });
    expect(decodeServer([0x81, 0x26, 0x89, ...ascii('a.example'), 0])).toEqual({ gprs: true, udp: true, port: 35110, host: 'a.example' });
  });
  it('refuses values that are not an address', () => {
    expect(decodeServer(null)).toBeNull();
    expect(decodeServer([0x80, 1, 2])).toBeNull();
    expect(decodeServer([0x80, 1, 2, 0x01, 0x02])).toBeNull();
  });
  it('builds a write that decodes back to the same address', () => {
    const target = { gprs: true, udp: false, port: 35110, host: 'gps.example.org' };
    const [frame] = takeFrames(serverWrite(target, 600)).frames;
    expect(frame).toMatchObject({ sid: 600, cmd: 2 });
    expect(frame!.elements[0]!.key).toBe(0x43);
    expect(decodeServer(frame!.elements[0]!.value)).toEqual(target);
    // The element length counts the key byte and the whole value.
    expect(serverWrite(target, 1)[9]).toBe(1 + 3 + target.host.length);
  });
  it('rejects a bad port or host before anything is built', () => {
    const ok = { gprs: true, udp: false, port: 5050, host: 'a.example' };
    expect(() => serverWrite({ ...ok, port: 0 }, 1)).toThrow();
    expect(() => serverWrite({ ...ok, port: 70000 }, 1)).toThrow();
    expect(() => serverWrite({ ...ok, host: 'bad host!' }, 1)).toThrow();
    expect(() => serverWrite({ ...ok, host: 'a'.repeat(60) }, 1)).toThrow();
  });
  it('compares addresses ignoring letter case in the host', () => {
    const a = { gprs: true, udp: false, port: 1, host: 'Gps.Example' };
    expect(sameServer(a, { ...a, host: 'gps.example' })).toBe(true);
    expect(sameServer(a, { ...a, port: 2 })).toBe(false);
    expect(sameServer(null, a)).toBe(false);
  });
});

describe('Find Me', () => {
  it('is a system command (type 4) with key 0x13 and no value', () => {
    const [frame] = takeFrames(findRequest(700)).frames;
    expect(frame).toMatchObject({ sid: 700, cmd: 4, failed: false });
    expect(frame!.elements).toEqual([{ key: 0x13, value: [] }]);
  });
  it('has a body of exactly three bytes, like the vendor reboot and shutdown commands', () => {
    expect(findRequest(1).slice(8)).toEqual([4, 1, 0x13]);
  });
});

describe('server address helpers', () => {
  const ok = { gprs: true, udp: false, port: 35110, host: 'gps.example.org' };
  it('encodes the value bytes the device reports back', () => {
    expect(decodeServer(encodeServer(ok))).toEqual(ok);
    expect(encodeServer({ ...ok, udp: true })[0]).toBe(0x81);
    expect(encodeServer({ ...ok, gprs: false })[0]).toBe(0x00);
  });
  it('says what can be written', () => {
    expect(validServer(ok)).toBe(true);
    expect(validServer({ host: '10.0.0.5', port: 1 })).toBe(true);
    expect(validServer({ host: '', port: 80 })).toBe(false);
    expect(validServer({ host: 'a b', port: 80 })).toBe(false);
    expect(validServer({ host: 'a.example', port: NaN })).toBe(false);
    expect(validServer({ host: 'a.example', port: 65536 })).toBe(false);
  });
});
