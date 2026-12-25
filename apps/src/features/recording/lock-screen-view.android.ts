import { requireOptionalNativeModule } from 'expo';
import { createURL } from 'expo-linking';

import { palette } from '@/styles/tokens';

import type { LockScreenContent } from './lock-screen-view';
import { recordingTask } from './recording-task';

type Notification = {
  title: string;
  text: string;
  weakText: string;
  weakAt: number | null;
  timerStart: number | null;
  color: string;
  url: string;
};

type RecordingNotification = {
  update: (task: string, notification: Notification) => Promise<void>;
  showPaused: (task: string, notification: Notification) => Promise<void>;
  clear: (task: string) => Promise<void>;
};

// In modules/recording-notification. Missing in a build from before it was added.
const native = requireOptionalNativeModule<RecordingNotification>('RecordingNotification');

export async function showOnLockScreen({ state, title, timerStart, elapsed, distance, pace, weakSignal, weakAt }: LockScreenContent) {
  const numbers = pace === null ? distance : `${distance} · ${pace}`;
  const weakText = `${numbers} · ${weakSignal}`;
  const notification = { title, weakText, weakAt, timerStart, color: palette.accent, url: createURL('/record') };
  if (state === 'paused') {
    // Location is off, so the notification that belongs to it is gone.
    await native?.showPaused(recordingTask, { ...notification, text: `${elapsed} · ${numbers}` });
  } else {
    await native?.update(recordingTask, { ...notification, text: state === 'weak' ? weakText : numbers });
  }
}

export async function clearLockScreen() {
  await native?.clear(recordingTask);
}
