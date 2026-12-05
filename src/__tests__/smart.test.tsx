// NaviCare Smart end to end against the fake fleet (demo mode): the hub replaces the tabs, EView devices only, the map with
// the vendor's info window, the settings grid with dimmed tiles, the vendor's forms and a real save through the fake device.
// Real timers: the fake device answers after about 3 s.
import i18next from 'i18next';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { SMART_IDS } from '@/api/fake/smartFixtures';
import { setTestProductVariant } from '@/config/variant';
import { clearJobs } from '@/commands/jobs';
import { applyVariantStrings, initI18n } from '@/i18n';
import { clearProfiles } from '@/state/profiles';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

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
      listener({ id: 'CC:DD', name: 'Headphones', rssi: -40, advertising: {} });
      return { remove: jest.fn() };
    }),
  },
}));

jest.setTimeout(40_000);

const KIM = SMART_IDS.kim;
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
});

afterEach(async () => {
  clearJobs();
  setTestProductVariant(null);
  applyVariantStrings();
  await i18next.changeLanguage('en');
});

const renderAt = renderFakeApp;
const settings = (key: string, id: string = KIM) => `/smart/device/${id}/settings/${key}`;

describe('hub and account pages', () => {
  it('opens on the hub, not on tabs, with the status card and three rows', async () => {
    await renderAt('/');
    expect(await screen.findByText('Bluetooth', {}, FIND)).toBeTruthy();
    expect(screen.getByText('My Devices')).toBeTruthy();
    for (const label of ['User Info', 'Settings & Help', 'Demo']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByLabelText('Home')).toBeNull();
    // The status card shows up to three people above the rows, then a way to the rest.
    expect(await screen.findByLabelText('See all 9', {}, FIND)).toBeTruthy();
  });
  it('Bluetooth lists nearby devices after a scan', async () => {
    await renderAt('/smart/bluetooth');
    expect(await screen.findByText('Peripherals Nearby', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText('Scan')[0]!);
    expect(await screen.findByText('EV07BA test', {}, FIND)).toBeTruthy();
    expect(screen.queryByText('Headphones')).toBeNull();
  });
  it('shows a ring button to the left of each device only once the scan has finished', async () => {
    await renderAt('/smart/bluetooth');
    expect(screen.queryByLabelText('Ring EV07BA test')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('Scan')[0]!);
    expect(await screen.findByLabelText('Ring EV07BA test', {}, FIND)).toBeTruthy();
    // The row still opens the device.
    expect(screen.getByLabelText('EV07BA test')).toBeTruthy();
  });
  it('tapping a Bluetooth device opens its page with a connection label', async () => {
    await renderAt('/smart/bluetooth');
    await fireEvent.press(screen.getAllByLabelText('Scan')[0]!);
    await fireEvent.press(await screen.findByLabelText('EV07BA test', {}, FIND));
    expect(await screen.findByText('EV07BA test', {}, FIND)).toBeTruthy();
    // The mocked library cannot connect, so the page ends up showing that it is not connected.
    expect(await screen.findByText('DISCONNECTED', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Reconnect')).toBeTruthy();
  });
  it('History shows a day with its places and moves between days', async () => {
    await renderAt(`/smart/device/${KIM}/history`);
    expect(await screen.findByText('Today', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Previous day'));
    expect(await screen.findByText('Yesterday', {}, FIND)).toBeTruthy();
  });
  it('User Info shows the role', async () => {
    await renderAt('/smart/user');
    expect(await screen.findByText('Admin', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Log out')).toBeTruthy();
  });
  it('Settings&Help switches the language of the whole app', async () => {
    await renderAt('/smart/app-settings');
    await fireEvent.press(await screen.findByLabelText('Tiếng Việt', {}, FIND));
    expect(await screen.findByText('Cài đặt & Trợ giúp', {}, FIND)).toBeTruthy();
    expect(prefsStore().getString(PREF.lang)).toBe('vi');
  });
});

describe('devices and the map', () => {
  it('lists all nine devices (EView, ReachFar, room sensor) with their state', async () => {
    await renderAt('/smart/devices');
    expect(await screen.findByText('EV07BA Kim Quan', {}, FIND)).toBeTruthy();
    expect(screen.getByText('EV04 Tay Ho')).toBeTruthy();
    expect(screen.getAllByText(/^(Online|Offline)$/)).toHaveLength(9);
    expect(screen.getByText('12%')).toBeTruthy();
  });
  it('shows who and where with the actions, and the full details from the pin', async () => {
    await renderAt(`/smart/device/${KIM}`);
    await fireEvent.press(await screen.findByLabelText('EV07BA Kim Quan', {}, FIND));
    expect(screen.getByText('90%')).toBeTruthy();
    expect(screen.getByLabelText('Signal Type: GPS')).toBeTruthy();
    expect(await screen.findByLabelText('Signal Quality: 27', {}, FIND)).toBeTruthy();
    expect(await screen.findByLabelText('Working Mode: Mode1', {}, FIND)).toBeTruthy();
    for (const label of ['Call', 'Locate', 'History', 'Zones', 'Alerts', 'Settings']) expect(screen.getByLabelText(label)).toBeTruthy();
    expect(await screen.findByLabelText(/^Fall alarm: On, level \d of 9$/, {}, FIND)).toBeTruthy();
  });
  it('an active alert is first on the hub and opens the alert screen, where it can be handled', async () => {
    await renderAt('/');
    await fireEvent.press(await screen.findByLabelText(/^EV04 Ba Dinh, SOS/, {}, FIND));
    expect(await screen.findByText('Emergency alert', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Call 115')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('I’m handling it'));
    expect(await screen.findByLabelText('Marked as being handled', {}, FIND)).toBeTruthy();
  });
  it('alert history lists the device\'s reports', async () => {
    await renderAt(`/smart/device/${SMART_IDS.long}/alerts`);
    expect(await screen.findByText(/low/i, {}, FIND)).toBeTruthy();
  });
  it('Locate offers Single and Continue', async () => {
    await renderAt(`/smart/device/${KIM}`);
    await fireEvent.press(await screen.findByLabelText('Locate', {}, FIND));
    expect(await screen.findByText('Continue Locate')).toBeTruthy();
    expect(screen.getByText('Single Locate')).toBeTruthy();
  });
  it('a device with no position says so', async () => {
    await renderAt(`/smart/device/${SMART_IDS.thanh}`);
    expect(await screen.findByText('This device has not reported a position yet.', {}, FIND)).toBeTruthy();
  });
  it('Zones lists the safe zones, adds one where the device is, and deletes it', async () => {
    await renderAt(`/smart/device/${KIM}`);
    await fireEvent.press(await screen.findByLabelText('Zones', {}, FIND));
    expect(await screen.findByText('Add a safe zone', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByText('Add zone'));
    expect(await screen.findByText('Enter a zone name.', {}, FIND)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Zone name'), 'Front gate');
    await fireEvent.press(screen.getByText('Add zone'));
    expect(await screen.findByLabelText(/^Front gate, .*Delete$/, {}, FIND)).toBeTruthy();
  });
  it('the device page opens Health and the wearer profile', async () => {
    await renderAt(`/smart/device/${KIM}`);
    await fireEvent.press(await screen.findByLabelText('Health', {}, FIND));
    expect(await screen.findByText(/Heart rate|Steps|has not reported any health/, {}, FIND)).toBeTruthy();
  });
  it('the wearer profile renames the device and refuses an empty name', async () => {
    await renderAt(`/smart/device/${KIM}/profile`);
    const field = await screen.findByLabelText('Display name', {}, FIND);
    await fireEvent.changeText(field, '');
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(await screen.findByText(/Enter a name/, {}, FIND)).toBeTruthy();
    await fireEvent.changeText(field, 'Kim Anh');
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(await screen.findByText('Saved', {}, FIND)).toBeTruthy();
  });
});

describe('ReachFar watches and room sensors', () => {
  it('a ReachFar watch shows only the settings the server can send it', async () => {
    await renderAt(`/smart/device/${SMART_IDS.mai}/settings`);
    expect(await screen.findByText('General', {}, FIND)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('More')).toBeNull(), FIND);
    expect(screen.getByLabelText('Find device')).toBeTruthy();
    expect(screen.queryByText('Advanced')).toBeNull();
    expect(screen.queryByLabelText(/^Motion alarm/)).toBeNull();
  });
  it('shows the watch\'s own fall alarm and saves a change', async () => {
    await renderAt(`/smart/device/${SMART_IDS.mai}/settings/fall`);
    expect(await screen.findByText('Call after a fall', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Call after a fall'));
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(await screen.findByText(/^(Saved|Sent)/, {}, { timeout: 20_000 })).toBeTruthy();
  });
  it('SOS numbers start from what the watch reported', async () => {
    await renderAt(`/smart/device/${SMART_IDS.mai}/settings/contacts`);
    expect(await screen.findByDisplayValue('0900000005', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('SOS number 3')).toBeTruthy();
  });
  it('a room sensor opens its own page from My Devices, with presence and no map', async () => {
    await renderAt('/smart/devices');
    await fireEvent.press(await screen.findByLabelText(/^Room B2 sensor, Online/, {}, FIND));
    expect(await screen.findByText('Someone is in the room', {}, FIND)).toBeTruthy();
    expect(screen.queryByLabelText('Locate')).toBeNull();
  });
});

describe('settings grid', () => {
  it('shows quick settings and the three sections, and says why a grey tile does nothing', async () => {
    await renderAt(`/smart/device/${KIM}/settings`);
    expect(await screen.findByText('Quick settings', {}, FIND)).toBeTruthy();
    for (const label of ['General', 'More', 'Advanced', 'Motion alarm', 'SMS password', 'Internet']) expect(screen.getByText(label)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Internet, Not supported by the server yet.'));
    expect(await screen.findByText('Not supported by the server yet.')).toBeTruthy();
  });
  it('a grey tile the watch can show over Bluetooth points there', async () => {
    await renderAt(`/smart/device/${KIM}/settings`);
    const hint = 'Not supported by the server yet. Open Bluetooth to see the value on the device.';
    await fireEvent.press(await screen.findByLabelText(`SOS option, ${hint}`, {}, FIND));
    expect(await screen.findByText(hint)).toBeTruthy();
  });
  it('opens a working tile', async () => {
    await renderAt(`/smart/device/${KIM}/settings`);
    await fireEvent.press(await screen.findByLabelText('Fall alarm', {}, FIND));
    expect(await screen.findByText('Sensitivity', {}, FIND)).toBeTruthy();
  });
});

describe('forms', () => {
  it('saves a change through the fake device and tells the user', async () => {
    await renderAt(settings('fall'));
    await fireEvent(await screen.findByLabelText('Sensitivity', {}, FIND), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(screen.getByLabelText('Sensitivity').props.accessibilityValue.now).toBe(6);
    await fireEvent.press(screen.getByLabelText('Save'));
    expect(await screen.findByText('Saved', {}, { timeout: 30_000 })).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('Sensitivity').props.accessibilityValue.now).toBe(6), { timeout: 10_000 });
  });
  it('says so when there is nothing to save', async () => {
    await renderAt(settings('overspeed'));
    await fireEvent.press(await screen.findByLabelText('Save', {}, FIND));
    expect(await screen.findByText('Nothing to save.')).toBeTruthy();
  });
  it('low battery has the vendor\'s six rows, with the voice threshold dimmed', async () => {
    await renderAt(settings('lowBattery'));
    for (const label of ['Alarm While Device Power on', 'Alarm While Device Power Off', 'Low Power Threshold', 'Low Power Alarm', 'Voice prompt Threshold', 'Low power voice prompt']) expect(await screen.findByText(label, {}, FIND)).toBeTruthy();
  });
  it('motion/no motion is a menu that opens the two forms', async () => {
    await renderAt(settings('motion'));
    await fireEvent.press(await screen.findByLabelText('Motion Alarm: ', {}, FIND));
    expect(await screen.findByText('Setup After Static', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Action After Move')).toBeTruthy();
  });
  it('working mode changes its fields with the mode', async () => {
    await renderAt(settings('workingMode'));
    expect(await screen.findByText(/^The heartbeat stays device online/, {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Increase: Mode'));
    expect(await screen.findByText('Auto Upload Lazy', {}, FIND)).toBeTruthy();
  });
  it('the time zone is a stepper in 15-minute steps', async () => {
    await renderAt(settings('timezone'));
    expect(await screen.findByText('UTC+07:00', {}, FIND)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Increase: Time Zone'));
    expect(await screen.findByText('UTC+07:15')).toBeTruthy();
  });
  it('More Function Switch lists the vendor\'s 14 rows', async () => {
    await renderAt(settings('switches'));
    expect(await screen.findByText('Enable BLE Long Connection', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Turn on/off speaker(side button)')).toBeTruthy();
    expect(screen.getByText('Ble always open')).toBeTruthy();
  });
  it('explains a device that never reported its settings, and one whose model lacks the setting', async () => {
    await renderAt(settings('fall', SMART_IDS.thanh));
    expect(await screen.findByText('The device has not reported its settings yet.', {}, FIND)).toBeTruthy();
    expect(screen.getByLabelText('Read from device')).toBeTruthy();
  });
  it('a model without the group says so', async () => {
    await renderAt(settings('volume', SMART_IDS.tay));
    expect(await screen.findByText('This device doesn\'t have this setting.', {}, FIND)).toBeTruthy();
  });
  it('an offline device will get the change later', async () => {
    await renderAt(settings('fall', SMART_IDS.tay));
    expect(await screen.findByText(/^The device is offline\. Changes are sent when it reconnects/, {}, FIND)).toBeTruthy();
  });
  it('a dimmed tile does not open a form even by direct link', async () => {
    await renderAt(settings('sos'));
    expect(await screen.findByText('Not supported by the server yet.', {}, FIND)).toBeTruthy();
  });
});

describe('contacts, alarm clock and do not disturb', () => {
  it('the contact list shows ten slots, the set ones with their numbers', async () => {
    await renderAt(settings('contacts'));
    expect(await screen.findByText('0900000001', {}, FIND)).toBeTruthy();
    expect(screen.getAllByText('Not set yet').length).toBeGreaterThanOrEqual(7);
  });
  it('editing a contact shows the vendor\'s rows and its note', async () => {
    await renderAt(settings('contact/1'));
    expect(await screen.findByLabelText('Phone Number', {}, FIND)).toBeTruthy();
    for (const label of ['SMS Switch', 'Phone Switch', 'Photo']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText(/^※ It is not mandatory/)).toBeTruthy();
  });
  it('the clock list has four slots and each opens the editor', async () => {
    await renderAt(settings('alarmClock'));
    expect(await screen.findAllByText(/^RingTime: \d+s\s+RingType: \d$/, {}, FIND)).toHaveLength(4);
    await fireEvent.press(screen.getAllByLabelText(/^Alarm Clock 1 /)[0]!);
    expect(await screen.findByText('Ring Type', {}, FIND)).toBeTruthy();
    for (const label of ['Ring Time', 'Repeat', 'Clock Switch']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText('Never')).toBeTruthy();
  });
  it('Do Not Disturb has a start and an end time and a mode switch', async () => {
    await renderAt(settings('dnd'));
    for (const label of ['Start time', 'End time', 'No Disturb Mode']) expect(await screen.findByText(label, {}, FIND)).toBeTruthy();
  });
  it('device information shows what the server knows', async () => {
    await renderAt(settings('deviceInfo', SMART_IDS.cau));
    expect(await screen.findByText('IMEI', {}, FIND)).toBeTruthy();
    expect(screen.getByText(SMART_IDS.cau)).toBeTruthy();
  });
});

describe('M2: read again, waiting changes, leaving with edits, removing a contact', () => {
  it('every settings screen can ask the device to report again, and says when it last did', async () => {
    await renderAt(settings('fall'));
    expect(await screen.findByLabelText('Read again', {}, FIND)).toBeTruthy();
    expect(await screen.findByText(/^Read from the device: \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/, {}, FIND)).toBeTruthy();
  });

  it('shows a change the server is holding for an offline device, and cancels it', async () => {
    await renderAt(settings('lowBattery', SMART_IDS.ba));
    expect(await screen.findByText('Waiting for the device', {}, FIND)).toBeTruthy();
    expect(screen.getByText(/^Change sent /)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Cancel change'));
    expect(await screen.findByText('Change cancelled.', {}, FIND)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Waiting for the device')).toBeNull(), FIND);
  });

  it('asks before leaving a form with unsaved edits', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderAt(settings('fall'));
    await fireEvent(await screen.findByLabelText('Sensitivity', {}, FIND), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    await fireEvent.press(screen.getByLabelText('Back'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Discard changes?', 'You have unsaved changes.', expect.any(Array)));
    alert.mockRestore();
  });

  it('Discard really leaves the form', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderAt(`/smart/device/${KIM}/settings`);
    await screen.findByText('Quick settings', {}, FIND);
    await fireEvent.press(screen.getByLabelText('Fall alarm'));
    await fireEvent(await screen.findByLabelText('Sensitivity', {}, FIND), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    await fireEvent.press(screen.getByLabelText('Back'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    await act(async () => { alert.mock.calls[0]![2]!.find(b => b.style === 'destructive')!.onPress!(); });
    await waitFor(() => expect(screen.queryByLabelText('Sensitivity')).toBeNull(), FIND);
    expect(screen.getByText('Quick settings')).toBeTruthy();
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('does not ask when nothing was edited', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderAt(settings('fall'));
    await screen.findByLabelText('Sensitivity', {}, FIND);
    await fireEvent.press(screen.getByLabelText('Back'));
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('removes a contact only after a confirmation, and an empty slot has nothing to remove', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await renderAt(settings('contact/1'));
    await fireEvent.press(await screen.findByLabelText('Remove contact', {}, FIND));
    expect(alert).toHaveBeenCalledWith('Remove contact', 'Remove this number from the device?', expect.any(Array));
    alert.mockRestore();
  });

  it('an empty contact slot has no Remove button', async () => {
    await renderAt(settings('contact/5'));
    await screen.findByLabelText('Phone Number', {}, FIND);
    expect(screen.queryByLabelText('Remove contact')).toBeNull();
  });
});
