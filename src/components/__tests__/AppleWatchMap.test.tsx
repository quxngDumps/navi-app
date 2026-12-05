import { act, fireEvent, render } from '@testing-library/react-native';

import { initI18n } from '@/i18n';
import type { MapIntent, MapPoint } from '@/lib/locationMap';

import { WatchMap } from '../maps/AppleWatchMap';

jest.mock('react-native-maps', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const animate = jest.fn(), mount = jest.fn();
  const Pass = ({ children, ...props }: { children?: unknown; [key: string]: unknown }) => React.createElement(View, props, children);
  const NativeMap = jest.fn(({ ref, ...props }) => {
    React.useImperativeHandle(ref, () => ({ animateToRegion: animate }));
    React.useEffect(() => { mount(); }, []);
    return React.createElement(Pass, props);
  });
  return { __esModule: true, default: NativeMap, Marker: jest.fn(Pass), Circle: jest.fn(Pass), Polyline: jest.fn(Pass), __animate: animate, __mount: mount };
});
const native = jest.requireMock('react-native-maps') as { default: jest.Mock; Marker: jest.Mock; Circle: jest.Mock; Polyline: jest.Mock; __animate: jest.Mock; __mount: jest.Mock };
const frame = { center: [105, 21] as [number, number], zoom: 16 };
const points: MapPoint[] = [{ id: 'a', name: 'Mother', coordinate: [105, 21], stale: true }];
beforeAll(() => initI18n('en'));
beforeEach(() => jest.clearAllMocks());

it('keeps a stale selected wearer identifiable with a clock/last-position cue and a second identity line', async () => {
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} devices={[{ ...points[0]!, color: 'link', ring: 'sos', detail: 'Lan Nguyen' }]} selectedId="a" />);
  expect(view.getByText('Last position')).toBeTruthy();
  expect(view.getByText('Lan Nguyen')).toBeTruthy();
  const marker = native.Marker.mock.calls.find(call => call[0].identifier?.startsWith('wearer:'))?.[0];
  expect(marker.title).toContain('Mother, Lan Nguyen, Last position');
});

it('uses Apple Maps without a key, frames explicit intents and preserves the native map through polling and layout changes', async () => {
  const intent: MapIntent = { frame, revision: 1 };
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={intent} devices={points} mapPadding={{ top: 100, bottom: 300, left: 28, right: 28 }} />);
  await fireEvent(view.getByTestId('apple-map-scene'), 'layout', { nativeEvent: { layout: { width: 390, height: 740 } } });
  await act(async () => native.default.mock.lastCall?.[0].onMapReady());
  expect(native.__animate).toHaveBeenCalledTimes(1);
  expect(native.default.mock.lastCall?.[0].provider).toBeUndefined();
  expect(native.default.mock.lastCall?.[0].showsUserLocation).toBe(false);
  native.__animate.mockClear();
  await view.rerender(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={intent} devices={[{ ...points[0]!, coordinate: [106, 22] }]} mapPadding={{ top: 100, bottom: 32, left: 372, right: 28 }} />);
  await fireEvent(view.getByTestId('apple-map-scene'), 'layout', { nativeEvent: { layout: { width: 900, height: 650 } } });
  expect(native.__animate).not.toHaveBeenCalled();
  expect(native.__mount).toHaveBeenCalledTimes(1);
  await view.rerender(<WatchMap accessibilityLabel="Family" camera={frame} cameraIntent={{ frame, revision: 2 }} devices={points} />);
  expect(native.__animate).toHaveBeenCalledWith(expect.objectContaining({ longitude: 105 }), 0);
});

