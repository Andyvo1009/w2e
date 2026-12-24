import { isExpoGo, readSampleSteps } from './sample-steps';
import { type StepSourceResult, toReadings } from './step-types';
import { startOfVietnamDay, vietnamDay } from './vietnam-days';

const stepCount = 'HKQuantityTypeIdentifierStepCount';
const permissions = { toRead: [stepCount] } as const;

// Loaded on demand because importing the module fails in Expo Go.
const loadHealthKit = () => import('@kingstinct/react-native-healthkit');

export async function readDailySteps(days: string[], now: Date): Promise<StepSourceResult> {
  if (isExpoGo) return readSampleSteps(days, now);

  const healthKit = await loadHealthKit();
  if (!healthKit.isHealthDataAvailable()) return { status: 'unavailable' };
  // iOS only says whether the dialog was shown. It hides a refusal on purpose, and the
  // queries below then return no data.
  const request = await healthKit.getRequestStatusForAuthorization(permissions);
  if (request !== healthKit.AuthorizationRequestStatus.unnecessary) return { status: 'permission', settings: false };

  const start = startOfVietnamDay(days[days.length - 1]);
  const date = { startDate: start, endDate: now };
  // HealthKit merges steps that an iPhone and an Apple Watch both counted.
  const sumByDay = async (metadata?: { withMetadataKey: string; value: boolean }) => {
    const buckets = await healthKit.queryStatisticsCollectionForQuantity(
      stepCount,
      ['cumulativeSum'],
      start,
      { hour: 24 },
      { unit: 'count', filter: metadata ? { date, metadata } : { date } },
    );
    return new Map(buckets.flatMap(({ startDate, sumQuantity }) =>
      startDate && sumQuantity ? [[vietnamDay(startDate), sumQuantity.quantity] as const] : []));
  };
  const [totals, manual] = await Promise.all([
    sumByDay(),
    sumByDay({ withMetadataKey: 'HKWasUserEntered', value: true }),
  ]);
  return { status: 'ready', source: 'healthkit', label: 'Apple Health', readings: toReadings(days, totals, manual, now) };
}

export async function connectStepSource() {
  if (isExpoGo) return;
  const healthKit = await loadHealthKit();
  await healthKit.requestAuthorization(permissions);
}
