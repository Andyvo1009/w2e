import { ApiError } from '@/api/client';

import { allowsUpload, deleteSavedCopy, fetchUploadConsent, uploadRecording } from './api';
import type { RecordingUpload } from './dto';
import {
  decideUploads,
  findPendingDeletions,
  findPendingUploads,
  finishDeletion,
  hasUploads,
  markUpload,
  readTrack,
} from './recorder';
import { notifyRecordingChanged } from './recording-changes';
import type { Recording, TrackPoint } from './types';

// The server's limits: see validate in backend/internal/recording/service.go.
const mostPoints = 10_000;
const worstAccuracy = 10_000;
const highestSpeed = 100;

// Sending the same recording again would get the same answer.
const refusals = [400, 409, 413, 422];

// Sends what is left for this user. It throws when that has to be tried again later, and stops when the
// signal aborts, so nothing is sent for the next account on this phone.
export async function syncRecordings(userID: string, signal: AbortSignal) {
  try {
    await sendUploads(userID, signal);
  } finally {
    await sendDeletions(userID, signal);
  }
}

async function sendUploads(userID: string, signal: AbortSignal) {
  if (!await hasUploads(userID)) return;
  const consent = await fetchUploadConsent(signal);
  const agreedAt = allowsUpload(consent) && consent.updated_at !== null ? Date.parse(consent.updated_at) : null;
  await decideUploads(userID, agreedAt);
  notifyRecordingChanged();
  if (agreedAt === null) return;
  for (const recording of await findPendingUploads(userID)) {
    const upload = toUpload(recording, await readTrack(recording.id));
    if (signal.aborted) return;
    try {
      await uploadRecording(upload, signal);
      await markUpload(recording.id, 'uploaded');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === 'consent_required') {
        await decideUploads(userID, null);
        notifyRecordingChanged();
        return;
      }
      if (!refusals.includes(error.status)) throw error;
      await markUpload(recording.id, 'stopped');
    }
    notifyRecordingChanged();
  }
}

async function sendDeletions(userID: string, signal: AbortSignal) {
  for (const id of await findPendingDeletions(userID)) {
    if (signal.aborted) return;
    try {
      await deleteSavedCopy(id, signal);
    } catch (error) {
      // Not there: it was never saved, or another phone deleted it.
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
    await finishDeletion(id);
  }
}

export function toUpload(recording: Recording & { endedAt: number }, points: TrackPoint[]): RecordingUpload {
  const { id, kind, startedAt, endedAt, recordedMs } = recording;
  const usable = points.filter(({ accuracy }) => accuracy !== null && accuracy > 0 && accuracy <= worstAccuracy);
  // Recordings of several hours are thinned out evenly, which barely changes the distance.
  const step = Math.max(1, Math.ceil(usable.length / mostPoints));
  return {
    id,
    kind,
    started_at: new Date(startedAt).toISOString(),
    ended_at: new Date(endedAt).toISOString(),
    active_seconds: Math.floor(Math.max(0, Math.min(recordedMs, endedAt - startedAt)) / 1000),
    points: usable.filter((_, index) => index % step === 0).map((point) => ({
      recorded_at: new Date(point.recordedAt).toISOString(),
      latitude: point.latitude,
      longitude: point.longitude,
      accuracy_meters: point.accuracy ?? worstAccuracy,
      speed_mps: point.speed === null ? null : Math.min(point.speed, highestSpeed),
      segment: point.segment,
    })),
  };
}
