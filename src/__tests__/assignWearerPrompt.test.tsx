// The stage 2 prompt on its own: it offers "Gán người đeo" and "Để sau", "Để sau" is for this session only, a device that
// arrives later brings it back, and it stays out of the way of an emergency, of the stage 1 prompt and of its own screen.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import i18next from 'i18next';

import { AssignWearerPrompt } from '@/components/AssignWearerPrompt';
import { setTestProductVariant } from '@/config/variant';
import { useDevicesToSetup, useWearerQueue } from '@/hooks/queries';
import { applyVariantStrings, initI18n } from '@/i18n';
import { resetPromptSession } from '@/lib/deviceSetup';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockPath = '/';
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => mockPath }));
jest.mock('@/hooks/queries', () => ({ useDevicesToSetup: jest.fn(), useWearerQueue: jest.fn() }));
let mockUnowned: unknown[] = [];
jest.mock('@/components/IncidentBand', () => ({ useUnownedIncidents: () => mockUnowned }));

// Toasts (sonner-native) load gesture-handler's worklets runtime, which throws outside the full app render.
jest.mock('@/components/Toast', () => ({ toast: Object.assign(() => undefined, { success: () => undefined, error: () => undefined }) }));

const queue = jest.mocked(useWearerQueue);
const stage1 = jest.mocked(useDevicesToSetup);
const waiting = (ids: string[]) => queue.mockReturnValue({ data: ids.map(id => ({ id })) } as unknown as ReturnType<typeof useWearerQueue>);
const platform = (ids: string[]) => stage1.mockReturnValue({ data: ids.map(id => ({ id })) } as unknown as ReturnType<typeof useDevicesToSetup>);

beforeEach(async () => {
  initI18n('vi');
  await i18next.changeLanguage('vi');
  setTestProductVariant('safety');
  applyVariantStrings();
  resetPromptSession();
  mockPath = '/';
  mockUnowned = [];
  platform([]);
  waiting(['a']);
});
afterEach(() => {
  resetPromptSession();
  setTestProductVariant(null);
  applyVariantStrings();
  jest.clearAllMocks();
});

it('says how many devices have no wearer and offers to assign one', async () => {
  waiting(['a', 'b']);
  const view = await render(<AssignWearerPrompt />);
  expect(await screen.findByText('Có 2 thiết bị chưa có người đeo')).toBeTruthy();
  await fireEvent.press(screen.getByText('Gán người đeo'));
  expect(router.push).toHaveBeenCalledWith('/assign-wearer');
  view.unmount();
});

it('the X holds the devices that wait now, and a device that arrives later brings it back', async () => {
  const view = await render(<AssignWearerPrompt />);
  expect(screen.queryByText('Để sau')).toBeNull();
  await fireEvent.press(await screen.findByLabelText('Đóng'));
  expect(screen.queryByText('Có 1 thiết bị chưa có người đeo')).toBeNull();
  waiting(['a', 'b']);
  await view.rerender(<AssignWearerPrompt />);
  expect(await screen.findByText('Có 1 thiết bị chưa có người đeo')).toBeTruthy();
  view.unmount();
});

it('stays out of the way of an emergency, of the platform prompt and of its own screen', async () => {
  mockUnowned = [{}];
  const a = await render(<AssignWearerPrompt />);
  expect(screen.queryByText('Gán người đeo')).toBeNull();
  a.unmount();
  mockUnowned = [];
  platform(['x']);
  const b = await render(<AssignWearerPrompt />);
  expect(screen.queryByText('Gán người đeo')).toBeNull();
  b.unmount();
  platform([]);
  mockPath = '/assign-wearer';
  const c = await render(<AssignWearerPrompt />);
  expect(screen.queryByText('Gán người đeo')).toBeNull();
  c.unmount();
});

it('says nothing when nobody is waiting', async () => {
  waiting([]);
  const view = await render(<AssignWearerPrompt />);
  expect(screen.queryByText('Gán người đeo')).toBeNull();
  view.unmount();
});
