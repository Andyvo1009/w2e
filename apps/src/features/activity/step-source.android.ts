import { Linking } from 'react-native';

import { isExpoGo, readSampleSteps } from './sample-steps';
import { type StepSourceResult, toReadings } from './step-types';
import { dayLength, startOfVietnamDay, vietnamDay } from './vietnam-days';

const stepsPermission = { accessType: 'read', recordType: 'Steps' } as const;
const storeURL = 'market://details?id=com.google.android.apps.healthdata';

// Loaded on demand because the native module is missing in Expo Go.
const loadHealthConnect = () => import('react-native-health-connect');
type HealthConnect = Awaited<ReturnType<typeof loadHealthConnect>>;

// Android stops showing the dialog after repeated refusals, so later attempts open settings.
let refused = false;

async function canReadSteps(healthConnect: HealthConnect) {
  const granted = await healthConnect.getGrantedPermissions();
  return granted.some(({ accessType, recordType }) => accessType === 'read' && recordType === 'Steps');
}

export async function readDailySteps(days: string[], now: Date): Promise<StepSourceResult> {
  if (isExpoGo) return readSampleSteps(days, now);

  const healthConnect = await loadHealthConnect();
  const sdk = await healthConnect.getSdkStatus();
  if (sdk === healthConnect.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return { status: 'install' };
  if (sdk !== healthConnect.SdkAvailabilityStatus.SDK_AVAILABLE || !await healthConnect.initialize()) return { status: 'unavailable' };
  if (!await canReadSteps(healthConnect)) return { status: 'permission', settings: refused };
  refused = false;

  const start = startOfVietnamDay(days[days.length - 1]);
  const timeRangeFilter = { operator: 'between', startTime: start.toISOString(), endTime: now.toISOString() } as const;
  // Health Connect merges steps that several apps recorded for the same time.
  const [buckets, manual] = await Promise.all([
    healthConnect.aggregateGroupByDuration({
      recordType: 'Steps',
      timeRangeFilter,
      timeRangeSlicer: { duration: 'MILLIS', length: dayLength },
    }),
    readManualSteps(healthConnect, timeRangeFilter),
  ]);
  // A day without any app behind it has no data, which is different from 0 steps.
  const totals = new Map(buckets.flatMap(({ startTime, result }) =>
    result.dataOrigins.length > 0 ? [[vietnamDay(new Date(startTime)), result.COUNT_TOTAL] as const] : []));
  return { status: 'ready', source: 'health_connect', label: 'Health Connect', readings: toReadings(days, totals, manual, now) };
}

// Totals do not say how steps were recorded, so this adds up the manual records.
async function readManualSteps(
  healthConnect: HealthConnect,
  timeRangeFilter: { operator: 'between'; startTime: string; endTime: string },
) {
  const manual = new Map<string, number>();
  let pageToken: string | undefined;
  do {
    const page = await healthConnect.readRecords('Steps', { timeRangeFilter, pageSize: 1000, pageToken });
    for (const { startTime, count, metadata } of page.records) {
      if (metadata?.recordingMethod !== healthConnect.RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY) continue;
      const day = vietnamDay(new Date(startTime));
      manual.set(day, (manual.get(day) ?? 0) + count);
    }
    pageToken = page.pageToken || undefined;
  } while (pageToken);
  return manual;
}

export async function connectStepSource() {
  if (isExpoGo) return;
  const healthConnect = await loadHealthConnect();
  const sdk = await healthConnect.getSdkStatus();
  if (sdk !== healthConnect.SdkAvailabilityStatus.SDK_AVAILABLE) {
    await Linking.openURL(storeURL);
    return;
  }
  await healthConnect.initialize();
  if (refused) {
    healthConnect.openHealthConnectSettings();
    return;
  }
  await healthConnect.requestPermission([stepsPermission]);
  refused = !await canReadSteps(healthConnect);
}
