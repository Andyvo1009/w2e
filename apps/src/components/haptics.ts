import { AndroidHaptics, ImpactFeedbackStyle, impactAsync, NotificationFeedbackType, notificationAsync, performAndroidHapticsAsync, selectionAsync } from 'expo-haptics';
import { AppState, Platform } from 'react-native';

type Effect = { ios: () => Promise<void>; android: AndroidHaptics };

// Both platforms follow the phone's own vibration settings. A failure is ignored, because the screen
// always shows the same thing.
function play({ ios, android }: Effect) {
  if (Platform.OS === 'web' || AppState.currentState === 'background') return;
  void (Platform.OS === 'ios' ? ios() : performAndroidHapticsAsync(android)).catch(() => undefined);
}

// Android before 11 has no effect for success, a refusal or a failure, and stays silent for them.
export const haptics = {
  // A recording started, paused, continued or finished. Strong enough to notice while walking.
  tap: () => play({ ios: () => impactAsync(ImpactFeedbackStyle.Heavy), android: AndroidHaptics.Long_Press }),
  success: () => play({ ios: () => notificationAsync(NotificationFeedbackType.Success), android: AndroidHaptics.Confirm }),
  // The server said no.
  refused: () => play({ ios: () => notificationAsync(NotificationFeedbackType.Warning), android: AndroidHaptics.Reject }),
  // Something the user started did not work.
  failed: () => play({ ios: () => notificationAsync(NotificationFeedbackType.Error), android: AndroidHaptics.Reject }),
  // Another option or value was chosen.
  selection: () => play({ ios: selectionAsync, android: AndroidHaptics.Clock_Tick }),
};
