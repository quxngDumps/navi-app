// Add device: pick a nearby device, see its server, point it at NaviCare, wait for it to appear in My Devices.
// The Bluetooth steps are mocked (setup.ts); the fake fleet supplies the device that "arrives".
import i18next from 'i18next';
import { Alert } from 'react-native';
import { fireEvent, screen } from 'expo-router/testing-library';

import { SMART_IDS } from '@/api/fake/smartFixtures';
import { setTestProductVariant } from '@/config/variant';
import { clearJobs } from '@/commands/jobs';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

const mockInspect = jest.fn();
const mockPoint = jest.fn();
const mockRestore = jest.fn();
const mockRevert = jest.fn();
const mockRing = jest.fn();
jest.mock('@/smart/ble/setup', () => ({
  ...jest.requireActual('@/smart/ble/setup'),
  inspect: (...a: unknown[]) => mockInspect(...a),
  pointAt: (...a: unknown[]) => mockPoint(...a),
  restore: (...a: unknown[]) => mockRestore(...a),
  revertToVendor: (...a: unknown[]) => mockRevert(...a),
  ringDevice: (...a: unknown[]) => mockRing(...a),
  backupFor: () => null,
}));

jest.mock('react-native-ble-manager', () => ({
  __esModule: true,
  default: {
    start: jest.fn(async () => undefined),
    checkState: jest.fn(async () => 'on'),
    stopScan: jest.fn(async () => undefined),
    scan: jest.fn(async () => undefined),
    // The scan ends a moment after it starts, as a real one does.
    onStopScan: jest.fn((listener: () => void) => { setTimeout(listener, 0); return { remove: jest.fn() }; }),
    onDiscoverPeripheral: jest.fn((listener: (p: unknown) => void) => {
      const { crc16 } = jest.requireActual('@/smart/ble/frame');
      const data = [0, 1, 2, 3];
      const crc = crc16([0x34, 0x12, ...data]);
      listener({ id: 'AA:BB', name: 'EV07BA test', rssi: -50, advertising: { manufacturerData: { 1234: { bytes: [...data, crc & 0xff, crc >> 8] } } } });
      return { remove: jest.fn() };
    }),
  },
}));

jest.setTimeout(40_000);
const FIND = { timeout: 8000 };
const OTHER = { gprs: true, udp: false, port: 5050, host: 'old.example.org' };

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
  mockInspect.mockReset();
  mockPoint.mockReset();
  mockRestore.mockReset();
  mockRevert.mockReset();
  mockRing.mockReset();
  // Pressing the confirming button of the dialog.
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => buttons?.find(b => b.style !== 'cancel')?.onPress?.());
});
afterEach(() => {
  setTestProductVariant(null);
  jest.restoreAllMocks();
});

async function pickTheDevice() {
  await renderFakeApp('/smart/add-device');
  await fireEvent.press((await screen.findAllByLabelText('Scan', {}, FIND))[0]!);
  await fireEvent.press(await screen.findByLabelText('EV07BA test', {}, FIND));
}

