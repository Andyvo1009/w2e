import type { ReactNode } from 'react';

import { Loading } from '@/components/loading';
import { Message } from '@/components/message';

import type { Recording } from './types';
import { useActivities } from './use-activities';

type SavedActivityProps = { userID: string; id: string; children: (activity: Recording) => ReactNode };

// Finds one of the user's finished recordings, and says so when it is not on this phone.
export function SavedActivity({ userID, id, children }: SavedActivityProps) {
  const { state, reload } = useActivities(userID);

  if (state.status === 'loading') return <Loading label="Đang tải buổi tập" />;
  if (state.status === 'error') return <Failed onRetry={reload} />;
  const activity = state.activities.find((candidate) => candidate.id === id);
  if (!activity) return <Message alert title="Không tìm thấy buổi tập này trên điện thoại." />;
  return children(activity);
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  return <Message alert title="Chưa thể mở buổi tập trên điện thoại này." action="Thử lại" onPress={onRetry} />;
}
