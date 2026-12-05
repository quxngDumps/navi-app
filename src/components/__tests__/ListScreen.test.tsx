import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ListScreen } from '../ListScreen';

jest.mock('../DemoBanner', () => ({ DemoBanner: () => null }));

it('mounts a window of alert rows rather than eagerly rendering the entire history', async () => {
  const data = Array.from({ length: 150 }, (_, index) => `Alert ${index}`);
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <ListScreen
        data={data}
        keyExtractor={item => item}
        renderItem={({ item }) => <Text>{item}</Text>}
        title={<Text>Alerts</Text>}
        empty={<Text>No alerts</Text>}
        refreshing={false}
        onRefresh={() => undefined}
      />
    </SafeAreaProvider>,
  );
  expect(view.getByText('Alert 0')).toBeTruthy();
  expect(view.queryByText('Alert 149')).toBeNull();
  expect(view.queryByText('No alerts')).toBeNull();
});
