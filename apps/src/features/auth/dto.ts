export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  daily_step_goal?: number | null;
  // Null until the first-time setup is done. Missing in profiles saved by earlier app versions.
  onboarded_at?: string | null;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

// Kept in secure storage, so the app can open as this user without a connection.
export type SavedSession = {
  refreshToken: string;
  // Null when an earlier app version saved the session.
  user: AuthUser | null;
};

export type GoogleSignInRequest = {
  id_token: string;
};

export type AppleSignInRequest = {
  identity_token: string;
  authorization_code: string;
  // The random value whose SHA-256 was given to Apple.
  nonce: string;
  // Apple shares the name only the first time.
  full_name: string;
};

export type PasswordSignInRequest = {
  email: string;
  password: string;
};

export type PasswordCodeRequest = {
  email: string;
};

export type PasswordResetRequest = {
  email: string;
  code: string;
  password: string;
};

export type SignInProvider = 'google' | 'apple' | 'email';

export type SignInMethods = {
  linked: { provider: SignInProvider; email: string }[];
  // Offered by the API and not used by this account yet.
  available: SignInProvider[];
  // Adding a method needs a sign-in within the last 15 minutes.
  recent_sign_in: boolean;
};

export type LinkEmailRequest = {
  email: string;
  code: string;
  password: string;
};

export type RefreshTokenRequest = {
  refresh_token: string;
};

export type ProfileUpdate = {
  full_name: string;
  daily_step_goal: number | null;
};

// The user's choice about one use of their data.
export type Consent = {
  status: 'not_set' | 'granted' | 'denied' | 'revoked';
  policy_version: number | null;
  updated_at: string | null;
};

export type ConsentUpdate = {
  granted: boolean;
  // Sent only when granting.
  policy_version?: number;
};
