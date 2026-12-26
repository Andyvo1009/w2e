import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { controlStyles, holdStyles, textStyles } from '@/styles/components';
import { duration } from '@/styles/tokens';

import { CrossFade } from './motion';
import { ThemedText } from './themed-text';
import { useReducedMotion } from './use-reduced-motion';

// `pressed` comes before the hold counts. `done` starts at the end of the hold and lasts unless its action fails.
type Phase = 'idle' | 'pressed' | 'holding' | 'done';

type Props = {
  label: string;
  accessibilityLabel: string;
  holdingLabel: string;
  hint: string;
  disabled?: boolean;
  // Screen readers cannot hold, so activating the button with one calls this instead. A tap never does.
  onAssistivePress: () => void;
  // Answers whether it worked. The button then stays full, because the screen is closing.
  onHold: () => Promise<boolean>;
};

const fills = { duration: duration.press + duration.hold, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
const settles = { duration: duration.fade, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never };

// A primary button that acts only when held until it fills. A tap or letting go early does nothing.
export function HoldButton({ label, accessibilityLabel, holdingLabel, hint, disabled = false, onAssistivePress, onHold }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reducedMotion = useReducedMotion();
  const inactive = disabled || phase === 'done';
  const off = disabled && phase !== 'done';
  const held = phase === 'holding' || phase === 'done';

  useEffect(() => () => clearTimeout(timer.current), []);

  const start = () => {
    setPhase('holding');
    timer.current = setTimeout(() => {
      setPhase('done');
      void onHold().then((worked) => { if (!worked) setPhase('idle'); });
    }, duration.hold);
  };

  const release = () => {
    clearTimeout(timer.current);
    setPhase((current) => current === 'done' ? current : 'idle');
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={hint}
      accessibilityState={{ busy: phase === 'done', disabled: inactive }}
      {...(inactive ? null : assistive(onAssistivePress))}
      disabled={inactive}
      delayLongPress={duration.press}
      onPressIn={() => setPhase('pressed')}
      onLongPress={start}
      onPressOut={release}
      style={[
        controlStyles.button,
        controlStyles.primary,
        holdStyles.button,
        off && controlStyles.disabled,
        reducedMotion && phase === 'pressed' && controlStyles.pressed,
      ]}>
      {!reducedMotion && <Fill phase={phase} />}
      <CrossFade id={held ? 'held' : 'label'} overlap={false} style={controlStyles.shrink}>
        <ThemedText type="headline" style={[controlStyles.buttonText, off ? textStyles.secondary : textStyles.onDark]}>
          {held ? holdingLabel : label}
        </ThemedText>
      </CrossFade>
    </Pressable>
  );
}

// Each system reports this apart from touches. On iOS, an action would also appear in VoiceOver's own menu.
const assistive = (onActivate: () => void) => Platform.OS === 'ios'
  ? { onAccessibilityTap: onActivate }
  : { accessibilityActions: [{ name: 'activate' }], onAccessibilityAction: onActivate };

// Fills from the left while the button is pressed and drains when it is let go. Left out with reduced motion,
// where the label alone shows the hold.
function Fill({ phase }: { phase: Phase }) {
  const filled = useSharedValue(0);
  const target = phase === 'idle' ? 'empty' : phase === 'done' ? 'full' : 'filling';

  useEffect(() => {
    filled.set(target === 'filling' ? withTiming(1, fills) : withTiming(target === 'full' ? 1 : 0, settles));
  }, [filled, target]);

  return (
    <View pointerEvents="none" style={holdStyles.fillArea}>
      <Animated.View style={[holdStyles.fill, useAnimatedStyle(() => ({ width: `${filled.get() * 100}%` }))]} />
    </View>
  );
}
