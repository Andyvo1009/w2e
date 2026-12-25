import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/app-tabs';
import { Group, Row } from '@/components/group';
import { haptics } from '@/components/haptics';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { connectStepSource } from '@/features/activity/step-source';
import type { AuthUser, SignInProvider } from '@/features/auth/dto';
import { consentLabel, HealthConsentForm } from '@/features/auth/health-consent-form';
import { DeleteAccountForm, GoalForm, NameForm } from '@/features/auth/profile-forms';
import { useAuth } from '@/features/auth/session-context';
import { AddSignInMethod, methodNames, SignInMethodsGroup } from '@/features/auth/sign-in-methods';
import { useHealthConsent } from '@/features/auth/use-health-consent';
import { useSignInMethods } from '@/features/auth/use-sign-in-methods';
import { uploadLabel, UploadSettings } from '@/features/recording/upload-consent-form';
import { useUploadConsent } from '@/features/recording/use-upload-consent';
import { HelpGroup } from '@/features/support/help-group';
import { accountStyles } from '@/styles/account';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

const numberFormat = new Intl.NumberFormat('vi-VN');

type SheetName = 'name' | 'goal' | 'steps' | 'uploads' | 'delete' | SignInProvider;

const providers = Object.keys(methodNames) as SignInProvider[];

export default function AccountScreen() {
  const { session } = useAuth();
  return session ? <Account key={session.user.id} user={session.user} /> : null;
}

function Account({ user }: { user: AuthUser }) {
  const { signOut } = useAuth();
  const router = useRouter();
  // Kept in the route, so Hôm nay can open a sheet here.
  const { sheet } = useLocalSearchParams<{ sheet?: SheetName }>();
  const consent = useHealthConsent();
  const uploads = useUploadConsent(user.id);
  const methods = useSignInMethods();
  const [pending, setPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const paddingBottom = useTabBarSpace();
  const goal = user.daily_step_goal ?? null;
  // The given name comes last in Vietnamese names.
  const initial = (user.full_name.trim().split(/\s+/).at(-1) || user.email).charAt(0).toUpperCase();

  const open = (name: SheetName) => {
    setError('');
    router.setParams({ sheet: name });
  };
  const close = () => router.setParams({ sheet: undefined });
  const form = { user, pending, setPending, onDone: close };

  async function handleSignOut() {
    setSigningOut(true);
    setError('');
    try {
      await signOut();
    } catch {
      haptics.failed();
      setError('Chưa thể đăng xuất. Hãy thử lại.');
    } finally {
      setSigningOut(false);
    }
  }

  function handleConsent(granted: boolean) {
    close();
    // Hôm nay says what is missing when the health app is not connected after this.
    if (granted) connectStepSource().catch(() => undefined);
  }

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[screenStyles.content, { paddingBottom }]}>
        <ThemedText accessibilityRole="header" type="title">Cá nhân</ThemedText>
        <View style={accountStyles.profile}>
          <View accessible={false} style={accountStyles.avatar}>
            <ThemedText type="section" allowFontScaling={false} style={textStyles.onDark}>{initial}</ThemedText>
          </View>
          <View style={screenStyles.flex}>
            {user.full_name !== '' && <ThemedText type="section">{user.full_name}</ThemedText>}
            {user.email !== '' && <ThemedText type="small" style={textStyles.secondary}>{user.email}</ThemedText>}
          </View>
        </View>
        <Group title="Hồ sơ">
          <Row label="Tên hiển thị" value={user.full_name === '' ? 'Chưa đặt' : undefined} disabled={signingOut} onPress={() => open('name')} />
          <Row label="Mục tiêu mỗi ngày" value={goal === null ? 'Chưa đặt' : `${numberFormat.format(goal)} bước`} disabled={signingOut} onPress={() => open('goal')} />
          <Row label="Lịch sử buổi tập" onPress={() => router.push('/activities')} />
        </Group>
        <Group title="Kết nối">
          <Row label="Số bước" detail="Để tính tiến độ và điểm" value={consentLabel(consent)} disabled={signingOut} onPress={() => open('steps')} />
          <Row label="Sao lưu buổi tập" detail="Lưu đường đi vào tài khoản" value={uploadLabel(uploads)} disabled={signingOut} onPress={() => open('uploads')} />
          <Row label="Vị trí" detail="Chỉ lưu khi bạn ghi buổi tập" value="Cài đặt" onPress={() => void Linking.openSettings()} />
        </Group>
        <SignInMethodsGroup feed={methods} disabled={signingOut} onAdd={open} />
        <HelpGroup />
        <Group title="Tài khoản">
          <Row label={signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'} opens={false} disabled={signingOut} onPress={() => void handleSignOut()} />
          <Row label="Xóa tài khoản" opens={false} destructive disabled={signingOut} onPress={() => open('delete')} />
        </Group>
        {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
      </ScrollView>

      <Sheet visible={sheet === 'name'} title="Tên hiển thị" locked={pending} onClose={close}>
        <NameForm {...form} />
      </Sheet>
      <Sheet visible={sheet === 'goal'} title="Mục tiêu mỗi ngày" locked={pending} onClose={close}>
        <GoalForm {...form} />
      </Sheet>
      <Sheet
        visible={sheet === 'steps'}
        title="Bước chân của bạn có giá trị"
        subtitle="Dibo xin phép dùng số bước mỗi ngày của bạn. Bạn có thể rút lại đồng ý bất cứ lúc nào."
        locked={consent.saving}
        onClose={close}>
        <HealthConsentForm feed={consent} onSaved={handleConsent} onClose={close} />
      </Sheet>
      <Sheet
        visible={sheet === 'uploads'}
        title="Sao lưu buổi tập"
        subtitle="Bạn chọn có gửi các buổi tập lên Dibo hay không. Bạn có thể đổi lựa chọn bất cứ lúc nào."
        locked={uploads.saving}
        onClose={close}>
        <UploadSettings feed={uploads} />
      </Sheet>
      {providers.map((provider) => (
        <Sheet
          key={provider}
          visible={sheet === provider}
          title={`Thêm ${methodNames[provider]}`}
          locked={pending}
          onClose={close}>
          <AddSignInMethod provider={provider} feed={methods} pending={pending} setPending={setPending} onDone={close} />
        </Sheet>
      ))}
      <Sheet
        visible={sheet === 'delete'}
        title="Xóa tài khoản?"
        subtitle="Hồ sơ, các buổi tập và lựa chọn chia sẻ dữ liệu của bạn sẽ bị xóa vĩnh viễn. Bạn sẽ đăng xuất trên mọi thiết bị."
        locked={pending}
        onClose={close}>
        <DeleteAccountForm {...form} />
      </Sheet>
    </SafeAreaView>
  );
}
