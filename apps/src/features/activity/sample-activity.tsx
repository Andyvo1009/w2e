import { createContext, type PropsWithChildren, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';

import { dashboardStyles } from './styles';
import type { DailyActivityFeed, DailyActivityState } from './use-daily-activity';

// Development only. Replace this file when step sync and the wallet API are available.
const scenarios = {
  ready: 'Bình thường',
  empty: 'Chưa có bước',
  loading: 'Đang tải',
  permission: 'Chưa cấp quyền',
  error: 'Lỗi',
  stale: 'Mất mạng',
} as const;

type Scenario = keyof typeof scenarios;

const refreshDelay = 1000;

function sampleState(scenario: Scenario): DailyActivityState {
  switch (scenario) {
    case 'loading':
    case 'permission':
    case 'error':
      return { status: scenario };
    case 'empty':
      return { status: 'ready', stale: false, activity: { steps: 0, pointsEarned: 0, balance: 1250, syncedAt: new Date() } };
    default:
      return {
        status: 'ready',
        stale: scenario === 'stale',
        activity: { steps: 4286, pointsEarned: 40, balance: 1290, syncedAt: new Date() },
      };
  }
}

type SampleFeed = DailyActivityFeed & { scenario: Scenario; choose: (scenario: Scenario) => void };

const SampleContext = createContext<SampleFeed | null>(null);

export function SampleActivityProvider({ children }: PropsWithChildren) {
  const [scenario, setScenario] = useState<Scenario>('ready');
  const [state, setState] = useState<DailyActivityState>(() => sampleState('ready'));
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function stopTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function choose(next: Scenario) {
    stopTimer();
    setRefreshing(false);
    setScenario(next);
    setState(sampleState(next));
  }

  function refresh() {
    if (timer.current) return;
    setRefreshing(true);
    timer.current = setTimeout(() => choose(scenario === 'empty' ? 'empty' : 'ready'), refreshDelay);
  }

  return (
    <SampleContext.Provider value={{ state, refreshing, refresh, connect: () => choose('ready'), scenario, choose }}>
      {children}
    </SampleContext.Provider>
  );
}

function useSampleFeed() {
  const feed = useContext(SampleContext);
  if (!feed) throw new Error('Sample activity requires SampleActivityProvider');
  return feed;
}

export function useSampleActivity(): DailyActivityFeed {
  return useSampleFeed();
}

export function SampleActivityPicker() {
  const { scenario, choose } = useSampleFeed();

  return (
    <View style={dashboardStyles.sample}>
      <ThemedText type="caption" style={textStyles.secondary}>
        Dữ liệu mẫu, chỉ có trong bản phát triển
      </ThemedText>
      <View style={dashboardStyles.chips}>
        {(Object.keys(scenarios) as Scenario[]).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === scenario }}
            onPress={() => choose(key)}
            style={({ pressed }) => [
              dashboardStyles.chip,
              key === scenario ? controlStyles.primary : controlStyles.secondary,
              pressed && controlStyles.pressed,
            ]}>
            <ThemedText type="caption">{scenarios[key]}</ThemedText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
