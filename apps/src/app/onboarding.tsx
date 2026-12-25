import { useAuth } from '@/features/auth/session-context';
import { Onboarding } from '@/features/onboarding/onboarding';

export default function OnboardingScreen() {
  const { session } = useAuth();
  return session ? <Onboarding key={session.user.id} user={session.user} /> : null;
}
