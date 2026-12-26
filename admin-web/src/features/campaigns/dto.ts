export type Category = 'coffee' | 'food' | 'lifestyle';

/** Whether users can redeem a campaign now, and if not, why. The API decides. */
export type CampaignStatus = 'off' | 'ended' | 'scheduled' | 'no_codes' | 'live';

/** The parts of a campaign that operators can edit. */
export interface CampaignDetails {
  title: string;
  description: string;
  category: string;
  points_price: number;
  terms: string;
  valid_days: number;
  image_url: string | null;
  /** RFC 3339. The API refuses a campaign without a start. */
  starts_at: string | null;
  ends_at: string | null;
  unit_cost_vnd: number | null;
  limit_per_user: number | null;
  /** Steps to walk from the first day before redeeming, on top of the points. */
  required_steps: number | null;
}

export interface Campaign extends CampaignDetails {
  id: string;
  partner_id: string;
  partner: string;
  active: boolean;
  status: CampaignStatus;
  codes_left: number;
  codes_assigned: number;
}

export interface NewCampaign extends CampaignDetails {
  id: string;
  partner_id: string;
}

export interface CampaignPageDTO {
  campaigns: Campaign[];
  next_page: number | null;
}

export interface ImportResult {
  added: number;
  /** Repeated in the import or already in this campaign. */
  duplicates: number;
  /** Already in another campaign of the same partner. */
  elsewhere: number;
}
