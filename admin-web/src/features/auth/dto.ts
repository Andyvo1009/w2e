export interface Operator {
  id: string;
  email: string;
  role: string;
}

export interface LoginOptions {
  /** null when Google sign-in is off. */
  google_client_id: string | null;
}

export interface Credentials {
  email: string;
  password: string;
}
