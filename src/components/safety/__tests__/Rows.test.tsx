import { fireEvent, render } from '@testing-library/react-native';

import { initI18n } from '@/i18n';

import { PersonRow } from '../Rows';

beforeAll(() => initI18n('en'));

const base = { name: 'Lan Nguyen', sub: 'Guard, Site A', age: '3 h ago', accessibilityLabel: 'Lan Nguyen, Guard, Site A, 3 h ago', onPress: jest.fn() };

describe('PersonRow', () => {
  it('shows one name, one status line and the age, with a chevron when nothing else sits on the right', async () => {
    const view = await render(<PersonRow {...base} />);
    expect(view.getByText('Lan Nguyen')).toBeTruthy();
    expect(view.getByText('Guard, Site A')).toBeTruthy();
    expect(view.getByText('3 h ago')).toBeTruthy();
    expect(view.queryByLabelText('Device settings: Lan Nguyen')).toBeNull();
  });

  it('opens the person from the row, and device settings from its own button', async () => {
    const onPress = jest.fn();
    const onSettings = jest.fn();
    const view = await render(<PersonRow {...base} onPress={onPress} onSettings={onSettings} settingsLabel="Device settings: Lan Nguyen" />);
    await fireEvent.press(view.getByLabelText(base.accessibilityLabel));
    expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByLabelText('Device settings: Lan Nguyen'));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('puts a call button beside the row only when asked', async () => {
    const onCall = jest.fn();
    const view = await render(<PersonRow {...base} onCall={onCall} callLabel="Call Lan Nguyen" />);
    await fireEvent.press(view.getByLabelText('Call Lan Nguyen'));
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it('replaces the age with a trailing tag', async () => {
    const view = await render(<PersonRow {...base} trailing={<></>} />);
    expect(view.queryByText('3 h ago')).toBeNull();
  });

  it('keeps the worker, incident and call as separate actions', async () => {
    const onPress = jest.fn();
    const onIncident = jest.fn();
    const onCall = jest.fn();
    const view = await render(<PersonRow {...base} onPress={onPress} onIncident={onIncident} incidentLabel="View incident: Lan Nguyen" onCall={onCall} callLabel="Call Lan Nguyen" />);
    await fireEvent.press(view.getByLabelText('View incident: Lan Nguyen'));
    expect(onIncident).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    await fireEvent.press(view.getByLabelText('Call Lan Nguyen'));
    expect(onCall).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    await fireEvent.press(view.getByLabelText(base.accessibilityLabel));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

