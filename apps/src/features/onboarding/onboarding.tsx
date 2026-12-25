import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { TextAction } from '@/components/button';
import { haptics } from '@/components/haptics';
import { Heading } from '@/components/heading';
import { ProgressBar } from '@/components/progress-bar';
import { ThemedText } from '@/components/themed-text';
import { connectStepSource } from '@/features/activity/step-source';
import type { AuthUser } from '@/features/auth/dto';
import { HealthConsentForm } from '@/features/auth/health-consent-form';
import { GoalForm, NameForm } from '@/features/auth/profile-forms';
import { useAuth } from '@/features/auth/session-context';
import { useHealthConsent } from '@/features/auth/use-health-consent';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { RewardStep } from './reward-step';

const steps = [
  { title: 'Dibo gọi bạn là gì?', subtitle: 'Tên này hiện trên Hôm nay và trong hồ sơ của bạn.' },
  { title: 'Mục tiêu mỗi ngày', subtitle: 'Chọn số bước bạn muốn đi mỗi ngày. Bạn có thể đổi trong Cá nhân.' },
  { title: 'Bước chân của bạn có giá trị', subtitle: 'Dibo xin phép dùng số bước mỗi ngày của bạn. Bạn có thể rút lại đồng ý bất cứ lúc nào.' },
  { title: 'Chọn ưu đãi đầu tiên', subtitle: 'Hôm nay sẽ cho biết bạn còn thiếu bao nhiêu điểm. Bạn chưa đổi điểm ở bước này.' },
];

// The first-time setup. Each step saves its own answer, so going back or stopping loses nothing.
export function Onboarding({ user }: { user: AuthUser }) {
  const { signOut } = useAuth();
  const consent = useHealthConsent();
  const [step, setStep] = useState(0);
  const [reward, setReward] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const locked = pending || consent.saving;

  const back = () => setStep(step - 1);
  const next = () => setStep(step + 1);

  // Android's back button goes to the previous step instead of leaving the app.
  useEffect(() => {
    if (step === 0) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!locked) setStep(step - 1);
      return true;
    });
    return () => subscription.remove();
  }, [step, locked]);

  async function handleSignOut() {
    setPending(true);
    setError('');
    try {
      await signOut();
    } catch {
      haptics.failed();
      setError('Chưa thể đăng xuất. Hãy thử lại.');
    } finally {
      setPending(false);
    }
  }

  function handleConsent(granted: boolean) {
    next();
    // Hôm nay says what is missing when the health app is not connected after this.
    if (granted) connectStepSource().catch(() => undefined);
  }

  const header = (
    <>
      {step > 0 && <BackButton disabled={locked} onPress={back} />}
      <View style={screenStyles.spaced}>
        <ThemedText type="caption" style={textStyles.secondary}>{`Phần ${step + 1}/${steps.length}`}</ThemedText>
        <ProgressBar label="Tiến độ thiết lập" value={step + 1} total={steps.length} />
      </View>
      <Heading {...steps[step]} />
    </>
  );
  const form = { user, pending, setPending, onDone: next };

  if (step === steps.length - 1) {
    return <RewardStep userID={user.id} header={header} selected={reward} onSelect={setReward} pending={pending} setPending={setPending} />;
  }
  return (
    <SafeAreaView style={screenStyles.screen}>
      <ScrollView key={step} contentContainerStyle={screenStyles.content} keyboardShouldPersistTaps="handled">
        {header}
        {step === 0 && (
          <>
            <NameForm required {...form} />
            {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
            <TextAction label="Đăng xuất" disabled={pending} onPress={() => void handleSignOut()} />
          </>
        )}
        {step === 1 && <GoalForm {...form} />}
        {step === 2 && <HealthConsentForm canPostpone feed={consent} onSaved={handleConsent} onClose={next} />}
      </ScrollView>
    </SafeAreaView>
  );
}
