import type { FormEvent } from 'react';
import { useSearchParams } from 'wouter';

import { ApiError, errorText } from '../../api/client';
import icon from '../../assets/dibo-icon.svg';
import { ErrorText, Notice, useTitle } from '../../components/ui';
import { leaveTo } from '../../navigation';
import { useLogin, useLoginOptions } from './api';
import { GoogleButton } from './google-button';

const NO_ACCESS = 'Tài khoản này không có quyền vận hành.';

/** The messages an address can show, so a link cannot bring its own text. */
const notices: Record<string, string> = {
  expired: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
  forbidden: NO_ACCESS,
  failed: 'Không đăng nhập được. Hãy thử lại.',
};

export function LoginPage() {
  useTitle('Đăng nhập');
  const [params] = useSearchParams();
  const options = useLoginOptions();
  const login = useLogin();
  const clientID = options.data?.google_client_id;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    login.mutate(
      { email: String(form.get('email')), password: String(form.get('password')) },
      { onSuccess: () => leaveTo('/admin/campaigns') },
    );
  };

  return (
    <main className="login">
      <img src={icon} alt="" width="56" height="56" />
      <h1>Trang vận hành</h1>
      <p className="muted">Chỉ dành cho nhân viên vận hành Dibo.</p>
      <Notice>{login.isIdle ? notices[params.get('notice') ?? ''] : null}</Notice>
      <ErrorText>{login.isError ? loginError(login.error) : null}</ErrorText>
      {clientID ? (
        <>
          <GoogleButton clientID={clientID} />
          <p className="muted">Hoặc dùng email và mật khẩu:</p>
        </>
      ) : null}
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
        <label htmlFor="password">Mật khẩu</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        <button disabled={login.isPending || login.isSuccess}>{login.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </main>
  );
}

function loginError(error: unknown): string {
  switch (error instanceof ApiError ? error.code : '') {
    case 'invalid_credentials':
      return 'Email hoặc mật khẩu không đúng.';
    case 'forbidden':
      return NO_ACCESS;
    case 'retry_later':
      return 'Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.';
    case 'password_unavailable':
      return 'Hệ thống đang bận. Hãy thử lại sau ít giây.';
    default:
      return errorText(error);
  }
}