it('offers a named co-location chooser from one cluster and preserves watch/phone accuracy, trail and zones', async () => {
  const choose = jest.fn(), select = jest.fn();
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} devices={[...points, { ...points[0]!, id: 'b', name: 'Father' }]}
    selectedId="a" name="Mother" dot={[105, 21]} accuracy={30} onChooseDevices={choose} onSelectDevice={select}
    trail={[[105, 21], [106, 22]]} circles={[{ id: 'home', center: [105, 21], radius: 100 }]}
    phone={{ coordinate: [106, 22], accuracy: 200, timestamp: Date.now() - 120_000, approximate: true, simulated: false }} />);
  const cluster = native.Marker.mock.calls.find(call => call[0].identifier?.startsWith('wearer:'))?.[0];
  await act(async () => cluster.onPress());
  expect(choose).toHaveBeenCalledWith(['a', 'b']);
  expect(select).not.toHaveBeenCalled();
  expect(view.getByText('Mother')).toBeTruthy();
  expect(view.queryByText('M')).toBeNull();
  expect(native.Circle.mock.calls.map(call => call[0].radius)).toEqual(expect.arrayContaining([30, 100, 200]));
  expect(native.Polyline.mock.lastCall?.[0].coordinates).toEqual([{ longitude: 105, latitude: 21 }, { longitude: 106, latitude: 22 }]);
  expect(native.Marker.mock.calls.some(call => call[0].title === 'You' && call[0].description?.includes('Previous location') && call[0].titleVisibility === 'visible')).toBe(true);
});

it('keeps the selected wearer name visible in a single geographic target', async () => {
  const select = jest.fn();
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} devices={points} selectedId="a" onSelectDevice={select} />);
  expect(view.getByText('Mother')).toBeTruthy();
  const targets = native.Marker.mock.calls.filter(call => call[0].identifier?.startsWith('wearer:'));
  expect(targets).toHaveLength(1);
  await act(async () => targets[0]![0].onPress());
  expect(select).toHaveBeenCalledWith('a');
});

it('keeps preview gestures off, places legal marks separately and converts long-press coordinates', async () => {
  const longPress = jest.fn();
  await render(<WatchMap accessibilityLabel="Preview" camera={frame} interactive={false} dot={[105, 21]} name="Mother" onLongPress={longPress}
    mapOrnaments={{ bottom: 340, left: 28 }} />);
  const map = native.default.mock.lastCall?.[0];
  expect(map.pointerEvents).toBe('none');
  expect(map.legalLabelInsets).toEqual({ bottom: 340, top: 0, left: 0, right: 8 });
  expect(map.appleLogoInsets).toEqual({ bottom: 340, top: 0, left: 28, right: 0 });
  await act(async () => map.onLongPress({ nativeEvent: { coordinate: { longitude: 0, latitude: 0 } } }));
  expect(longPress).toHaveBeenCalledWith([0, 0]);
});

it('expands a nearby group without selecting a wearer, with a named fallback at the native zoom limit', async () => {
  const choose = jest.fn(), select = jest.fn();
  const view = await render(<WatchMap accessibilityLabel="Family" camera={frame} devices={[...points, { ...points[0]!, id: 'b', coordinate: [105.00005, 21] }]}
    onChooseDevices={choose} onSelectDevice={select} />);
  await fireEvent(view.getByTestId('apple-map-scene'), 'layout', { nativeEvent: { layout: { width: 390, height: 740 } } });
  await act(async () => native.default.mock.lastCall?.[0].onRegionChangeComplete({ longitude: 105, latitude: 21, longitudeDelta: 0.01, latitudeDelta: 0.02 }));
  const cluster = native.Marker.mock.lastCall?.[0];
  await act(async () => cluster.onPress());
  expect(select).not.toHaveBeenCalled();
  expect(choose).not.toHaveBeenCalled();
  expect(native.__animate.mock.lastCall?.[0].longitudeDelta).toBeLessThan(0.001);
  // Simulate MapKit being unable to zoom farther: a repeat tap offers names rather than looping.
  await act(async () => cluster.onPress());
  expect(choose).toHaveBeenCalledWith(['a', 'b']);
});
