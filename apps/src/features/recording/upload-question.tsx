import { useEffect, useState } from 'react';

import { Sheet } from '@/components/sheet';

import { claimUploadQuestion } from './recorder';
import { UploadConsentForm } from './upload-consent-form';
import { useUploadConsent } from './use-upload-consent';

// Asks about uploads after a recording is finished, once and only when the account has no choice yet.
// Without a connection it waits for the next recording.
export function UploadQuestion({ userID }: { userID: string }) {
  const feed = useUploadConsent(userID);
  const [open, setOpen] = useState(false);
  const undecided = feed.consent?.status === 'not_set';

  useEffect(() => {
    if (!undecided) return;
    let current = true;
    claimUploadQuestion(userID)
      .then((first) => { if (current && first) setOpen(true); })
      .catch(() => undefined);
    return () => { current = false; };
  }, [undecided, userID]);

  const close = () => setOpen(false);
  return (
    <Sheet
      visible={open}
      title="Sao lưu các buổi tập sau?"
      subtitle="Buổi tập vừa rồi được lưu trên điện thoại này. Dibo có thể sao lưu các buổi tập từ lần sau. Bạn có thể đổi lựa chọn trong Cá nhân."
      locked={feed.saving}
      onClose={close}>
      <UploadConsentForm feed={feed} onDone={close} />
    </Sheet>
  );
}
