export interface Account {
  id: string;
  email: string;
  full_name: string;
  role: string;
  created_at: string;
}

export interface UserSearch {
  users: Account[];
  /** The most users one search returns. */
  limit: number;
}

export interface EarningChange {
  suspended: boolean;
  note: string;
  operator_id: string;
  created_at: string;
}

export type Decision = 'cleared' | 'confirmed';

export interface Flag {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  rule: string;
  steps: number;
  review: { decision: Decision; note: string; created_at: string } | null;
  /** Only for a GPS rule: the recording behind the flag, and what the rule measured. */
  recording_id?: string;
  measured?: number;
}

export interface Transaction {
  id: string;
  amount: number;
  reason: string;
  reference: string;
  balance_after: number;
  created_at: string;
}

export interface Redemption {
  id: string;
  campaign_id: string;
  title: string;
  partner: string;
  code: string;
  points_price: number;
  redeemed_at: string;
  expires_at: string;
  expired: boolean;
}

export interface GPSEvidence {
  limits: { walk_speed_mps: number; run_speed_mps: number; rejected_share: number; meters_per_step: number };
  recordings: {
    id: string;
    kind: string;
    started_at: string;
    distance_meters: number;
    moving_seconds: number;
    speed_mps: number | null;
    too_fast: boolean;
    rejected_share: number | null;
    too_many_errors: boolean;
  }[];
  more_recordings: boolean;
  days: {
    /** YYYY-MM-DD */
    date: string;
    distance_meters: number;
    /** null when the phone synced none that day. */
    steps: number | null;
    meters_per_step: number | null;
    too_far: boolean;
  }[];
}

export interface User extends Account {
  balance: number;
  earning: {
    suspended: boolean;
    /** What restoring a suspended account credits. */
    held_points: number;
    /** Points that wait for a decision on their day. */
    under_review_points: number;
    changes: EarningChange[];
  };
  flags: Flag[];
  transactions: Transaction[];
  more_transactions: boolean;
  redemptions: Redemption[];
  more_redemptions: boolean;
  gps: GPSEvidence | null;
}
