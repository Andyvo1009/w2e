import { Image } from 'expo-image';

import { Button } from '@/components/button';
import { controlStyles } from '@/styles/components';

export function GoogleButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return (
    <Button
      variant="outline"
      label="Tiếp tục với Google"
      busy={busy}
      icon={
        <Image
          accessible={false}
          source={require('@/assets/images/google-sign-in.png')}
          style={controlStyles.googleIcon}
          contentFit="contain"
        />
      }
      onPress={onPress}
    />
  );
}
