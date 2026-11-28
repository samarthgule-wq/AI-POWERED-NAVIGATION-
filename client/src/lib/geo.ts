export interface GeoCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
  timestamp?: number;
}

export type GeolocationStatus =
  | { state: 'IDLE' }
  | { state: 'REQUESTING' }
  | { state: 'GRANTED'; coords: GeoCoordinates }
  | { state: 'DENIED'; reason: string }
  | { state: 'UNAVAILABLE'; reason: string };

export function requestBrowserLocation(): Promise<GeolocationStatus> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        state: 'UNAVAILABLE',
        reason: 'Geolocation is not supported by this browser. Enter a location manually.',
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          state: 'GRANTED',
          coords: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            timestamp: pos.timestamp,
          },
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            state: 'DENIED',
            reason:
              'Location permission was denied. You can enable GPS in browser settings or search your starting address manually.',
          });
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          resolve({
            state: 'UNAVAILABLE',
            reason:
              'GPS signal is currently unavailable. Please search or pick your starting location on the map.',
          });
        } else {
          resolve({
            state: 'UNAVAILABLE',
            reason: 'Location request timed out. Please try again or enter an address manually.',
          });
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 30000,
      }
    );
  });
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
