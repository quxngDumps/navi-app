import { stepWindow, typicalSteps } from '../steps';

it('plots a calendar week with missing days as gaps, keeping reported zeroes and excluding older data', () => {
  const week = stepWindow([{ day: '2026-10-01', steps: 9999 }, { day: '2026-10-18', steps: 0 }, { day: '2026-10-24', steps: 2000 }], new Date(2026, 9, 24), 7);
  expect(week).toHaveLength(7);
  expect(week[0]).toEqual({ day: '2026-10-18', steps: 0 });
  expect(week[1]).toEqual({ day: '2026-10-19', steps: null });
  expect(week[6]).toEqual({ day: '2026-10-24', steps: 2000 });
});

it('uses the median of complete reported days, excluding today and missing data', () => {
  const rows = [{ day: '2026-10-20', steps: 1000 }, { day: '2026-10-21', steps: 2000 }, { day: '2026-10-22', steps: null }, { day: '2026-10-23', steps: 9000 }, { day: '2026-10-24', steps: 99999 }];
  expect(typicalSteps(rows, '2026-10-24')).toBe(2000);
  expect(typicalSteps([{ day: '2026-10-21', steps: 0 }, { day: '2026-10-22', steps: 2000 }], '2026-10-24')).toBe(1000);
  expect(typicalSteps([], '2026-10-24')).toBeNull();
});

it('limits the baseline to 14 days and does not count duplicate days twice', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ day: `2026-10-${String(i + 1).padStart(2, '0')}`, steps: (i + 1) * 100 }));
  expect(typicalSteps(rows, '2026-10-24')).toBe(1350);
  expect(typicalSteps([...rows, rows[19]!], '2026-10-24')).toBe(1350);
});
