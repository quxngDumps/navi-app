// In `smart-fake`, all 30 Bluetooth settings tiles are enabled and writable over real EView BLE.
import i18next from 'i18next';
import { Alert } from 'react-native';
import { fireEvent, screen } from 'expo-router/testing-library';

import { setTestProductVariant, setTestSmartFake } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearJobs } from '@/commands/jobs';
import {
  BLE_KEYS, encodeAlarmClock, encodeAsciiConfig, encodeBeaconScanConfig, encodeButtonConfig, encodeContact30,
  encodeContinueLocateConfig, encodeDnd, encodeEnableSwitches, encodeLocationItem, encodeMeasureIntervalConfig,
  encodeMedicalIdConfig, encodeMotionAlert, encodeNoMotionAlert, encodeOverspeed, encodePhoneSwitchesConfig,
  encodePowerAlert, encodeSmsPassword, encodeSmsPrefixConfig, encodeSosOptionConfig, encodeTiltAlert,
  encodeTimeIntervals, encodeTimezone, encodeWelfare, encodeWorkingMode, writeU32,
} from '@/smart/ble/codecs';
import { TILES } from '@/smart/tiles';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

const mockLink = jest.fn();
jest.setTimeout(40_000);
jest.mock('@/smart/ble/useBleLink', () => ({ useBleLink: () => mockLink() }));

const writeValue = jest.fn();
const writeListItem = jest.fn();
const writeMany = jest.fn();
const sendCommand = jest.fn();
const saveServer = jest.fn();
const FIND = { timeout: 8000 };
const ROUTE = '?name=EV07BA%20fake-test';

const values: Record<number, number[]> = {
  [BLE_KEYS.model]: [0x04, 0x05, 0x18, 0x20],
  [BLE_KEYS.firmware]: [45, 0, 0, 1],
  [BLE_KEYS.imei]: [...'862000000000001'].map(ch => ch.charCodeAt(0)),
  [BLE_KEYS.iccid]: [...'89840480001234567890'].map(ch => ch.charCodeAt(0)),
  [BLE_KEYS.mac]: [0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff],
  [BLE_KEYS.runTime]: writeU32(3665),
  [BLE_KEYS.battery]: [85, 0x20, 0x0f],
  [BLE_KEYS.workingMode]: encodeWorkingMode({ mode: 2, workTime: 3600 }),
  [BLE_KEYS.dnd]: encodeDnd({ on: false, startHour: 22, startMinute: 0, endHour: 6, endMinute: 0 }),
  [BLE_KEYS.smsPassword]: encodeSmsPassword({ on: false, code: '123456' }),
  [BLE_KEYS.timezone]: encodeTimezone(420),
  [BLE_KEYS.switches]: encodeEnableSwitches({ led: true, agps: true, longSms: true }, [0x7f, 0, 0, 0]),
  [BLE_KEYS.ringtone]: [80],
  [BLE_KEYS.mic]: [12],
  [BLE_KEYS.speaker]: [90],
  [BLE_KEYS.promptVolume]: [70],
  [BLE_KEYS.sosButton]: encodeButtonConfig({ on: true, doublePress: false, task: 15, tenths: 20, feedback: 3 }, true),
  [BLE_KEYS.smsPrefix]: encodeSmsPrefixConfig({ on: true, text: 'Mom' }),
  [BLE_KEYS.sosOption]: encodeSosOptionConfig({ talk: 600, ring: 20, cycles: 1, cycleInterval: null }),
  [BLE_KEYS.phoneSwitches]: encodePhoneSwitchesConfig({ rings: 5, autoAnswer: true, callWhitelist: false, buttonHangup: true, smsWhitelist: false, incomingRing: true, incomingVibrate: true }),
  [BLE_KEYS.medicalId]: encodeMedicalIdConfig({ name: 'Ba', height: 170, weight: 65, bloodType: 0, rhPositive: true, gender: 0, birthday: 0, url: [], headUrl: [] }),
  [BLE_KEYS.apn]: encodeAsciiConfig('v-internet', 31),
  [BLE_KEYS.apnUser]: [],
  [BLE_KEYS.apnPass]: [],
  [BLE_KEYS.server]: [0x80, 5050 & 0xff, 5050 >> 8, ...'old.example.org'.split('').map(c => c.charCodeAt(0))],
  [BLE_KEYS.timeIntervals]: encodeTimeIntervals({ heartbeatOn: true, heartbeatSec: 600, movingSec: 180, stillSec: 600 }),
  [BLE_KEYS.continueLocate]: encodeContinueLocateConfig({ interval: 10, time: 600 }),
  [BLE_KEYS.heartRate]: encodeMeasureIntervalConfig({ on: true, seconds: 600 }),
  [BLE_KEYS.spo2]: encodeMeasureIntervalConfig({ on: true, seconds: 900 }),
  [BLE_KEYS.powerAlert]: encodePowerAlert({ lowThreshold: 20, voiceThreshold: 25, lowAlert: true, voicePrompt: true, powerOnAlert: false, powerOffAlert: true, powerOnSms: false, powerOffSms: false }),
  [BLE_KEYS.motionAlert]: encodeMotionAlert({ on: false, dial: false, cooldown: 120, active: 3 }),
  [BLE_KEYS.noMotionAlert]: encodeNoMotionAlert({ on: true, dial: false, seconds: 300 }),
  [BLE_KEYS.overspeed]: encodeOverspeed({ on: false, kmh: 80 }),
  [BLE_KEYS.tiltAlert]: encodeTiltAlert({ on: false, dial: false, seconds: 30, angle: 45 }),
  [BLE_KEYS.welfare]: encodeWelfare({ on: true, intervalSec: 3600, warningSec: 300, call: false }),
  [BLE_KEYS.beaconScan]: encodeBeaconScanConfig({ scan: 5, sleep: 55 }),
};

