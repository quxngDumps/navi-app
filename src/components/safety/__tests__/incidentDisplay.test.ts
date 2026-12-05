import { incidentLocationLine } from '../incidentDisplay';

describe('incidentLocationLine', () => {
  it('does not throw for an assigned site when the worker has no fix (indoors, no GPS)', () => {
    expect(incidentLocationLine('Kho A', null, null, null, 'No position')).toBe('Kho A');
  });
  it('joins site and coordinates, preferring the place name', () => {
    expect(incidentLocationLine('Kho A', null, 10.5, 106.25, 'x')).toBe('Kho A - 10.50000, 106.25000');
    expect(incidentLocationLine('Kho A', '12 Nguyen Hue', 10.5, 106.25, 'x')).toBe('Kho A - 12 Nguyen Hue');
  });
  it('falls back to the place, the coordinates, then the unknown text', () => {
    expect(incidentLocationLine(null, '12 Nguyen Hue', null, null, 'x')).toBe('12 Nguyen Hue');
    expect(incidentLocationLine(null, null, 10.5, 106.25, 'x')).toBe('10.50000, 106.25000');
    expect(incidentLocationLine(null, null, null, null, 'No position')).toBe('No position');
  });
});
