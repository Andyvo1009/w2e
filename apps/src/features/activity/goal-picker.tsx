import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { memo, useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, View } from 'react-native';

import { haptics } from '@/components/haptics';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { goalStyles } from '@/styles/activity';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { describeGoal, goalStep, largestGoal, nextGoal, smallestGoal } from './step-goal';

const numberFormat = new Intl.NumberFormat('vi-VN');
const labelEvery = 5_000;
const marks = Array.from({ length: (largestGoal - smallestGoal) / goalStep + 1 }, (_, index) => smallestGoal + index * goalStep);

const offsetOf = (goal: number) => ((Math.min(goal, largestGoal) - smallestGoal) / goalStep) * size.rulerStep;

type Props = { goal: number; onChange: (goal: number) => void; disabled?: boolean };

export function GoalPicker({ goal, onChange, disabled = false }: Props) {
  const ruler = useRef<ScrollViewInstance>(null);
  // Only the user's own scrolling changes the goal, not the one that follows the buttons.
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);
  const [start] = useState(() => ({ x: offsetOf(goal), y: 0 }));
  const reducedMotion = useReducedMotion();

  function change(next: number) {
    if (next === goal) return;
    haptics.selection();
    onChange(next);
  }

  function move(direction: 1 | -1) {
    const next = nextGoal(goal, direction);
    dragging.current = false;
    ruler.current?.scrollTo({ x: offsetOf(next), animated: !reducedMotion });
    change(next);
  }

  function follow({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dragging.current) return;
    const index = Math.round(nativeEvent.contentOffset.x / size.rulerStep);
    const next = marks[Math.min(marks.length - 1, Math.max(0, index))];
    change(next);
  }

  return (
    <View style={goalStyles.picker}>
      <View>
        <View style={goalStyles.amount}>
          <StepButton icon={{ ios: 'minus', android: 'remove', web: 'remove' }} label="Giảm mục tiêu" disabled={disabled || goal <= smallestGoal} onPress={() => move(-1)} />
          <ThemedText
            accessibilityRole="adjustable"
            accessibilityLabel="Mục tiêu mỗi ngày"
            accessibilityValue={{ text: `${numberFormat.format(goal)} bước` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={({ nativeEvent }) => { if (!disabled) move(nativeEvent.actionName === 'increment' ? 1 : -1); }}
            type="display"
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
            style={[screenStyles.flex, textStyles.center, textStyles.tabular]}>
            {numberFormat.format(goal)}
          </ThemedText>
          <StepButton icon={{ ios: 'plus', android: 'add', web: 'add' }} label="Tăng mục tiêu" disabled={disabled || goal >= largestGoal} onPress={() => move(1)} />
        </View>
        <ThemedText type="small" style={[textStyles.center, textStyles.secondary]}>{describeGoal(goal)}</ThemedText>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        style={goalStyles.ruler}>
        {width > 0 && (
          <ScrollView
            ref={ruler}
            horizontal
            scrollEnabled={!disabled}
            showsHorizontalScrollIndicator={false}
            snapToInterval={size.rulerStep}
            decelerationRate="fast"
            contentOffset={start}
            contentContainerStyle={[goalStyles.marks, { paddingHorizontal: (width - size.rulerStep) / 2 }]}
            onScrollBeginDrag={() => { dragging.current = true; }}
            onScroll={follow}
            scrollEventThrottle={16}>
            <Marks />
          </ScrollView>
        )}
        <View pointerEvents="none" style={goalStyles.pointer} />
      </View>
    </View>
  );
}

const Marks = memo(function Marks() {
  return marks.map((mark) => {
    const major = mark % labelEvery === 0;
    return (
      <View key={mark} style={goalStyles.mark}>
        <View style={[goalStyles.line, major && goalStyles.majorLine]} />
        {major && <ThemedText type="caption" allowFontScaling={false} style={[goalStyles.label, textStyles.secondary]}>{numberFormat.format(mark)}</ThemedText>}
      </View>
    );
  });
});

type StepButtonProps = { icon: SymbolViewProps['name']; label: string; disabled: boolean; onPress: () => void };

function StepButton({ icon, label, disabled, onPress }: StepButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [controlStyles.round, goalStyles.step, (pressed || disabled) && controlStyles.pressed]}>
      <SymbolView name={icon} tintColor={palette.ink} size={size.icon} />
    </Pressable>
  );
}
