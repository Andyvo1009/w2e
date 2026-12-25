import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, SlideInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { sheetStyles } from '@/styles/components';
import { duration, spacing } from '@/styles/tokens';

import { Heading } from './heading';
import { useReducedMotion } from './use-reduced-motion';

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  // Keeps the sheet open while a request runs, so its result is not missed.
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
};

// Dragging the sheet further down than this closes it.
const closeDistance = 80;
const slideIn = SlideInDown.duration(duration.sheet).reduceMotion(ReduceMotion.Never);

// A panel over the current screen. Its content starts fresh each time it opens.
export function Sheet({ visible, locked = false, onClose, ...panel }: Props) {
  const close = () => { if (!locked) onClose(); };

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={close}>
      <GestureHandlerRootView style={sheetStyles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={close} style={sheetStyles.backdrop} />
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none">
          <Panel locked={locked} onClose={close} {...panel} />
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Panel({ title, subtitle, locked, onClose, children }: Omit<Props, 'visible'>) {
  const { bottom, top } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const dragged = useSharedValue(0);
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: dragged.get() }] }));

  const drag = Gesture.Pan()
    .enabled(!locked)
    .onUpdate(({ translationY }) => { dragged.set(Math.max(0, translationY)); })
    .onEnd(({ translationY }) => {
      if (translationY > closeDistance) scheduleOnRN(onClose);
      else dragged.set(withTiming(0, { duration: duration.sheet }));
    });

  return (
    <Animated.View entering={reducedMotion ? undefined : slideIn}>
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[sheetStyles.sheet, position]}>
        <View style={sheetStyles.underlay} />
        <GestureDetector gesture={drag}>
          <View style={sheetStyles.handle}>
            <View style={sheetStyles.grabber} />
          </View>
        </GestureDetector>
        <ScrollView
          alwaysBounceVertical={false}
          keyboardShouldPersistTaps="handled"
          style={[sheetStyles.scroll, { maxHeight: height - top - spacing.xl * 4 }]}
          contentContainerStyle={[sheetStyles.content, { paddingBottom: Math.max(bottom, spacing.lg) }]}>
          <Heading title={title} subtitle={subtitle} />
          {children}
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}
