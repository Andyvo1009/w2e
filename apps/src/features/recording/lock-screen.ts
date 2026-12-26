import { AppState } from 'react-native';

import { traceRoute } from './distance';
import { activityStatus, formatDistance, formatDuration, formatPace, nextKilometer, paceOf, spokenDuration, spokenPace } from './format';
import { clearLockScreen, type LockScreenContent, showOnLockScreen } from './lock-screen-view';
import { onRecordingChanged } from './recording-changes';
import { lostAfter, signalOf } from './signal';
import { findActive, listPoints, type StoredRecording } from './store.native';
import { elapsedMs, type TrackPoint } from './types';

// The system runs the clock, so only distance, pace and signal need updates. Must be shorter than
// lostAfter, or a good signal would look weak between two updates.
const updateEvery = 10_000;

let shown: { key: string; at: number } | null = null;
let track: { id: string; points: TrackPoint[] } | null = null;

async function readPoints(id: string) {
  const known = track?.id === id ? track.points : [];
  const points = known.concat(await listPoints(id, known.at(-1)?.recordedAt));
  track = { id, points };
  return points;
}

// The same numbers as on the recording screen, without places.
function contentOf(recording: StoredRecording, points: TrackPoint[], now: number): LockScreenContent {
  const elapsed = elapsedMs(recording, now);
  const { meters } = traceRoute(points);
  const pace = paceOf(elapsed, meters);
  const { segmentStartedAt } = recording;
  // The first position after a start takes a moment, so the signal is not weak yet.
  const last = points.findLast(({ segment }) => segment === recording.segment) ?? null;
  const weakAt = segmentStartedAt === null ? null : (last?.recordedAt ?? segmentStartedAt) + lostAfter;
  const weak = weakAt !== null && (now > weakAt || (last !== null && signalOf(last, now) !== 'good'));

  return {
    recordingID: recording.id,
    kind: recording.kind,
    state: weakAt === null ? 'paused' : weak ? 'weak' : 'recording',
    title: activityStatus(recording),
    timerStart: segmentStartedAt === null ? null : now - elapsed,
    elapsed: formatDuration(elapsed),
    spokenElapsed: spokenDuration(elapsed),
    distance: formatDistance(meters),
    next: nextKilometer(meters),
    pace: pace === null ? null : formatPace(pace),
    spokenPace: pace === null ? 'chưa có' : spokenPace(pace),
    weakSignal: 'GPS yếu',
    weakAt: weak ? null : weakAt,
  };
}

async function update() {
  const recording = await findActive();
  if (!recording) {
    shown = null;
    track = null;
    await clearLockScreen();
    return;
  }
  const key = `${recording.id} ${recording.status} ${recording.segment}`;
  const now = Date.now();
  if (shown?.key === key && (recording.status === 'paused' || now - shown.at < updateEvery)) return;
  shown = { key, at: now };
  await showOnLockScreen(contentOf(recording, await readPoints(recording.id), now));
}

let updating = false;
let changedMeanwhile = false;

// Shows the current recording, or clears the lock screen when there is none. Never waits for or stops
// a recording: Live Activities or notifications can be turned off, or missing in this build.
export async function refreshLockScreen() {
  changedMeanwhile = true;
  if (updating) return;
  updating = true;
  while (changedMeanwhile) {
    changedMeanwhile = false;
    await update().catch(() => undefined);
  }
  updating = false;
}

onRecordingChanged(() => { void refreshLockScreen(); });
// Tries again what failed in the background, where iOS does not start a Live Activity.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  shown = null;
  void refreshLockScreen();
});
