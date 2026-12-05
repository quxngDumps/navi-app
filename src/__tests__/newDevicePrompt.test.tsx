// The new-device prompt on its own: one button to start setup and one X (also the back button) that hides it until the app
// is opened again, with nothing stored. The hooks it reads are mocked; the popup's own behaviour (promptIds) is real.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18next from 'i18next';

import { NewDevicePrompt, resetPromptSession } from '@/components/NewDevicePrompt';
import { setTestProductVariant } from '@/config/variant';
import { useDevicesToSetup } from '@/hooks/queries';
import { applyVariantStrings, initI18n } from '@/i18n';
import { prefsStore } from '@/storage/kv';

// Standalone render: the provider never lays out under Jest, so insets come from the mock instead.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => '/' }));
jest.mock('@/hooks/queries', () => ({ useDevicesToSetup: jest.fn() }));
jest.mock('@/components/IncidentBand', () => ({ useUnownedIncidents: () => [] }));
// Toasts (sonner-native) load gesture-handler's worklets runtime, which throws outside the full app render.
jest.mock('@/components/Toast', () => ({ toast: Object.assign(() => undefined, { success: () => undefined, error: () => undefined }) }));

const waitingMock = jest.mocked(useDevicesToSetup);
const NEW = '860000000000099';
const LATER = '860000000000100';

const withDevices = (ids: string[]) => {
  waitingMock.mockReturnValue({ data: ids.map(id => ({ id })), error: null, isLoading: false } as unknown as ReturnType<typeof useDevicesToSetup>);
};

beforeEach(async () => {
  initI18n('vi');
  await i18next.changeLanguage('vi');
  setTestProductVariant('safety');
  applyVariantStrings();
  prefsStore().clearAll();
  resetPromptSession();
  withDevices([NEW]);
});

afterEach(() => {
  prefsStore().clearAll();
  resetPromptSession();
  setTestProductVariant(null);
  applyVariantStrings();
  jest.clearAllMocks();
});

it('offers setup and an X, with no timed or "never again" choices', async () => {
  const view = await render(<NewDevicePrompt />);
  expect(await screen.findByText('Bắt đầu thiết lập')).toBeTruthy();
  expect(screen.getByLabelText('Đóng')).toBeTruthy();
  expect(screen.queryByText('Chưa phải bây giờ')).toBeNull();
  expect(screen.queryByText('Lần mở ứng dụng sau')).toBeNull();
  expect(screen.queryByText('Để sau')).toBeNull();
  expect(screen.queryByText('1 giờ')).toBeNull();
  expect(screen.getAllByRole('button')).toHaveLength(2);
  view.unmount();
});

it('the X hides the prompt for this session only: nothing is stored, and a device that arrives later brings it back', async () => {
  const view = await render(<NewDevicePrompt />);
  fireEvent.press(await screen.findByLabelText('Đóng'));
  await waitFor(() => expect(screen.queryByText('Bắt đầu thiết lập')).toBeNull());
  expect(prefsStore().getString('setupSnooze')).toBeUndefined();

  withDevices([NEW, LATER]);
  view.rerender(<NewDevicePrompt />);
  expect(await screen.findByText('Bắt đầu thiết lập')).toBeTruthy();
  view.unmount();
});

it('after the X the same device stays hidden until the app is opened again', async () => {
  const view = await render(<NewDevicePrompt />);
  fireEvent.press(await screen.findByLabelText('Đóng'));
  await waitFor(() => expect(screen.queryByText('Bắt đầu thiết lập')).toBeNull());
  view.rerender(<NewDevicePrompt />);
  expect(screen.queryByText('Bắt đầu thiết lập')).toBeNull();
  resetPromptSession(); // a new app open
  view.rerender(<NewDevicePrompt />);
  expect(await screen.findByText('Bắt đầu thiết lập')).toBeTruthy();
  view.unmount();
});
