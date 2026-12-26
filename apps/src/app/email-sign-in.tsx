import { Redirect, useRouter } from 'expo-router';

import { authUnavailableReason, offersEmailSignIn } from '@/features/auth/availability';
import { EmailSignInForm } from '@/features/auth/email-sign-in-form';

export default function EmailSignInScreen() {
  const router = useRouter();

  if (authUnavailableReason || !offersEmailSignIn) return <Redirect href="/sign-in" />;

  return <EmailSignInForm onBack={() => router.dismissTo('/sign-in')} />;
}
