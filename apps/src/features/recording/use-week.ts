import { useEffect, useState } from 'react';

import { vietnamDay } from '@/features/activity/vietnam-days';

import type { Recording } from './types';
import { loadTrack } from './use-track';
import { currentWeek } from './week';

export type Week = { todayIndex: number; meters: number[]; count: number; recordedMs: number };

// Adds up this week's recordings per day. Null until the distances are known, or when they cannot be read.
export function useWeek(activities: Recording[] | null) {
  const [week, setWeek] = useState<Week | null>(null);

  useEffect(() => {
    if (!activities) return;
    let current = true;
    const load = async () => {
      const { days, todayIndex } = currentWeek(new Date());
      const recent = activities.filter(({ startedAt }) => days.includes(vietnamDay(new Date(startedAt))));
      const meters = days.map(() => 0);
      let recordedMs = 0;
      for (const activity of recent) {
        const track = await loadTrack(activity);
        if (!current) return;
        meters[days.indexOf(vietnamDay(new Date(activity.startedAt)))] += track.meters;
        recordedMs += activity.recordedMs;
      }
      setWeek({ todayIndex, meters, count: recent.length, recordedMs });
    };
    load().catch(() => { if (current) setWeek(null); });
    return () => { current = false; };
  }, [activities]);

  return week;
}
