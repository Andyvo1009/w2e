import { forgetToday } from '@/features/activity/today-store';

import { allowsStepSharing, fetchHealthConsent, saveHealthConsent } from './api';
import { notifyStepSharingStopped } from './step-sharing-changes';
import { useConsent } from './use-consent';

const stepSharing = {
  fetch: fetchHealthConsent,
  save: async (granted: boolean) => {
    const consent = await saveHealthConsent(granted);
    if (!allowsStepSharing(consent)) {
      forgetToday();
      notifyStepSharingStopped();
    }
    return consent;
  },
  loadError: 'Chưa thể tải lựa chọn chia sẻ. Hãy kiểm tra kết nối rồi thử lại.',
};

export type HealthConsentFeed = ReturnType<typeof useHealthConsent>;

// The user's choice about sharing steps.
export function useHealthConsent() {
  const feed = useConsent(stepSharing);
  return { ...feed, sharing: feed.consent !== null && allowsStepSharing(feed.consent) };
}
