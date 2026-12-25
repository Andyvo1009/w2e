interface Retention {
  /** Users whose day has ended. */
  eligible: number;
  retained: number;
}

/** Totals only, for customers who signed up in the chosen days. */
export interface Report {
  signups: number;
  consented: number;
  synced: number;
  earners: number;
  redeemers: number;
  d1: Retention;
  d7: Retention;
  accepted_steps: number;
  award_days: number;
  points_awarded: number;
  points_spent: number;
  redemptions: number;
  reward_cost_vnd: number;
  /** Redemptions whose campaign has no cost, which the total leaves out. */
  uncosted_redemptions: number;
}
