import type { ReactNode } from 'react';

import { Loading } from '@/components/loading';
import { Message } from '@/components/message';

import type { Recording } from './types';
import { useActivity } from './use-activity';

type SavedActivityProps = { userID: string; id: string; children: (activity: Recording) => ReactNode };

// Finds one of the user's finished recordings, and says so when it does not exist.
export function SavedActivity({ userID, id, children }: SavedActivityProps) {
  const { state, reload } = useActivity(userID, id);

  if (state.status === 'loading') return <Loading label="Đang tải buổi tập" />;
  if (state.status === 'missing') return <Message alert title="Không tìm thấy buổi tập này." />;
  if (state.status === 'ready') return children(state.activity);
  if (state.source === 'phone') return <Failed onRetry={reload} />;
  return (
    <Message
      alert
      title="Chưa thể tải buổi tập này."
      body="Buổi tập được lưu trên Dibo, không có trên điện thoại này. Hãy kiểm tra kết nối rồi thử lại."
      action="Thử lại"
      onPress={reload}
    />
  );
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  return <Message alert title="Chưa thể mở buổi tập trên điện thoại này." action="Thử lại" onPress={onRetry} />;
}
