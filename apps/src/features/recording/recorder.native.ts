import { randomUUID } from 'expo-crypto';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';

import { isExpoGo } from '@/features/activity/sample-steps';
import { palette } from '@/styles/tokens';

import { activityStatus } from './format';
import { refreshLockScreen } from './lock-screen';
import { notifyRecordingChanged, requestSync } from './recording-changes';
import { recordingTask } from './recording-task';
import * as store from './store.native';
import type { Position, Recording, RecordingKind, StartResult } from './types';

const updateInterval = 1_000;
// A little shorter than the interval, because updates do not arrive exactly on time.
const smallestGap = 800;
// Updates arrive every second, so a longer silence at launch means the app was closed.
const interruptedAfter = 60_000;

// Runs one change at a time, so a late location update cannot land after a pause or finish.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(recover).then(work);
  queue = result.catch(() => undefined);
  return result;
}

// The first use after launch ends a segment that was cut off when the app was closed.
let recovered = false;
async function recover() {
  if (recovered) return;
  const active = await store.findActive();
  if (active?.status === 'recording') {
    const lastSeen = Math.max(active.segmentStartedAt ?? active.startedAt, await store.lastPointAt(active.id) ?? 0);
    if (Date.now() - lastSeen > interruptedAfter) {
      await store.closeSegment(active.id, 'paused', lastSeen, true);
      await stopLocation();
    }
  } else {
    await stopLocation();
  }
  recovered = true;
  void refreshLockScreen();
}

type LocationUpdate = { locations?: Location.LocationObject[] };

// Must run when the app loads: the system can start the app in the background to deliver updates.
if (!isExpoGo) {
  TaskManager.defineTask<LocationUpdate>(recordingTask, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    await inOrder(() => savePoints(data.locations ?? [])).catch(() => undefined);
  });
}

// The lock screen can still show a recording from before the app was closed, even when no screen asks for it.
void inOrder(async () => undefined).catch(() => undefined);

async function savePoints(locations: Location.LocationObject[]) {
  const active = await store.findActive();
  if (active?.status !== 'recording' || active.segmentStartedAt === null) return;
  // The first fix can be an old one from before the recording started.
  let last = await store.lastPointAt(active.id);
  const points = [];
  for (const { coords, timestamp } of locations) {
    const recordedAt = Math.round(timestamp);
    if (recordedAt < active.segmentStartedAt || (last !== null && recordedAt - last < smallestGap)) continue;
    points.push({
      recordedAt,
      latitude: coords.latitude,
      longitude: coords.longitude,
      // An accuracy that is not above zero means the phone does not know it.
      accuracy: coords.accuracy !== null && coords.accuracy > 0 ? coords.accuracy : null,
      // iOS reports an unknown speed as a negative one.
      speed: coords.speed !== null && coords.speed >= 0 ? coords.speed : null,
    });
    last = recordedAt;
  }
  if (points.length === 0) return;
  await store.insertPoints(active, points);
  notifyRecordingChanged();
}

function startLocation(kind: RecordingKind) {
  return Location.startLocationUpdatesAsync(recordingTask, {
    accuracy: Location.Accuracy.Highest,
    timeInterval: updateInterval,
    distanceInterval: 0,
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: activityStatus({ status: 'recording', kind }),
      notificationBody: 'Mở Dibo để tạm dừng hoặc kết thúc.',
      notificationColor: palette.accent,
    },
  });
}

async function stopLocation() {
  if (isExpoGo || !await Location.hasStartedLocationUpdatesAsync(recordingTask)) return;
  await Location.stopLocationUpdatesAsync(recordingTask);
}

function isPrecise({ ios, android }: Location.LocationPermissionResponse) {
  return ios?.accuracy !== 'reduced' && android?.accuracy !== 'coarse';
}

async function requestAccess(): Promise<StartResult> {
  if (isExpoGo) return 'unavailable';
  if (!await Location.hasServicesEnabledAsync()) return 'services-off';
  // Recording starts while the app is open, so access while using the app is enough.
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? 'denied' : 'blocked';
  if (!isPrecise(permission)) return 'approximate';
  // Without this, Android records but does not show the notification that says so.
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  return 'started';
}

