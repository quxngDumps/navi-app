import { act, render, waitFor } from '@testing-library/react-native';
import { Animated, AppState } from 'react-native';

import { initI18n } from '@/i18n';
import { ReducedMotionContext } from '@/theme/motion';

import { WatchMap } from '../maps/MapLibreMap';

jest.mock('@/lib/geocode', () => ({ maptilerKey: () => 'synthetic-test-key' }));
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Passthrough = ({ children }: { children?: unknown }) => React.createElement(View, null, children);
  const setStop = jest.fn().mockResolvedValue(undefined);
  return { Map: jest.fn(Passthrough), Camera: jest.fn(({ ref }) => { React.useImperativeHandle(ref, () => ({ setStop })); return null; }), GeoJSONSource: jest.fn(Passthrough), Layer: jest.fn(() => null), Images: () => null, Marker: Passthrough, __setStop: setStop };
});

const native = jest.requireMock('@maplibre/maplibre-react-native') as { Map: jest.Mock; Camera: jest.Mock; GeoJSONSource: jest.Mock; Layer: jest.Mock; __setStop: jest.Mock };

beforeAll(() => initI18n('en'));
beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

it('keeps stale positions hollow with clock/last-position cues, independent identity and urgent ring data', async () => {
  await render(<WatchMap accessibilityLabel="Family" camera={{ center: [105, 21], zoom: 16 }} devices={[{ id: 'a', name: 'Mum', detail: 'Lan Nguyen', coordinate: [105, 21], stale: true, color: 'link', ring: 'sos' }]} />);
  const source = native.GeoJSONSource.mock.calls.find(call => call[0].id === 'wearers')?.[0];
  expect(source.data.features[0].properties).toMatchObject({ name: 'Mum\nLan Nguyen\nLast position', stale: 1 });
  expect(source.data.features[0].properties.color).not.toBe(source.data.features[0].properties.ring);
  const layers = native.Layer.mock.calls.map(call => call[0]);
  expect(layers.find(layer => layer.id === 'wearer-pins').paint['circle-opacity']).toContain(0);
  expect(layers.find(layer => layer.id === 'wearer-stale-clock').layout['icon-image']).toBe('wearer-clock');
});

it('skips native map work for equal coordinates but applies a new watch location', async () => {
  const view = await render(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} dot={[105, 21]} />);
  native.Map.mockClear();
  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} dot={[105, 21]} />);
  expect(native.Map).not.toHaveBeenCalled();

  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ center: [106, 22], zoom: 15 }} dot={[106, 22]} />);
  expect(native.Map).toHaveBeenCalled();
  expect(native.Camera.mock.lastCall?.[0].center).toEqual([106, 22]);
});

it('updates map interactions and changes from center to bounds framing', async () => {
  const view = await render(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} interactive={false} />);
  expect(native.Map.mock.lastCall?.[0].dragPan).toBe(false);
  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ bounds: [105, 21, 106, 22] }} interactive />);
  expect(native.Map.mock.lastCall?.[0].dragPan).toBe(true);
  expect(native.Camera.mock.lastCall?.[0].bounds).toEqual([105, 21, 106, 22]);
  native.Map.mockClear();
  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ bounds: [105, 21, 106, 22] }} interactive />);
  expect(native.Map).not.toHaveBeenCalled();
});

it('does not resend an unchanged trail during repeated screen updates', async () => {
  const trail = () => Array.from({ length: 150 }, (_, i) => [105 + i / 10000, 21] as [number, number]);
  const content = () => <WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} trail={trail()} />;
  const view = await render(content());
  native.Map.mockClear();
  for (let i = 0; i < 20; i++) await view.rerender(content());
  expect(native.Map).toHaveBeenCalledTimes(0);
  const changed = trail();
  changed[149] = [106, 22];
  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} trail={changed} />);
  expect(native.Map).toHaveBeenCalledTimes(1);
});

it('keeps camera coordinates stable when only locate feedback changes', async () => {
  const view = await render(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} name="Mẹ" />);
  const center = native.Camera.mock.lastCall?.[0].center;
  await view.rerender(<WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} name="Mẹ" pulsing />);
  expect(native.Camera.mock.lastCall?.[0].center).toBe(center);
});

it('stops locate animation on blur or reduced motion, retains the pin and cuts camera motion', async () => {
  const previousState = AppState.currentState;
  AppState.currentState = 'active';
  const start = jest.fn();
  const stop = jest.fn();
  const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() });
  const content = (active: boolean, reduced: boolean) => (
    <ReducedMotionContext.Provider value={reduced}>
      <WatchMap accessibilityLabel="Watch" camera={{ center: [105, 21], zoom: 15 }} dot={[105, 21]} name="Mẹ" pulsing active={active} />
    </ReducedMotionContext.Provider>
  );
  try {
    const view = await render(content(true, false));
    expect(start).toHaveBeenCalledTimes(1);
    await view.rerender(content(false, false));
    expect(stop).toHaveBeenCalledTimes(1);
    loop.mockClear();
    await view.rerender(content(true, true));
    expect(loop).not.toHaveBeenCalled();
    expect(view.getByText('M')).toBeTruthy();
    expect(native.Camera.mock.lastCall?.[0].duration).toBe(0);
  } finally { AppState.currentState = previousState; }
});

