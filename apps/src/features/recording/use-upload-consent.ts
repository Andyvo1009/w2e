import { useMemo } from 'react';

import { useConsent } from '@/features/auth/use-consent';

import { allowsUpload, fetchUploadConsent, saveUploadConsent } from './api';
import { decideUploads } from './recorder';
import { requestSync } from './recording-changes';

export type UploadConsentFeed = ReturnType<typeof useUploadConsent>;

// The user's choice about uploading finished recordings.
export function useUploadConsent(userID: string) {
  const feed = useConsent(useMemo(() => ({
    fetch: fetchUploadConsent,
    save: async (granted: boolean) => {
      // Only recordings finished after agreeing are sent, so the ones waiting now stay on the phone.
      if (granted) await decideUploads(userID, null);
      const saved = await saveUploadConsent(granted);
      requestSync();
      return saved;
    },
    loadError: 'Chưa thể tải lựa chọn sao lưu. Hãy kiểm tra kết nối rồi thử lại.',
  }), [userID]));
  return { ...feed, uploading: feed.consent !== null && allowsUpload(feed.consent) };
}
