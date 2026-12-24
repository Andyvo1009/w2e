export type RecordingKind = 'walk' | 'run';

export type Recording = {
  id: string;
  kind: RecordingKind;
  status: 'recording' | 'paused' | 'finished';
  // The app was closed while recording. Time without location updates is not counted.
  interrupted: boolean;
  startedAt: number;
  // Time in finished segments, and when the current one started. All times are epoch milliseconds.
  recordedMs: number;
  segmentStartedAt: number | null;
};

export type TrackPoint = {
  // Pausing ends a segment, so the route never joins the places before and after a pause.
  segment: number;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: number;
};

export type StartResult =
  | 'started'
  | 'unavailable'
  | 'services-off'
  | 'denied'
  // The system no longer shows its dialog, so access has to be given in settings.
  | 'blocked'
  // Only approximate location is allowed, which is too coarse for a route.
  | 'approximate';

export function elapsedMs(recording: Recording, now: number) {
  const current = recording.segmentStartedAt === null ? 0 : Math.max(0, now - recording.segmentStartedAt);
  return recording.recordedMs + current;
}
