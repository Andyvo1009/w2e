import type { TrackPoint } from '@/features/recording/types';

// A made-up place in the sea, so no test data points at a real street.
const origin = { latitude: 8, longitude: 110 };
const metersPerDegree = 111_195;
const trackStart = Date.parse('2026-12-23T00:00:00Z');

type Fix = Partial<TrackPoint> & { seconds: number; east?: number; north?: number };

// A GPS fix this many meters from the origin and seconds after the start.
export function fix({ seconds, east = 0, north = 0, ...rest }: Fix): TrackPoint {
  return {
    segment: 1,
    latitude: origin.latitude + north / metersPerDegree,
    longitude: origin.longitude + east / (metersPerDegree * Math.cos((origin.latitude * Math.PI) / 180)),
    accuracy: 5,
    speed: 1.5,
    recordedAt: trackStart + seconds * 1000,
    ...rest,
  };
}

// Rides east at 15 meters a second, with a fix every 2 seconds, the first after 2 seconds.
export function ride({ from, meters, since }: { from: number; meters: number; since: number }) {
  return Array.from({ length: Math.round(meters / 30) }, (_, index) => (
    fix({ seconds: since + (index + 1) * 2, east: from + (index + 1) * 30, speed: 15 })
  ));
}

// Walks east at 1.5 meters a second, with a fix every 2 seconds.
export function walk({ from = 0, meters, since = 0, segment = 1 }: { from?: number; meters: number; since?: number; segment?: number }) {
  return Array.from({ length: Math.round(meters / 3) + 1 }, (_, index) => fix({ seconds: since + index * 2, east: from + index * 3, segment }));
}
