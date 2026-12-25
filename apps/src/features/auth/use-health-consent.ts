import { allowsStepSharing, fetchHealthConsent, saveHealthConsent } from './api';
import { useConsent } from './use-consent';

const stepSharing = {
  fetch: fetchHealthConsent,
  save: saveHealthConsent,
  loadError: 'Chưa thể tải lựa chọn chia sẻ. Hãy kiểm tra kết nối rồi thử lại.',
};

export type HealthConsentFeed = ReturnType<typeof useHealthConsent>;

// The user's choice about sharing steps.
export function useHealthConsent() {
  const feed = useConsent(stepSharing);
  return { ...feed, sharing: feed.consent !== null && allowsStepSharing(feed.consent) };
}
