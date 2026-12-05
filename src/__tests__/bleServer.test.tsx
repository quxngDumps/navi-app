// Navi Safety BLE server-switch screen: scan nearby EView device, inspect the device maker's server,
// confirm & switch to our device server (placeholders from jest.setup.ts), and show waiting state.
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import i18next from 'i18next';
import { Alert } from 'react-native';

import { setTestProductVariant } from '@/config/variant';
import { applyVariantStrings, initI18n } from '@/i18n';
import { PREF, prefsStore } from '@/storage/kv';
import { renderFakeApp } from '@/test/renderFakeApp';

const mockScan = jest.fn(async () => undefined);
const mockInspect = jest.fn();
const mockPointAt = jest.fn();
const mockRevert = jest.fn();
let mockNearby = [{ id: 'AA:BB:CC:DD:EE:FF', name: 'EV07B-1234', rssi: -54 }];

jest.mock('@/smart/ble/useBleProbe', () => ({
  useBleProbe: () => ({
    scan: mockScan,
    scanning: false,
    devices: mockNearby,
    trouble: null,
    troubleText: '',
  }),
}));

jest.mock('@/smart/ble/setup', () => {
  const actual = jest.requireActual('@/smart/ble/setup');
  return {
    ...actual,
    inspect: (...args: unknown[]) => mockInspect(...args),
    pointAt: (...args: unknown[]) => mockPointAt(...args),
    revertToVendor: (...args: unknown[]) => mockRevert(...args),
  };
});

jest.setTimeout(30_000);
const FIND = { timeout: 10_000 };

describe('Navi Safety: BLE server switch', () => {
  beforeAll(async () => {
    initI18n('vi');
    await i18next.changeLanguage('vi');
  });

  beforeEach(() => {
    setTestProductVariant('safety');
    applyVariantStrings();
    prefsStore().clearAll();
    prefsStore().set(PREF.mode, 'demo');
    prefsStore().set(PREF.onboarded, '1');
    mockScan.mockClear();
    mockInspect.mockReset();
    mockPointAt.mockReset();
    mockRevert.mockReset();
    mockNearby = [{ id: 'AA:BB:CC:DD:EE:FF', name: 'EV07B-1234', rssi: -54 }];
  });

  it('does not say nothing was found before any scan has run, and keeps the header short', async () => {
    mockNearby = [];
    await renderFakeApp('/ble-server');
    expect(await screen.findByText('Kích hoạt qua Bluetooth', {}, FIND)).toBeTruthy();
    expect(screen.getByText('Quét Navi GO ở gần')).toBeTruthy();
    expect(screen.queryByText(/Không thấy Navi GO nào/)).toBeNull();
  });

  afterEach(() => {
    prefsStore().clearAll();
    setTestProductVariant(null);
    applyVariantStrings();
  });

  it('inspects an unactivated Navi GO and activates it on the Navi Safety server without showing any server address', async () => {
    const oem = { gprs: true, udp: false, host: 'vendor.example.test', port: 6060 };
    mockInspect.mockResolvedValue({ imei: '860000000000999', server: oem });
    mockPointAt.mockResolvedValue('saved');

    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      const confirm = buttons?.find(b => b.style !== 'cancel');
      confirm?.onPress?.();
    });

    try {
      await renderFakeApp('/ble-server');

      expect(await screen.findByText('Máy chủ Navi Safety', {}, FIND)).toBeTruthy();
      expect(screen.queryByText(/example\.test|40000/)).toBeNull();
      const row = await screen.findByText('EV07B-1234', {}, FIND);
      fireEvent.press(row);

      expect(await screen.findByText('Mặc định', {}, FIND)).toBeTruthy();
      expect(screen.queryByText(/vendor\.example/i)).toBeNull();
      expect(await screen.findByText('860000000000999', {}, FIND)).toBeTruthy();

      const switchBtn = await screen.findByText('Kích hoạt trên máy chủ Navi Safety', {}, FIND);
      fireEvent.press(switchBtn);

      await waitFor(() => {
        expect(mockPointAt).toHaveBeenCalledWith(
          'AA:BB:CC:DD:EE:FF',
          '860000000000999',
          oem,
          expect.objectContaining({ gprs: true, udp: false, host: 'device.example.test', port: 40000 }),
        );
      });

      expect(await screen.findByText('Đang chờ Navi GO kết nối máy chủ Navi Safety…', {}, FIND)).toBeTruthy();
    } finally {
      alertSpy.mockRestore();
    }
  });
});
