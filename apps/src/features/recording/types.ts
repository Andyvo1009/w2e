export type RecordingKind = 'walk' | 'run';

export type UploadState =
  // Never sent, and stays on this phone.
  | 'kept'
  // Finished, but it is not known yet whether the user had agreed to uploads by then.
  | 'new'
  | 'pending'
  | 'uploaded'
  // The server refused it, or the user withdrew before the upload was confirmed. The server may have it.
  | 'stopped';

// What the server returned for a recording that is not on this phone.
export type SavedCopy = {
  meters: number;
  // The server deletes the route when its retention ends, and has none when there was no move.
  route: 'stored' | 'none' | 'deleted';
  // Empty until the recording is opened.
  lines: TrackPoint[][];
};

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
  upload: UploadState;
  // Only for a recording that is not on this phone.
  saved?: SavedCopy;
};

export type TrackPoint = {
  // Pausing ends a segment, so the route never joins the places before and after a pause.
  segment: number;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  // Meters per second as measured by the phone, or null when it cannot tell.
  speed: number | null;
  recordedAt: number;
};

// Where the phone is before a recording starts. It is only shown, never saved.
export type Position = Pick<TrackPoint, 'latitude' | 'longitude' | 'accuracy' | 'recordedAt'>;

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
