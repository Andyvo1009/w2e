import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { watchPosition } from './recorder';
import type { Position } from './types';

// Follows the phone's position while the user is about to start, and stops when the app is left.
// `searching` is null until the phone says whether location is allowed.
// Keeps the last position, so the map has a place to show until the recording has its first point.
export function useWarmUp(enabled: boolean) {
  const [searching, setSearching] = useState<boolean | null>(null);
  const [position, setPosition] = useState<Position | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let watch: Promise<(() => void) | null> | null = null;
    const start = () => {
      if (watch) return;
      watch = watchPosition(setPosition).catch(() => null);
      void watch.then((stopWatching) => setSearching(stopWatching !== null));
    };
    const stop = () => {
      void watch?.then((stopWatching) => stopWatching?.());
      watch = null;
    };
    if (AppState.currentState !== 'background') start();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') start();
      if (next === 'background') stop();
    });
    return () => {
      subscription.remove();
      stop();
    };
  }, [enabled]);

  return { searching, position };
}