const lists: Record<number, number[][]> = {
  [BLE_KEYS.contacts]: [encodeContact30({ slot: 1, enabled: true, sms: true, call: true, noSim: false, number: '0900000001' })],
  [BLE_KEYS.alarmClock]: [encodeAlarmClock({ index: 0, on: true, hour: 7, minute: 30, days: 127, seconds: 30, ring: 1, medicine: false, label: '' })],
  [BLE_KEYS.homeWifi]: [encodeLocationItem({ index: 0, enabled: true, mac: 'AA:BB:CC:DD:EE:FF', lat: 21.0285, lon: 105.8048, description: 'Home' }, 49)],
  [BLE_KEYS.beaconList]: [],
};

const base = {
  state: 'connected', problem: '', fall: { on: true, call: false, level: 5 }, ringtone: 80, busy: false, reading: false,
  values, lists, saveFall: jest.fn(), saveRingtone: jest.fn(), saveServer, restoreServer: jest.fn(),
  writeValue, writeListItem, writeMany, sendCommand, retry: jest.fn(),
};

beforeAll(async () => {
  initI18n('en');
  await i18next.changeLanguage('en');
});

beforeEach(() => {
  setTestProductVariant('smart');
  setTestSmartFake(true);
  applyVariantStrings();
  clearJobs();
  clearProfiles();
  prefsStore().clearAll();
  prefsStore().set(PREF.mode, 'demo');
  mockLink.mockReset();
  writeValue.mockReset().mockResolvedValue('saved');
  writeListItem.mockReset().mockResolvedValue('saved');
  writeMany.mockReset().mockResolvedValue('saved');
  sendCommand.mockReset().mockResolvedValue('ok');
  saveServer.mockReset().mockResolvedValue('saved');
  mockLink.mockReturnValue(base);
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => buttons?.find(b => b.style !== 'cancel')?.onPress?.());
});

afterEach(() => {
  setTestProductVariant(null);
  setTestSmartFake(null);
  jest.restoreAllMocks();
});

describe('smart-fake Bluetooth settings', () => {
  it('enables all 30 settings tiles with zero dimmed tiles', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB${ROUTE}`);
    expect(await screen.findByText('General', {}, FIND)).toBeTruthy();
    expect(screen.queryByText(/Not available over Bluetooth yet/)).toBeNull();
    expect(screen.queryByText(/Grey tiles/)).toBeNull();
    expect(TILES).toHaveLength(30);
    for (const label of ['Contacts', 'Low battery', 'Motion alarm', 'Time Zone', 'Find device', 'Home Wi-Fi', 'Working mode', 'Alarm clock', 'Quiet hours', 'SMS password', 'Heartbeat', 'Clear GPS data', 'Reboot', 'Shutdown']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it('edits and saves contacts over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/contacts${ROUTE}`);
    expect(await screen.findByText('0900000001', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByText('0900000001'));
    await fireEvent.changeText(screen.getByLabelText('Phone Number'), '0911111111');
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(writeListItem).toHaveBeenCalledWith(BLE_KEYS.contacts, expect.any(Array), expect.any(Function));
  });

  it('edits all four volume channels over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/volume${ROUTE}`);
    expect(await screen.findByText('Ring tone level', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Microphone level')).toBeTruthy();
    expect(screen.getByText('Speaker level')).toBeTruthy();
    expect(screen.getByText('Voice Prompt level')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(writeMany).toHaveBeenCalled();
  });

  it('edits function switches over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/switches${ROUTE}`);
    expect(await screen.findByLabelText('Enable GPS Locate', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Enable GPS Locate'));
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(writeValue).toHaveBeenCalledWith(BLE_KEYS.switches, expect.any(Array));
  });

  it('edits timezone over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/timezone${ROUTE}`);
    expect(await screen.findByText('UTC+07:00', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(writeValue).toHaveBeenCalledWith(BLE_KEYS.timezone, [28]);
  });

  it('edits SMS password over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/smsPassword${ROUTE}`);
    expect(await screen.findByLabelText('Require SMS password', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(writeValue).toHaveBeenCalledWith(BLE_KEYS.smsPassword, expect.any(Array));
  });

  it('sends Find Me over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/find${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Ring device now', {}, FIND));
    expect(sendCommand).toHaveBeenCalledTimes(1);
  });

  it('confirms before sending Reboot over BLE', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/reboot${ROUTE}`);
    await fireEvent.press(await screen.findByLabelText('Reboot', {}, FIND));
    expect(Alert.alert).toHaveBeenCalledWith('Reboot device now?', expect.any(String), expect.any(Array));
    expect(sendCommand).toHaveBeenCalledTimes(1);
  });

  it('shows APN form alongside server settings on Internet', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/internet${ROUTE}`);
    expect(await screen.findByDisplayValue('v-internet', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Save APN to device'));
    expect(writeMany).toHaveBeenCalled();
  });

  it('shows extended hardware details on Device info', async () => {
    await renderFakeApp(`/smart/bluetooth/AA-BB/deviceInfo${ROUTE}`);
    expect(await screen.findByText('89840480001234567890', {}, FIND)).toBeTruthy();
    expect(screen.getByText('AA:BB:CC:DD:EE:FF')).toBeTruthy();
    expect(screen.getByText('85% (3872 mV)')).toBeTruthy();
  });
});
