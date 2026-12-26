import { requireOptionalNativeModule } from 'expo';
import { createURL } from 'expo-linking';

import { palette } from '@/styles/tokens';

import type { LockScreenContent } from './lock-screen-view';

// Expo Go and builds from before this was added have no native part. Loading expo-widgets there would
// close the app, because an error while a module loads cannot be caught.
async function load() {
  if (!requireOptionalNativeModule('ExpoWidgets')) return null;
  return (await import('./live-activity')).recordingActivity;
}

let startedFor: string | null = null;

export async function showOnLockScreen({ recordingID, weakAt, ...content }: LockScreenContent) {
  const activity = await load();
  if (!activity) return;
  const props = { ...content, colors: { background: palette.ink, text: palette.surface, accent: palette.reached } };
  // The system marks the activity as stale at this time, even when the app gets no more updates.
  const staleDate = weakAt === null ? undefined : new Date(weakAt);
  const [current, ...extra] = activity.getInstances();
  await Promise.all(extra.map((instance) => instance.end('immediate')));
  if (current) {
    await current.update(props, staleDate);
  } else if (startedFor !== recordingID) {
    activity.start(props, createURL('/record'), staleDate);
  }
  // Without this, an activity that the user swiped away would come back.
  startedFor = recordingID;
}

export async function clearLockScreen() {
  const activity = await load();
  if (!activity) return;
  await Promise.all(activity.getInstances().map((instance) => instance.end('immediate')));
}
