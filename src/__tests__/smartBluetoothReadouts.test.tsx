// The Bluetooth page of a connected device lists what the device reported for the settings the server cannot drive.
import i18next from 'i18next';
import { Alert } from 'react-native';
import { fireEvent, screen } from 'expo-router/testing-library';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearJobs } from '@/commands/jobs';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

const mockLink = jest.fn();
jest.setTimeout(40_000);
jest.mock('@/smart/ble/useBleLink', () => ({ useBleLink: () => mockLink() }));

const saveServer = jest.fn();
const restoreServer = jest.fn();
const base = { state: 'connected', problem: '', fall: null, ringtone: null, busy: false, reading: false, saveFall: jest.fn(), saveRingtone: jest.fn(), saveServer, restoreServer, retry: jest.fn() };
const FIND = { timeout: 8000 };

beforeAll(async () => {
  initI18n('en');
  await i18next.changeLanguage('en');
});
beforeEach(() => {
  setTestProductVariant('smart');
  applyVariantStrings();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  mockLink.mockReset();
  saveServer.mockReset();
  restoreServer.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => buttons?.find(b => b.style !== 'cancel')?.onPress?.());
});
afterEach(() => {
  setTestProductVariant(null);
  jest.restoreAllMocks();
});

const word = 0x8000 | (15 << 9) | (20 << 2) | 3;
const values = {
  1: [0x04, 0x05, 0x18, 0x20],
  2: [45, 0, 0, 1],
  3: [...'862000000000001'].map(ch => ch.charCodeAt(0)),
  50: [0x58, 0x02, 20, 1],
  32: [word & 0xff, word >> 8],
  28: [70],
  70: [0x58, 0x02, 0, 0x80],
};
const ROUTE = '?name=EV07BA%20test';

describe('Bluetooth settings grid', () => {
  it('shows the same grid as the server settings, with grey tiles for what Bluetooth cannot do yet', async () => {
    mockLink.mockReturnValue({ ...base, fall: { on: true, call: true, level: 4 }, ringtone: 100, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    expect(await screen.findByText('General', {}, FIND)).toBeTruthy();
    for (const label of ['More', 'Advanced', 'SOS option', 'Fall alarm', 'Device info']) expect(screen.getByText(label)).toBeTruthy();
    // A tile the device can show opens; contacts are not available over Bluetooth yet.
    expect(screen.getByLabelText('SOS option')).toBeTruthy();
    expect(screen.getByLabelText('Contacts, Not available over Bluetooth yet.')).toBeTruthy();
    expect(screen.getByText('CONNECTED')).toBeTruthy();
  });

  it('says why a grey tile does nothing', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Contacts, Not available over Bluetooth yet.', {}, FIND));
    expect(await screen.findByText('Not available over Bluetooth yet.', {}, FIND)).toBeTruthy();
  });

  it('opens a tile that shows what the device reported', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('SOS option', {}, FIND));
    expect(await screen.findByText('Talk 600 s, ring 20 s, 1 rounds', {}, FIND)).toBeTruthy();
    expect(screen.getByText('View only. These cannot be changed over Bluetooth yet.')).toBeTruthy();
  });
});

describe('Bluetooth tile pages', () => {
  it('buttons lists the three buttons and says when a key was not reported', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/buttons${ROUTE}`);
    expect(await screen.findByText('SOS button', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Hold 2.0 s: SOS')).toBeTruthy();
    expect(screen.getAllByText('Not reported')).toHaveLength(2);
  });

  it('heart rate shows its interval', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/heartRate${ROUTE}`);
    expect(await screen.findByText('Every 10 min', {}, FIND)).toBeTruthy();
  });

  it('volume changes the ringtone and shows the prompt volume', async () => {
    mockLink.mockReturnValue({ ...base, ringtone: 100, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/volume${ROUTE}`);
    expect(await screen.findByText('Ringtone volume', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Voice prompt volume')).toBeTruthy();
    expect(screen.getByText('70%')).toBeTruthy();
  });

  it('fall alarm keeps its saving form', async () => {
    mockLink.mockReturnValue({ ...base, fall: { on: true, call: false, level: 5 }, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/fall${ROUTE}`);
    expect(await screen.findByText('Sensitivity', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Save')).toBeTruthy();
  });

  it('device info shows model, firmware and ID from the identity keys', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/deviceInfo${ROUTE}`);
    expect(await screen.findByText('v1.0.0.45', {}, FIND)).toBeTruthy();
    expect(screen.getByText('862000000000001')).toBeTruthy();
  });

  it('shows a reading state while the device is still being read', async () => {
    mockLink.mockReturnValue({ ...base, reading: true, busy: true, values: {} });
    await renderFakeApp(`/smart/bluetooth/AA-BB/sos${ROUTE}`);
    expect(await screen.findByText('Reading settings...', {}, FIND)).toBeTruthy();
  });

  it('a tile Bluetooth cannot do says so', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/contacts${ROUTE}`);
    expect(await screen.findByText('Not available over Bluetooth yet.', {}, FIND)).toBeTruthy();
  });

  it('shows the reconnect button when the connection failed', async () => {
    mockLink.mockReturnValue({ ...base, state: 'failed', problem: 'Connect timed out', values: {} });
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    expect(await screen.findByLabelText('Reconnect', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('General')).toBeNull();
  });
});

