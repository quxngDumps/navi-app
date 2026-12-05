import { fireEvent, render } from '@testing-library/react-native';

import { DeviceLoadState } from '@/components/QueryRecovery';
import { setTestProductVariant } from '@/config/variant';
import { initI18n } from '@/i18n';

import { StateView } from '../StateView';

beforeAll(() => initI18n('en'));
beforeEach(() => setTestProductVariant('safety'));
afterEach(() => setTestProductVariant(null));

describe('StateView', () => {
  it('shows the title, the help text and a working action', async () => {
    const onPress = jest.fn();
    const view = await render(<StateView icon="warning" title="Could not load" text="Check your connection." action={{ label: 'Try again', onPress }} />);
    expect(view.getByText('Could not load')).toBeTruthy();
    expect(view.getByText('Check your connection.')).toBeTruthy();
    await fireEvent.press(view.getByText('Try again'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('DeviceLoadState for Navi Safety', () => {
  it('says there are no devices yet instead of a bare line', async () => {
    const view = await render(<DeviceLoadState error={null} loading={false} retry={jest.fn()} busy={false} />);
    expect(view.getByText('No devices yet')).toBeTruthy();
    expect(view.getByText(/administrator assigns them/)).toBeTruthy();
  });

  it('keeps the plain loading line while loading', async () => {
    const view = await render(<DeviceLoadState error={null} loading retry={jest.fn()} busy={false} />);
    expect(view.queryByText('No devices yet')).toBeNull();
  });

  it('offers Try again when loading failed', async () => {
    const retry = jest.fn();
    const view = await render(<DeviceLoadState error={new Error('offline')} loading={false} retry={retry} busy={false} />);
    expect(view.getByText('Could not load')).toBeTruthy();
    await fireEvent.press(view.getByText('Try again'));
    expect(retry).toHaveBeenCalled();
  });
});
