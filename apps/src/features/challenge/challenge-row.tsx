import { useRouter } from 'expo-router';

import { Row } from '@/components/group';

import type { Challenge } from './dto';
import { formatDay } from './format';
import type { ChallengeState } from './use-challenge';

export function ChallengeRow({ state }: { state: ChallengeState }) {
  const router = useRouter();
  const challenge = state.status === 'ready' ? state.data.challenge : null;
  return (
    <Row
      label="Thử thách"
      detail={challenge?.title}
      value={challenge ? summary(challenge) : undefined}
      onPress={() => router.push('/challenge')}
    />
  );
}

function summary({ status, reached, steps, target_steps: target, first_day: firstDay }: Challenge) {
  if (status === 'upcoming') return `Từ ${formatDay(firstDay)}`;
  if (reached) return 'Đã đạt';
  return status === 'finished' ? 'Đã kết thúc' : `${Math.floor((steps / target) * 100)}%`;
}