export function readActiveRecording(userID: string): Promise<Recording | null> {
  return inOrder(async () => {
    const active = await store.findActive();
    if (!active || active.userID === userID) return active;
    // Another account left this one running.
    await end(active);
    void refreshLockScreen();
    return null;
  });
}

// Newest first.
export function readFinishedRecordings(userID: string): Promise<Recording[]> {
  return store.findFinished(userID);
}

// Only the points after the given time, or all of them.
export const readTrack = store.listPoints;

// What is left to send to the server: see sync.ts.
export {
  claimUploadQuestion,
  decideUploads,
  findDeleted,
  findPendingDeletions,
  findPendingUploads,
  finishDeletion,
  hasUploads,
  markUpload,
} from './store.native';

export async function startRecording(userID: string, kind: RecordingKind): Promise<StartResult> {
  const access = await requestAccess();
  if (access !== 'started') return access;
  await inOrder(async () => {
    if (await store.findActive()) return;
    const id = randomUUID();
    await store.insertRecording(id, userID, kind, Date.now());
    try {
      await startLocation(kind);
    } catch (error) {
      await store.removeRecording(id);
      throw error;
    }
  });
  notifyRecordingChanged();
  return 'started';
}

export async function pauseRecording() {
  await inOrder(async () => {
    const active = await store.findActive();
    if (active?.status === 'recording') await store.closeSegment(active.id, 'paused', Date.now());
    await stopLocation();
  });
  notifyRecordingChanged();
}

export async function resumeRecording(): Promise<StartResult> {
  const access = await requestAccess();
  if (access !== 'started') return access;
  await inOrder(async () => {
    const active = await store.findActive();
    if (active?.status !== 'paused') return;
    await startLocation(active.kind);
    try {
      await store.openSegment(active, Date.now());
    } catch (error) {
      await stopLocation();
      throw error;
    }
  });
  notifyRecordingChanged();
  return 'started';
}

async function end(active: store.StoredRecording) {
  await store.closeSegment(active.id, 'finished', Date.now());
  await stopLocation();
}

// Ends the recording and returns it, or null when none was running.
export async function finishRecording(): Promise<Recording | null> {
  const finished = await inOrder(async () => {
    const active = await store.findActive();
    if (!active) return null;
    const now = Date.now();
    await end(active);
    return {
      ...active,
      status: 'finished' as const,
      recordedMs: active.recordedMs + (active.segmentStartedAt === null ? 0 : Math.max(0, now - active.segmentStartedAt)),
      segmentStartedAt: null,
    };
  });
  notifyRecordingChanged();
  requestSync();
  return finished;
}

// Also deletes the server copy, now or when there is a connection again.
export async function deleteRecording(userID: string, id: string) {
  await inOrder(() => store.removeFinished(userID, id));
  notifyRecordingChanged();
  requestSync();
}

export async function deleteUserRecordings(userID: string) {
  await inOrder(async () => {
    await stopLocation();
    await store.removeUserRecordings(userID);
  });
  notifyRecordingChanged();
}

async function hasAccess() {
  const [permission, services] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.hasServicesEnabledAsync(),
  ]);
  return permission.granted && isPrecise(permission) && services;
}

// Reports where the phone is, without saving it, so GPS is ready when a recording starts. Returns
// how to stop, or null without access: only starting a recording asks for that.
export async function watchPosition(onChange: (position: Position) => void): Promise<(() => void) | null> {
  if (isExpoGo || !await hasAccess()) return null;
  const subscription = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Highest, timeInterval: updateInterval, distanceInterval: 0 },
    ({ coords, timestamp }) => onChange({
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: coords.accuracy,
      recordedAt: timestamp,
    }),
  );
  return () => subscription.remove();
}

// Pauses when the user turned location off in settings during a recording.
export async function checkRecordingAccess() {
  if (isExpoGo || await hasAccess()) return;
  const paused = await inOrder(async () => {
    const active = await store.findActive();
    if (active?.status !== 'recording') return false;
    const lastSeen = await store.lastPointAt(active.id) ?? 0;
    await store.closeSegment(active.id, 'paused', lastSeen, true);
    await stopLocation();
    return true;
  });
  if (paused) notifyRecordingChanged();
}
