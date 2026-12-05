import { fireEvent, render } from '@testing-library/react-native';

import { initI18n } from '@/i18n';

import { StepsChart } from '../StepsChart';

beforeAll(() => initI18n('en'));

const days = ['2026-11-10', '2026-11-11', '2026-11-12'];

it('speaks every day, keeps a missing day as not reported, and reads a touched day', async () => {
  const view = await render(<StepsChart values={[1000, null, 3000]} labels={days} typical={2000} format={n => `${n} steps`} />);
  const label = view.getByLabelText(/Steps over the last 3 days/).props.accessibilityLabel as string;
  expect(label).toContain('2026-11-11: Not reported');
  expect(label).toContain('Usually about 2000 steps a day');

  const area = view.getByTestId('steps-chart-area');
  await fireEvent(area, 'layout', { nativeEvent: { layout: { width: 300, height: 120 } } });
  await fireEvent(area, 'responderGrant', { nativeEvent: { locationX: 250 } });
  expect(view.getByText('12/11: 3000 steps')).toBeTruthy();
  await fireEvent(area, 'responderRelease', { nativeEvent: { locationX: 250 } });
  expect(view.queryByText('12/11: 3000 steps')).toBeNull();
});
