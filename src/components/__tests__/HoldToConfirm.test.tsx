import { act, fireEvent, render } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { initI18n } from '@/i18n';

import { HOLD_MS, HoldToConfirm } from '../HoldToConfirm';

beforeAll(() => initI18n('en'));
beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

it('triggers light impact on press-in and success notification when hold completes', async () => {
  const onConfirm = jest.fn();
  const view = await render(<HoldToConfirm label="Close incident" onConfirm={onConfirm} />);
  const button = view.getByRole('button');

  jest.useFakeTimers();
  await act(async () => {
    fireEvent(button, 'pressIn');
  });
  expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
  expect(onConfirm).not.toHaveBeenCalled();

  await act(async () => {
    await jest.advanceTimersByTimeAsync(HOLD_MS + 50);
  });

  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
});

it('uses medium impact instead of success notification for danger actions', async () => {
  const onConfirm = jest.fn();
  const view = await render(<HoldToConfirm label="Restart sensor" tone="danger" onConfirm={onConfirm} />);
  const button = view.getByRole('button');

  jest.useFakeTimers();
  await act(async () => {
    fireEvent(button, 'pressIn');
  });

  await act(async () => {
    await jest.advanceTimersByTimeAsync(HOLD_MS + 50);
  });

  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(Haptics.impactAsync).toHaveBeenLastCalledWith(Haptics.ImpactFeedbackStyle.Medium);
  expect(Haptics.notificationAsync).not.toHaveBeenCalled();
});
