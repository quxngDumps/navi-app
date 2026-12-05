import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AnimatedSheetModal } from '../AnimatedSheet';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } };

it('mounts sheet content only while visible and calls onClose only on user dismissal', async () => {
  const onClose = jest.fn();
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AnimatedSheetModal visible={false} onClose={onClose} dismissLabel="Cancel">
        <Text>Sheet body</Text>
      </AnimatedSheetModal>
    </SafeAreaProvider>,
  );
  expect(view.queryByText('Sheet body')).toBeNull();

  await view.rerender(
    <SafeAreaProvider initialMetrics={metrics}>
      <AnimatedSheetModal visible onClose={onClose} dismissLabel="Cancel">
        <Text>Sheet body</Text>
      </AnimatedSheetModal>
    </SafeAreaProvider>,
  );
  expect(view.getByText('Sheet body')).toBeTruthy();

  await view.rerender(
    <SafeAreaProvider initialMetrics={metrics}>
      <AnimatedSheetModal visible={false} onClose={onClose} dismissLabel="Cancel">
        <Text>Sheet body</Text>
      </AnimatedSheetModal>
    </SafeAreaProvider>,
  );
  expect(view.queryByText('Sheet body')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});
