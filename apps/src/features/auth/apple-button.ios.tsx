import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { controlStyles } from '@/styles/components';
import { radius } from '@/styles/tokens';

import { type AppleModule, loadAppleSignIn } from './apple';
import type { AppleButtonProps } from './apple-button';

// Apple's own button, which follows its design rules and the phone's language. Shows nothing
// when this build or device cannot use it.
export function AppleButton({ disabled, onPress }: AppleButtonProps) {
  const [apple, setApple] = useState<AppleModule | null>(null);

  useEffect(() => {
    let current = true;
    loadAppleSignIn().then((loaded) => { if (current) setApple(loaded); }, () => undefined);
    return () => { current = false; };
  }, []);

  if (!apple) return null;
  return (
    // The native button has no disabled state.
    <View pointerEvents={disabled ? 'none' : 'auto'} accessibilityElementsHidden={disabled} style={disabled && controlStyles.pressed}>
      <apple.AppleAuthenticationButton
        buttonType={apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={apple.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={radius.pill}
        onPress={onPress}
        style={controlStyles.appleButton}
      />
    </View>
  );
}
