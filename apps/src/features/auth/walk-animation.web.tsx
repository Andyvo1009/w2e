import type { AnimationItem } from 'lottie-web';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

const source = require('@/assets/walk.json');

export function WalkAnimation() {
  const container = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    let cancelled = false;
    let animation: AnimationItem | undefined;
    void import('lottie-web').then(({ default: player }) => {
      if (cancelled) return;
      animation = player.loadAnimation({
        container: element,
        renderer: 'svg',
        animationData: structuredClone(source),
        autoplay: !reduceMotion,
        loop: false,
      });
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      animation?.destroy();
    };
  }, [reduceMotion]);

  return (
    <div
      aria-hidden
      ref={container}
      style={{ width: 'min(220px, 28vh, 100%)', aspectRatio: 1, alignSelf: 'center', pointerEvents: 'none' }}
    />
  );
}
