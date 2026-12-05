import { renderHook } from '@testing-library/react-native';

import { devicesSchema } from '@/api/schemas';

import { useStatusText } from '../useStatusText';

jest.mock('react-i18next', () => {
  const { tFor } = jest.requireActual('@/test/t');
  return { useTranslation: () => ({ t: tFor('en') }) };
});

const d = devicesSchema.parse([{ id: 'A', online: true, battery: 80 }])[0]!;
const normal = { key: 'safe', tone: 'safe' } as const;

it('keeps an incomplete or failed alert check distinct from an empty successful response', async () => {
  const view = await renderHook(({ available, failed }: { available: boolean; failed: boolean }) => useStatusText(normal, d, 'Mum', { available, failed, checkedAt: 0 }),
    { initialProps: { available: false, failed: false } });
  expect(view.result.current.title).toBe('Checking alerts…');
  await view.rerender({ available: false, failed: true });
  expect(view.result.current.title).toBe('Couldn’t refresh alerts');
  await view.rerender({ available: true, failed: true });
  expect(view.result.current.title).toBe('Couldn’t refresh alerts');
  await view.rerender({ available: true, failed: false });
  expect(view.result.current.title).toBe('No open urgent reports');
  expect(JSON.stringify(view.result.current)).not.toContain('is safe');
});

it('does not describe a low-oxygen report or ambiguous fall/heart-rate report as a confirmed fall', async () => {
  const view = await renderHook(({ kind }: { kind: string }) => useStatusText({ key: 'alert', tone: 'danger', alarm: {
    id: '1', device: 'A', ts: new Date().toISOString(), kind, lat: null, lon: null, historical: false,
  } }, d, 'Mum', { available: true, failed: false, checkedAt: Date.now() }), { initialProps: { kind: 'SPO2_DANGER' } });
  expect(view.result.current.title).toBe('Report for Mum: Dangerously low SpO₂');
  await view.rerender({ kind: 'FALL_or_HR_bit22' });
  expect(view.result.current.title).toBe('Report for Mum: Possible fall or unusual heart rate');
});


it('keeps acknowledgement visible and never describes offline data as safe', async () => {
  const view = await renderHook(() => useStatusText({ key: 'acknowledged', tone: 'neutral' }, d, 'Mum', { available: true, failed: false, checkedAt: 0 }));
  expect(view.result.current.title).toBe('Report for Mum, being handled');
  expect(view.result.current.detail).toContain('this phone only');
  const offline = await renderHook(() => useStatusText(normal, { ...d, online: false }, 'Mum', { available: true, failed: false, checkedAt: 0 }));
  expect(offline.result.current.title).not.toBe('No open urgent reports');
});
