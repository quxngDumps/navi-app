import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { initI18n } from '@/i18n';
import { POSITION_FRESH_MS } from '@/lib/freshness';
import { palettes } from '@/theme';

import { StaleValue } from '../parts';

beforeAll(() => initI18n('en'));
afterEach(() => jest.useRealTimers());

it('qualifies an offline value in words and gray, preserving the value and its age', async () => {
  jest.useFakeTimers({ now: Date.parse('2026-10-24T10:00:00Z') });
  const view = await render(<StaleValue value="17%" ts="2026-10-22T10:00:00Z" online={false} />);
  expect(view.getByLabelText('17%, Last known, 2 d ago')).toBeTruthy();
  expect(StyleSheet.flatten(view.getByText('17%').props.style).color).toBe(palettes.safetyLight.text2);
});

it('expires a cached position on screen without a network response', async () => {
  const start = Date.parse('2026-10-24T10:00:00Z');
  jest.useFakeTimers({ now: start });
  const view = await render(<StaleValue value="Home" ts={new Date(start - POSITION_FRESH_MS + 5).toISOString()} online kind="position" />);
  expect(view.queryByText(/Last known/)).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(6); });
  expect(view.getByText('Last known, 1 h ago')).toBeTruthy();
});
