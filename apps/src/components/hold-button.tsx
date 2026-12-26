import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { controlStyles, holdStyles, roundStyles } from '@/styles/components';
import { duration, palette, size } from '@/styles/tokens';

import { RoundLabel } from './round-button';
import { useReducedMotion } from './use-reduced-motion';

// `pressed` comes before the hold counts. `done` starts at the end of the hold and lasts unless its action fails.
type Phase = 'idle' | 'pressed' | 'holding' | 'done';

type Props = {
  icon: SymbolViewProps['name'];
  label: string;
  accessibilityLabel: string;
  holdingLabel: string;
  hint: string;
  disabled?: boolean;
  // Screen readers cannot hold, so activating the button with one calls this instead. A tap never does.
  onAssistivePress: () => void;
  // Answers whether it worked. The ring then stays closed, because the screen is closing.
  onHold: () => Promise<boolean>;
};

const fills = { duration: duration.press + duration.hold, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
const settles = { duration: duration.fade, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never };

// A round button on top of a map that acts only when held until its ring closes. A tap or letting go early does nothing.
export function HoldButton({ icon, label, accessibilityLabel, holdingLabel, hint, disabled = false, onAssistivePress, onHold }: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reducedMotion = useReducedMotion();
  const inactive = disabled || phase === 'done';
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
      style={[roundStyles.button, reducedMotion && phase === 'pressed' && controlStyles.pressed]}>
      <View style={[controlStyles.floating, roundStyles.circle]}>
        {!reducedMotion && <Ring phase={phase} />}
        <View style={holdStyles.center}>
          <SymbolView name={icon} tintColor={palette.surface} size={size.icon} />
        </View>
      </View>
      <RoundLabel label={held ? holdingLabel : label} />
    </Pressable>
  );
}

// Each system reports this apart from touches. On iOS, an action would also appear in VoiceOver's own menu.
const assistive = (onActivate: () => void) => Platform.OS === 'ios'
  ? { onAccessibilityTap: onActivate }
  : { accessibilityActions: [{ name: 'activate' }], onAccessibilityAction: onActivate };

// Closes around the button while it is pressed and opens when it is let go. Left out with reduced motion,
// where the label alone shows the hold.
function Ring({ phase }: { phase: Phase }) {
  const filled = useSharedValue(0);
  const target = phase === 'idle' ? 'empty' : phase === 'done' ? 'full' : 'filling';

  useEffect(() => {
    filled.set(target === 'filling' ? withTiming(1, fills) : withTiming(target === 'full' ? 1 : 0, settles));
  }, [filled, target]);

  // Each half of the ring turns into view from behind the other half, the right one first.
  const visible = useAnimatedStyle(() => ({ opacity: filled.get() > 0 ? 1 : 0 }));
  const right = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.min(filled.get(), 0.5) * 360 - 180}deg` }] }));
  const left = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.max(filled.get(), 0.5) * 360 - 360}deg` }] }));

  return (
    <Animated.View pointerEvents="none" style={[holdStyles.whole, visible]}>
      <View style={[holdStyles.half, holdStyles.right]}>
        <Animated.View style={[holdStyles.whole, holdStyles.fromRight, right]}>
          <View style={[holdStyles.half, holdStyles.right]}><View style={[holdStyles.whole, holdStyles.ring, holdStyles.fromRight]} /></View>
        </Animated.View>
      </View>
      <View style={holdStyles.half}>
        <Animated.View style={[holdStyles.whole, left]}>
          <View style={holdStyles.half}><View style={[holdStyles.whole, holdStyles.ring]} /></View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}
