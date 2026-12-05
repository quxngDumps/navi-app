// A stepper's number can be typed: tap it, type, OK. The value is kept inside the allowed range; units read giây / phút.
import { fireEvent, render } from '@testing-library/react-native';

import { initI18n } from '@/i18n';
import { PaperThemeProvider } from '@/theme/PaperThemeProvider';

import { StepperRow } from '../kit';

function setup(onChange: (v: number) => void, unit = 'Sec') {
  return render(
    <PaperThemeProvider>
      <StepperRow label="Tự động tải lên" value={180} min={60} max={86400} step={10} unit={unit} onChange={onChange} />
    </PaperThemeProvider>,
  );
}

beforeAll(() => initI18n('vi'));

it('writes Sec and Min in Vietnamese', async () => {
  const view = await setup(jest.fn());
  expect(view.getByText('giây')).toBeTruthy();
  const min = await setup(jest.fn(), 'Min');
  expect(min.getByText('phút')).toBeTruthy();
});

it('opens a number field on tap and sends the typed value, clamped to the range', async () => {
  const onChange = jest.fn();
  const view = await setup(onChange);
  await fireEvent.press(view.getByText('180'));
  const field = view.getByDisplayValue('180');
  await fireEvent.changeText(field, '45');
  await fireEvent.press(view.getByText('Xong'));
  expect(onChange).toHaveBeenLastCalledWith(60);
  await fireEvent.press(view.getByText('180'));
  await fireEvent.changeText(view.getByDisplayValue('180'), '1200');
  await fireEvent(view.getByDisplayValue('1200'), 'submitEditing');
  expect(onChange).toHaveBeenLastCalledWith(1200);
});
