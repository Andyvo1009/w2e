export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  daily_step_goal?: number | null;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

export type GoogleSignInRequest = {
  id_token: string;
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