it('seeds the real first frame, preserves user framing on folds/polls, and honors repeated focus intents', async () => {
  const points = [{ id: 'a', name: 'Mẹ', coordinate: [105, 21] as [number, number], stale: false }];
  const frame = { center: [105, 21] as [number, number], zoom: 16 };
  const intent = { frame, revision: 1 };
  const firstPadding = { top: 80, bottom: 320, left: 28, right: 28 };
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={intent} devices={points} mapPadding={firstPadding} />);
  expect(native.Camera.mock.lastCall?.[0].initialViewState.center).toEqual([105, 21]);
  await act(() => native.Map.mock.lastCall?.[0].onDidFinishLoadingMap());
  await waitFor(() => expect(native.__setStop).toHaveBeenCalledWith(expect.objectContaining({ center: [105, 21], zoom: 16 })));
  native.__setStop.mockClear();
  const widePadding = { top: 80, bottom: 32, left: 372, right: 28 };
  await view.rerender(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={intent} devices={[{ ...points[0]!, coordinate: [106, 22] }]} mapPadding={widePadding} />);
  expect(native.__setStop).not.toHaveBeenCalled();
  expect(native.Camera.mock.lastCall?.[0].padding).toEqual(widePadding);
  expect(native.Camera.mock.lastCall?.[0].initialViewState.center).toEqual([105, 21]);
  await view.rerender(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={{ frame, revision: 2 }} devices={points} mapPadding={widePadding} />);
  await waitFor(() => expect(native.__setStop).toHaveBeenCalledTimes(1));
});

it('opens a named chooser for co-located pins without selecting an arbitrary watch', async () => {
  const select = jest.fn();
  const choose = jest.fn();
  const points = ['a', 'b'].map(id => ({ id, name: id, coordinate: [105, 21] as [number, number], stale: false }));
  const view = await render(<WatchMap accessibilityLabel="Family" camera={{ center: [105, 21], zoom: 16 }} devices={points} dot={[105, 21]} name="Mẹ" selectedId="a" mapPadding={{ top: 150, left: 28, right: 28, bottom: 280 }} mapOrnaments={{ bottom: 360, left: 28 }} onSelectDevice={select} onChooseDevices={choose} />);
  const source = native.GeoJSONSource.mock.calls.find(call => call[0].id === 'wearers')?.[0];
  await act(() => source.onPress({ stopPropagation: jest.fn(), nativeEvent: { features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [105, 21] }, properties: { cluster: true, point_count: 2, cluster_id: 1 } }] } }));
  expect(choose).toHaveBeenCalledWith(['a', 'b']);
  expect(select).not.toHaveBeenCalled();
  expect(view.queryByText('M')).toBeNull(); // One cluster target instead of an overlapping avatar.
  expect(native.Map.mock.lastCall?.[0].attributionPosition.bottom).toBe(360);
  expect(native.Map.mock.lastCall?.[0].logoPosition.bottom).toBe(360);
});

it('preserves a closer user zoom when focusing a worker and wires zone and empty-map taps', async () => {
  const selectZone = jest.fn();
  const pressMap = jest.fn();
  const points = [{ id: 'a', name: 'BV. Hùng', initials: 'BH', coordinate: [105, 21] as [number, number], stale: false, status: 'incident' as const }];
  const zones = [{ id: 'z1', center: [105, 21] as [number, number], radius: 120, name: 'Kho vật tư A' }];
  const view = await render(
    <WatchMap
      accessibilityLabel="Safety"
      camera={{ center: [105, 21], zoom: 14 }}
      cameraIntent={{ frame: { center: [105, 21], zoom: 14 }, revision: 1 }}
      devices={points}
      circles={zones}
      onSelectZone={selectZone}
      onPressMap={pressMap}
    />,
  );
  await act(() => native.Map.mock.lastCall?.[0].onDidFinishLoadingMap());
  await act(() => native.Map.mock.lastCall?.[0].onRegionDidChange({ nativeEvent: { zoom: 18 } }));
  native.__setStop.mockClear();

  await view.rerender(
    <WatchMap
      accessibilityLabel="Safety"
      camera={{ center: [105, 21], zoom: 14 }}
      cameraIntent={{ frame: { center: [105.01, 21.01], zoom: 16, preserveCloserZoom: true }, revision: 2 }}
      devices={points}
      circles={zones}
      onSelectZone={selectZone}
      onPressMap={pressMap}
    />,
  );
  await waitFor(() => expect(native.__setStop).toHaveBeenCalledWith(expect.objectContaining({ center: [105.01, 21.01], zoom: 18 })));

  const zoneSource = native.GeoJSONSource.mock.calls.find(call => call[0].id === 'zone-labels')?.[0];
  await act(() => zoneSource.onPress({ stopPropagation: jest.fn(), nativeEvent: { features: [{ type: 'Feature', properties: { id: 'z1', name: 'Kho vật tư A' } }] } }));
  expect(selectZone).toHaveBeenCalledWith('z1');

  await act(() => native.Map.mock.lastCall?.[0].onPress({ nativeEvent: { lngLat: [105, 21] } }));
  expect(pressMap).toHaveBeenCalledTimes(1);
});
