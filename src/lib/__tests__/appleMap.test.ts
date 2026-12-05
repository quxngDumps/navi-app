import { appleRegion, clusterWearers, fromAppleCoordinate, toAppleCoordinate } from '../appleMap';
import { everyoneFrame, type MapPoint } from '../locationMap';
import { isMapAvailable } from '../mapProvider.ios';

jest.mock('../geocode', () => ({ maptilerKey: () => '' }));
const point = (id: string, lon: number, lat = 21): MapPoint => ({ id, name: id, coordinate: [lon, lat], stale: false });

it('renders iOS maps without a tile key and converts coordinates only at the provider boundary', () => {
  expect(isMapAvailable()).toBe(true);
  expect(toAppleCoordinate([105, 21])).toEqual({ latitude: 21, longitude: 105 });
  expect(fromAppleCoordinate({ latitude: 0, longitude: 0 })).toEqual([0, 0]);
});

it('keeps date-line bounds local and puts focus inside the exposed phone/sidebar viewport', () => {
  const frame = everyoneFrame([point('a', 179, 20), point('b', -179, 22)])!;
  const dateline = appleRegion(frame, { width: 900, height: 650 }, { top: 80, right: 28, bottom: 32, left: 372 });
  expect(dateline.longitudeDelta).toBeLessThan(6);
  expect(Math.abs(dateline.longitude)).toBeGreaterThan(175);
  const focus = appleRegion({ center: [105, 21], zoom: 16 }, { width: 390, height: 740 }, { top: 100, bottom: 350, left: 28, right: 28 });
  expect(focus.longitude).toBe(105);
  expect(focus.latitude).toBeLessThan(21); // Southern center puts the wearer above the bottom sheet.
  const side = appleRegion({ center: [105, 21], zoom: 16 }, { width: 900, height: 650 }, { top: 32, bottom: 32, left: 372, right: 28 });
  expect(side.longitude).toBeLessThan(105);
});

it('clusters nearby/co-located people across the date line and separates them at close zoom', () => {
  const region = { latitude: 21, longitude: 180, latitudeDelta: 1, longitudeDelta: 1 };
  const groups = clusterWearers([point('a', 179.999), point('b', -179.999), point('c', 170)], region, 400);
  expect(groups.map(g => g.points.map(p => p.id))).toEqual([['a', 'b'], ['c']]);
  expect(clusterWearers([point('a', 105), point('b', 105)], region, 400)).toHaveLength(1);
  expect(clusterWearers([point('a', 105), point('b', 105.001)], { ...region, longitudeDelta: 0.002 }, 400)).toHaveLength(2);
  expect(clusterWearers([], region, 400)).toEqual([]);
});
