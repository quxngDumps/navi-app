import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Menu } from '../Menu';

it('shows its choices after the trigger is pressed, runs the chosen one and closes', async () => {
  const onEn = jest.fn();
  const view = await render(
    <Menu label="Language, Tiếng Việt" actions={[{ key: 'vi', label: 'Tiếng Việt', onSelect: jest.fn() }, { key: 'en', label: 'English', onSelect: onEn }]}>
      <Text>Language</Text>
    </Menu>,
  );
  expect(view.queryByText('English')).toBeNull();
  await fireEvent.press(view.getByLabelText('Language, Tiếng Việt'));
  await fireEvent.press(view.getByText('English'));
  expect(onEn).toHaveBeenCalledTimes(1);
  expect(view.queryByText('English')).toBeNull();
});
