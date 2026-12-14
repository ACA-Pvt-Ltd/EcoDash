import * as Location from 'expo-location';
import { getUserLocation } from '@/utils/location';

// REGRESSION: if the first position request failed (GPS still warming up, the
// "improve accuracy" dialog showing), the map said location was denied and told
// the user to open Settings, even though permission was granted.

const loc = Location as unknown as Record<string, jest.Mock>;
const position = (latitude: number, longitude: number) => ({ coords: { latitude, longitude } });

beforeEach(() => {
  loc.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
  loc.getCurrentPositionAsync.mockResolvedValue(position(6.9, 79.8));
  loc.getLastKnownPositionAsync.mockResolvedValue(null);
});

it('returns the current position', async () => {
  await expect(getUserLocation()).resolves.toEqual({ status: 'ok', coords: { lat: 6.9, lng: 79.8 } });
});

it('reports denied only when permission is refused', async () => {
  loc.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
  await expect(getUserLocation()).resolves.toEqual({ status: 'denied' });
});

it('falls back to the last known position when there is no fresh fix', async () => {
  loc.getCurrentPositionAsync.mockRejectedValue(new Error('Current location is unavailable'));
  loc.getLastKnownPositionAsync.mockResolvedValue(position(7.2, 80.6));
  await expect(getUserLocation()).resolves.toEqual({ status: 'ok', coords: { lat: 7.2, lng: 80.6 } });
});

it('reports unavailable, not denied, when there is no position at all', async () => {
  loc.getCurrentPositionAsync.mockRejectedValue(new Error('Current location is unavailable'));
  await expect(getUserLocation()).resolves.toEqual({ status: 'unavailable' });
});