describe('Add device', () => {
  it('is reached from the plus on My Devices', async () => {
    await renderFakeApp('/smart/devices');
    await fireEvent.press(await screen.findByLabelText('Add device', {}, FIND));
    expect(await screen.findByText(/^Turn on the device and Bluetooth/, {}, FIND)).toBeTruthy();
  });

  it('shows the device and the server it reports to, writes our address after confirming, then waits and opens it', async () => {
    mockInspect.mockResolvedValue({ imei: SMART_IDS.kim, server: OTHER });
    mockPoint.mockResolvedValue('saved');
    await pickTheDevice();
    expect(await screen.findByText('Another server', {}, FIND)).toBeTruthy();
    expect(screen.queryByText(/old\.example\.org/)).toBeNull();
    expect(screen.getByText('This device reports to another server.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Connect to NaviCare'));
    // The confirmation names the address that will be written.
    expect(Alert.alert).toHaveBeenCalledWith('Change the device\'s server?', expect.stringMatching(/^The device will report to NaviCare's server\./), expect.any(Array));
    expect(mockPoint).toHaveBeenCalledWith('AA:BB', SMART_IDS.kim, OTHER, expect.objectContaining({ gprs: true, udp: false }));
    // It is in the fake fleet, so it counts as having reported in.
    expect(await screen.findByText('Connected', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Open device')).toBeTruthy();
  });

  it('a device that already reports to us goes straight to waiting, with no write', async () => {
    const { ourServer } = jest.requireActual('@/smart/ble/setup') as typeof import('@/smart/ble/setup');
    mockInspect.mockResolvedValue({ imei: '999999999999999', server: ourServer() });
    await pickTheDevice();
    expect(await screen.findByText('This device already reports to NaviCare.', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Waiting for the device to report to NaviCare...')).toBeTruthy();
    expect(mockPoint).not.toHaveBeenCalled();
  });

  it('says so and stays put when the device refuses', async () => {
    mockInspect.mockResolvedValue({ imei: '999999999999999', server: OTHER });
    mockPoint.mockResolvedValue('refused');
    await pickTheDevice();
    await fireEvent.press(await screen.findByLabelText('Connect to NaviCare', {}, FIND));
    expect(await screen.findByText('The device refused the change. Nothing was saved.', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Connect to NaviCare')).toBeTruthy();
  });

  it('offers no write when the device will not say its ID', async () => {
    mockInspect.mockResolvedValue({ imei: null, server: null });
    await pickTheDevice();
    expect(await screen.findByText('The device did not report its server.', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText('Connect to NaviCare')).toBeNull();
  });

  it('returns a device to the original server after confirming the address', async () => {
    mockInspect.mockResolvedValue({ imei: '999999999999999', server: OTHER });
    mockRevert.mockResolvedValue('saved');
    await pickTheDevice();
    await fireEvent.press(await screen.findByLabelText('Revert to original server', {}, FIND));
    expect(Alert.alert).toHaveBeenCalledWith('Return the device to the original server?', expect.stringContaining('maker\'s own server'), expect.any(Array));
    expect(mockRevert).toHaveBeenCalledWith('AA:BB', '999999999999999');
    expect(await screen.findByText('Another server', {}, FIND)).toBeTruthy();
    expect(screen.queryByText(/vendor\.example/)).toBeNull();
    // It reports to the original server now, so there is nothing left to revert.
    expect(screen.queryByLabelText('Revert to original server')).toBeNull();
    expect(screen.getByLabelText('Connect to NaviCare')).toBeTruthy();
  });

  it('offers no revert for a device that already reports to the original server', async () => {
    const { vendorServer } = jest.requireActual('@/smart/ble/setup') as typeof import('@/smart/ble/setup');
    mockInspect.mockResolvedValue({ imei: '999999999999999', server: vendorServer() });
    await pickTheDevice();
    expect(await screen.findByLabelText('Connect to NaviCare', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText('Revert to original server')).toBeNull();
  });

  it('keeps the revert in reach while waiting for a device that has not shown up', async () => {
    const { ourServer } = jest.requireActual('@/smart/ble/setup') as typeof import('@/smart/ble/setup');
    mockInspect.mockResolvedValue({ imei: '999999999999999', server: ourServer() });
    await pickTheDevice();
    expect(await screen.findByLabelText('Revert to original server', {}, FIND)).toBeTruthy();
  });

  it('puts a ring button to the left of each device once the scan has finished, and rings that device', async () => {
    mockRing.mockResolvedValue('ringing');
    await renderFakeApp('/smart/add-device');
    await fireEvent.press((await screen.findAllByLabelText('Scan', {}, FIND))[0]!);
    await fireEvent.press(await screen.findByLabelText('Ring EV07BA test', {}, FIND));
    expect(mockRing).toHaveBeenCalledWith('AA:BB');
    expect(await screen.findByText('EV07BA test is ringing', {}, FIND)).toBeTruthy();
  });

  it('says so when the device cannot be reached to ring', async () => {
    mockRing.mockRejectedValue(new Error('Connect timed out'));
    await renderFakeApp('/smart/add-device');
    await fireEvent.press((await screen.findAllByLabelText('Scan', {}, FIND))[0]!);
    await fireEvent.press(await screen.findByLabelText('Ring EV07BA test', {}, FIND));
    expect(await screen.findByText('Could not reach EV07BA test. Try again closer.', {}, FIND)).toBeTruthy();
  });
});
