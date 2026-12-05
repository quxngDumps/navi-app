import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { alarmsSchema } from '@/api/schemas';
import { setTestProductVariant } from '@/config/variant';
import { initI18n } from '@/i18n';
import { alertItems } from '@/lib/alertList';

import { LedgerRow, LedgerSignals } from '../LedgerRow';

beforeAll(() => initI18n('en'));
beforeEach(() => setTestProductVariant('safety'));
afterEach(() => setTestProductVariant(null));

// The row looks up a place name for a position, so it needs a query client.
// Cleared after each test: an open query client keeps its garbage-collection timers, and Jest then never exits.
let client: QueryClient;
beforeEach(() => { client = new QueryClient(); });
afterEach(() => client.clear());
const renderRow = (ui: ReactElement) => render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

const items = (rows: unknown[]) => alertItems(alarmsSchema.parse(rows), [], 'A', new Map(), Date.parse('2026-11-20T12:00:00Z'));

describe('LedgerRow', () => {
  it('reads as two lines: who and what on the left, how it ended and when on the right', async () => {
    const [item] = items([{ id: '1', device: 'A', kind: 'SOS', ts: '2026-11-19T09:00:00Z' }, { id: '2', device: 'A', kind: 'SOS_END', ts: '2026-11-19T09:10:00Z' }]).filter(i => i.incident);
    const onPress = jest.fn();
    const view = await renderRow(<LedgerRow item={item!} name="GS. Hạnh" first last onPress={onPress} />);
    expect(view.getByText('GS. Hạnh')).toBeTruthy();
    expect(view.getByText('SOS button pressed')).toBeTruthy();
    await fireEvent.press(view.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('marks something that needs a look but is not a case with a warning, and no outcome', async () => {
    const [item] = items([{ id: '3', device: 'A', kind: 'LOW_BATTERY', ts: '2026-11-19T09:00:00Z' }]);
    const view = await renderRow(<LedgerRow item={item!} name="KT. Phúc" first last />);
    expect(view.getByText('KT. Phúc')).toBeTruthy();
    expect(view.queryByText('Ended')).toBeNull();
  });
});

describe('LedgerSignals', () => {
  it('stays folded to one line until opened', async () => {
    const rows = [{ key: 'a', ts: '2026-11-19T09:00:00Z', name: 'BV. Hùng', text: 'Device on' }];
    const view = await render(<LedgerSignals rows={rows} first last />);
    expect(view.getByText('Device activity (1)')).toBeTruthy();
    expect(view.queryByText(/BV. Hùng, Device on/)).toBeNull();
    await fireEvent.press(view.getByRole('button'));
    expect(view.getByText(/BV. Hùng, Device on/)).toBeTruthy();
  });
});
