import { createURL } from 'expo-linking';

import { palette } from '@/styles/tokens';

import type { LockScreenContent } from './lock-screen-view';

// Loaded only when needed, because it throws in a build without the native part.
const load = async () => (await import('./live-activity')).recordingActivity;

let startedFor: string | null = null;

export async function showOnLockScreen({ recordingID, weakAt, ...content }: LockScreenContent) {
  const activity = await load();
  const props = { ...content, accent: palette.accent, accentOnDark: palette.onPhoto };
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
  await Promise.all(activity.getInstances().map((instance) => instance.end('immediate')));
}
