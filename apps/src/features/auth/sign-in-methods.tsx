import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button, TextAction } from '@/components/button';
import { Group, Row } from '@/components/group';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { linkApple, linkEmail, linkGoogle, requestLinkCode } from './api';
import { getAppleCredential, loadAppleSignIn } from './apple';
import { AppleButton } from './apple-button';
import type { SignInMethods, SignInProvider } from './dto';
import { CodeField, EmailField, isValidPassword, PasswordField, passwordRule } from './email-fields';
import { clearGoogleSignIn, getGoogleIDToken, googleUnavailableReason } from './google';
import { GoogleButton } from './google-button';
import { useAuth } from './session-context';
import type { SignInMethodsFeed } from './use-sign-in-methods';

export const methodNames: Record<SignInProvider, string> = { google: 'Google', apple: 'Apple', email: 'email' };
const rowLabels: Record<SignInProvider, string> = { ...methodNames, email: 'Email' };

type GroupProps = {
  feed: SignInMethodsFeed;
  disabled: boolean;
  onAdd: (provider: SignInProvider) => void;
};

// The account's sign-in methods, and the ones it can still add on this phone.
export function SignInMethodsGroup({ feed: { methods, failed, reload }, disabled, onAdd }: GroupProps) {
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    let current = true;
    loadAppleSignIn().then((apple) => { if (current) setAppleAvailable(apple !== null); }, () => undefined);
    return () => { current = false; };
  }, []);

  if (methods === null) {
    return (
      <Group title="Cách đăng nhập">
        {failed
          ? <Row label="Chưa tải được" detail="Kiểm tra kết nối rồi chạm để thử lại." opens={false} disabled={disabled} onPress={reload} />
          : <Row label="Đang tải…" />}
      </Group>
    );
  }
  return (
    <Group title="Cách đăng nhập">
      {methods.linked.map(({ provider, email }) => (
        <Row key={provider} label={rowLabels[provider]} detail={email || undefined} value="Đang dùng" />
      ))}
      {methods.available.filter((provider) => provider !== 'apple' || appleAvailable).map((provider) => (
        provider === 'google' && googleUnavailableReason
          ? <Row key={provider} label={rowLabels[provider]} detail={googleUnavailableReason} />
          : <Row key={provider} label={rowLabels[provider]} value="Thêm" disabled={disabled} onPress={() => onAdd(provider)} />
      ))}
    </Group>
  );
}

function errorText(err: unknown, provider: SignInProvider) {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'invalid_code': return 'Mã xác nhận không đúng hoặc đã hết hạn.';
      case 'invalid_email': return 'Hãy nhập đúng địa chỉ email.';
      case 'invalid_password': return passwordRule;
      case 'invalid_identity': return `Chưa xác nhận được tài khoản ${methodNames[provider]} này. Hãy thử lại.`;
      case 'method_already_linked': return `Tài khoản Dibo của bạn đã có một ${methodNames[provider]} khác.`;
      case 'retry_later': return 'Hãy chờ một phút rồi thử lại.';
      case 'email_unavailable': return 'Chưa gửi được mã. Hãy thử lại sau.';
      case 'apple_unavailable': return 'Apple chưa phản hồi. Hãy thử lại sau.';
    }
    if (err.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (err.status === 404) return 'Máy chủ chưa bật cách đăng nhập này.';
    if (err.status >= 500) return 'Chưa thể tiếp tục. Hãy thử lại sau.';
  }
  return 'Chưa thể tiếp tục. Hãy kiểm tra kết nối rồi thử lại.';
}

async function addGoogle() {
  const token = await getGoogleIDToken();
  if (!token) return null;
  try {
    return await linkGoogle(token);
  } catch (error) {
    // Lets the user choose another Google account next time.
    await clearGoogleSignIn().catch(() => undefined);
    throw error;
  }
}

async function addApple() {
  const credential = await getAppleCredential();
  return credential && linkApple(credential);
}

type FormProps = {
  provider: SignInProvider;
  feed: SignInMethodsFeed;
  // Lets the sheet stay open during a request.
  pending: boolean;
  setPending: (pending: boolean) => void;
  onDone: () => void;
};