describe('Bluetooth server address', () => {
  const ascii = (text: string) => [...text].map(ch => ch.charCodeAt(0));
  const server = (host: string, port: number) => [0x80, port & 0xff, port >> 8, ...ascii(host)];
  const withServer = { ...values, 67: server('old.example.org', 5050) };

  it('shows where the device reports and lets the address be changed after confirming it', async () => {
    saveServer.mockResolvedValue('saved');
    mockLink.mockReturnValue({ ...base, values: withServer });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    expect(await screen.findByText('old.example.org:5050 TCP', {}, FIND)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Server address'), '203.0.113.7');
    await fireEvent.changeText(screen.getByLabelText('Port'), '35110');
    await fireEvent.press(screen.getByLabelText('Save to device'));
    expect(Alert.alert).toHaveBeenCalledWith('Change the device\'s server?', 'The device will report to 203.0.113.7:35110. The old address is kept on this phone so you can restore it.', expect.any(Array));
    expect(saveServer).toHaveBeenCalledWith({ gprs: true, udp: false, host: '203.0.113.7', port: 35110 });
  });

  it('never shows the NaviCare server address, even when the device reports to it', async () => {
    const { ourServer } = jest.requireActual('@/smart/ble/setup') as typeof import('@/smart/ble/setup');
    const ours = ourServer();
    mockLink.mockReturnValue({ ...base, values: { ...values, 67: server(ours.host, ours.port) } });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    expect(await screen.findByText("NaviCare's server", {}, FIND)).toBeTruthy();
    expect(screen.queryByText(new RegExp(ours.host.replace(/\./g, '\\.')))).toBeNull();
    expect(screen.getByLabelText('Server address').props.value).toBe('');
  });

  it('fills the fields from the NaviCare server and the original server', async () => {
    mockLink.mockReturnValue({ ...base, values: withServer });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Use original server', {}, FIND));
    expect(screen.getByDisplayValue('vendor.example.test')).toBeTruthy();
    expect(screen.getByDisplayValue('6060')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Use NaviCare server'));
    expect(screen.getByDisplayValue('40000')).toBeTruthy();
  });

  it('does not save a bad port or an unchanged address', async () => {
    mockLink.mockReturnValue({ ...base, values: withServer });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Save to device', {}, FIND));
    expect(Alert.alert).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Port'), '70000');
    expect(await screen.findByText('Enter a host name or IP and a port from 1 to 65535.', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save to device'));
    expect(saveServer).not.toHaveBeenCalled();
  });

  it('offers to restore the address saved before the first change', async () => {
    restoreServer.mockResolvedValue('saved');
    // A saved address exists for this device (its ID is in the identity keys).
    prefsStore().set(PREF.serverBackup, JSON.stringify({ '862000000000001': { gprs: true, udp: false, port: 6060, host: 'vendor.example.test' } }));
    mockLink.mockReturnValue({ ...base, values: withServer });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Restore old server (vendor.example.test:6060)', {}, FIND));
    expect(restoreServer).toHaveBeenCalled();
  });

  it('says so when the device does not report its server', async () => {
    mockLink.mockReturnValue({ ...base, values });
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    expect(await screen.findByText('The device did not report its server.', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText('Save to device')).toBeNull();
  });

  it('opens from the grid like any other tile', async () => {
    mockLink.mockReturnValue({ ...base, values: withServer });
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Internet', {}, FIND));
    expect(await screen.findByText('old.example.org:5050 TCP', {}, FIND)).toBeTruthy();
  });
});
