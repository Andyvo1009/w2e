import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

// Kept outside React so a screen that opens later knows the setting from its first render.
let reduced = false;
const listeners = new Set<() => void>();

function update(enabled: boolean) {
  reduced = enabled;
  listeners.forEach((listener) => listener());
}

AccessibilityInfo.addEventListener('reduceMotionChanged', update);
void AccessibilityInfo.isReduceMotionEnabled().then(update);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Whether the phone asks for less motion. Follows the setting while the app is open.
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => reduced, () => false);
}
