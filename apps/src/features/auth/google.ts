export const googleUnavailableReason = 'Đăng nhập Google có trên ứng dụng iOS và Android.';

export async function getGoogleIDToken(): Promise<string | null> {
  throw new Error(googleUnavailableReason);
}

export async function clearGoogleSignIn() {}
