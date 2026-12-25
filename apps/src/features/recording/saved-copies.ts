import type { RecordingDetail, RecordingSummary } from './dto';
import type { Recording } from './types';

// A recording from the server, for a phone that does not have it.
export function toRecording(copy: RecordingSummary | RecordingDetail): Recording {
  const startedAt = Date.parse(copy.started_at);
  const lines = 'route' in copy && copy.route ? copy.route.coordinates : [];
  return {
    id: copy.id,
    kind: copy.kind,
    status: 'finished',
    interrupted: false,
    startedAt,
    recordedMs: copy.active_seconds * 1000,
    segmentStartedAt: null,
    upload: 'uploaded',
    saved: {
      meters: copy.distance_meters,
      route: copy.route_status,
      // The server returns only places. The lines stay apart, so each gets its own segment.
      lines: lines.map((line, index) => line.map(([longitude, latitude]) => (
        { segment: index + 1, latitude, longitude, accuracy: null, speed: null, recordedAt: startedAt }
      ))),
    },
  };
}