export function AddSignInMethod({ provider, feed, pending, setPending, onDone }: FormProps) {
  const [blocked, setBlocked] = useState<'taken' | 'signInAgain' | null>(feed.methods?.recent_sign_in === false ? 'signInAgain' : null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Returns whether `action` succeeded. Its error is shown here.
  async function run(action: () => Promise<void>) {
    if (pending) return false;
    setPending(true);
    setError('');
    setNotice('');
    try {
      await action();
      return true;
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      if (code === 'identity_taken') setBlocked('taken');
      else if (code === 'recent_sign_in_required') setBlocked('signInAgain');
      else setError(errorText(err, provider));
      return false;
    } finally {
      setPending(false);
    }
  }

  const add = (request: () => Promise<SignInMethods | null>) => run(async () => {
    if (await feed.add(provider, request)) onDone();
    else setNotice('Bạn đã hủy. Tài khoản chưa có gì thay đổi.');
  });

  if (blocked) {
    return <Blocked reason={blocked} provider={provider} pending={pending} setPending={setPending} onDone={onDone} />;
  }
  return (
    <>
      <ThemedText style={textStyles.secondary}>
        Sau khi thêm, bạn đăng nhập bằng cách nào cũng vào đúng tài khoản này, với cùng điểm và voucher.
      </ThemedText>
      {provider === 'google' && <GoogleButton busy={pending} onPress={() => void add(addGoogle)} />}
      {provider === 'apple' && <AppleButton disabled={pending} onPress={() => void add(addApple)} />}
      {provider === 'email' && (
        <EmailForm
          pending={pending}
          onEdit={() => { setError(''); setNotice(''); }}
          onRequestCode={(email) => run(() => requestLinkCode(email))}
          onResent={() => setNotice('Đã gửi mã mới.')}
          onSubmit={(email, code, password) => void add(() => linkEmail({ email, code, password }))}
        />
      )}
      {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
      {notice !== '' && <ThemedText accessibilityLiveRegion="polite" type="small">{notice}</ThemedText>}
    </>
  );
}

type EmailFormProps = {
  pending: boolean;
  onEdit: () => void;
  onRequestCode: (email: string) => Promise<boolean>;
  onResent: () => void;
  onSubmit: (email: string, code: string, password: string) => void;
};

function EmailForm({ pending, onEdit, onRequestCode, onResent, onSubmit }: EmailFormProps) {
  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const address = email.trim();
  const ready = codeSent ? code.length === 8 && isValidPassword(password) : address !== '';

  async function requestCode() {
    if (!await onRequestCode(address)) return;
    setCode('');
    if (codeSent) onResent();
    setCodeSent(true);
  }

  function submit() {
    if (!ready || pending) return;
    if (codeSent) onSubmit(address, code, password);
    else void requestCode();
  }

  function changeEmail() {
    onEdit();
    setCodeSent(false);
    setCode('');
    setPassword('');
  }

  return (
    <>
      <ThemedText type="small" style={textStyles.secondary}>
        {codeSent
          ? `Mã xác nhận đã được gửi đến ${address}. Nhập mã và đặt mật khẩu để đăng nhập bằng email này.`
          : 'Dibo gửi mã đến email để xác nhận email là của bạn.'}
      </ThemedText>
      {codeSent ? (
        <Group>
          <CodeField editable={!pending} value={code} onChangeText={(value) => { setCode(value); onEdit(); }} />
          <PasswordField creating editable={!pending} value={password} onChangeText={(value) => { setPassword(value); onEdit(); }} onSubmitEditing={submit} />
        </Group>
      ) : (
        <Group>
          <EmailField editable={!pending} value={email} onChangeText={(value) => { setEmail(value); onEdit(); }} onSubmitEditing={submit} />
        </Group>
      )}
      {codeSent && <ThemedText type="small" style={textStyles.secondary}>{passwordRule}</ThemedText>}
      <Button label={pending ? 'Đang xử lý…' : codeSent ? 'Thêm email' : 'Gửi mã xác nhận'} busy={pending} disabled={!ready} onPress={submit} />
      {codeSent && (
        <View style={screenStyles.spread}>
          <TextAction label="Gửi lại mã" disabled={pending} onPress={() => void requestCode()} />
          <TextAction label="Dùng email khác" disabled={pending} onPress={changeEmail} />
        </View>
      )}
    </>
  );
}

type BlockedProps = Omit<FormProps, 'feed'> & { reason: 'taken' | 'signInAgain' };

// Explains why the method cannot be added now, and what the user can do.
function Blocked({ reason, provider, pending, setPending, onDone }: BlockedProps) {
  const { signOut } = useAuth();
  const [error, setError] = useState('');
  const taken = reason === 'taken';
  const name = methodNames[provider];

  async function leave() {
    setPending(true);
    setError('');
    try {
      await signOut();
    } catch {
      setError('Chưa thể đăng xuất. Hãy thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <View accessible accessibilityRole="alert" style={screenStyles.tight}>
        <ThemedText type="headline">{taken ? `${provider === 'email' ? 'Email' : `Tài khoản ${name}`} này đã có tài khoản Dibo riêng` : 'Hãy đăng nhập lại trước'}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>
          {taken
            ? `Dibo không thể gộp hai tài khoản, và điểm cùng voucher không chuyển được giữa hai tài khoản. Bạn có thể tiếp tục dùng tài khoản này, hoặc đăng xuất rồi đăng nhập bằng ${name} để dùng tài khoản kia.`
            : 'Để bảo vệ tài khoản, bạn chỉ thêm được cách đăng nhập trong 15 phút sau khi đăng nhập. Hãy đăng xuất, đăng nhập lại bằng cách bạn đang dùng, rồi mở lại mục này.'}
        </ThemedText>
      </View>
      {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
      <View style={screenStyles.tight}>
        {taken
          ? <Button label="Tiếp tục dùng tài khoản này" disabled={pending} onPress={onDone} />
          : <Button label={pending ? 'Đang đăng xuất…' : 'Đăng xuất để đăng nhập lại'} busy={pending} onPress={() => void leave()} />}
        {taken
          ? <Button variant="plain" label={pending ? 'Đang đăng xuất…' : 'Đăng xuất để dùng tài khoản kia'} busy={pending} onPress={() => void leave()} />
          : <Button variant="plain" label="Để sau" disabled={pending} onPress={onDone} />}
      </View>
    </>
  );
}
