import { Linking } from 'react-native';

import { connectStepSource, readDailySteps } from '../step-source.android';

// Stands in for Health Connect on an Android phone.
const mockHealthConnect = {
  SdkAvailabilityStatus: { SDK_UNAVAILABLE: 1, SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2, SDK_AVAILABLE: 3 },
  RecordingMethod: { RECORDING_METHOD_MANUAL_ENTRY: 3 },
  getSdkStatus: jest.fn(),
  initialize: jest.fn(),
  getGrantedPermissions: jest.fn(),
  requestPermission: jest.fn(),
  openHealthConnectSettings: jest.fn(),
  aggregateGroupByDuration: jest.fn(),
  readRecords: jest.fn(),
};
jest.mock('react-native-health-connect', () => mockHealthConnect);

const now = new Date('2026-12-23T03:00:00Z');
const days = ['2026-12-23', '2026-12-22', '2026-12-21'];
const stepsAllowed = [{ accessType: 'read', recordType: 'Steps' }];

beforeEach(() => {
  mockHealthConnect.getSdkStatus.mockResolvedValue(3);
  mockHealthConnect.initialize.mockResolvedValue(true);
  mockHealthConnect.getGrantedPermissions.mockResolvedValue(stepsAllowed);
});

afterEach(() => jest.clearAllMocks());

test('reads each day with its manual part, and leaves out days without data', async () => {
  mockHealthConnect.aggregateGroupByDuration.mockResolvedValue([
    { startTime: '2026-12-20T17:00:00Z', result: { COUNT_TOTAL: 0, dataOrigins: [] } },
    { startTime: '2026-12-21T17:00:00Z', result: { COUNT_TOTAL: 0, dataOrigins: ['fit'] } },
    { startTime: '2026-12-22T17:00:00Z', result: { COUNT_TOTAL: 4_000, dataOrigins: ['fit'] } },
  ]);
  const manual = { metadata: { recordingMethod: 3 } };
  mockHealthConnect.readRecords
    .mockResolvedValueOnce({ records: [{ startTime: '2026-12-22T18:00:00Z', count: 300, ...manual }, { startTime: '2026-12-22T19:00:00Z', count: 900, metadata: { recordingMethod: 1 } }], pageToken: 'next' })
    .mockResolvedValueOnce({ records: [{ startTime: '2026-12-22T20:00:00Z', count: 200, ...manual }] });

  await expect(readDailySteps(days, now)).resolves.toEqual({
    status: 'ready',
    source: 'health_connect',
    label: 'Health Connect',
    readings: [
      { date: '2026-12-23', steps: 4_000, manualSteps: 500, observedAt: now },
      { date: '2026-12-22', steps: 0, manualSteps: 0, observedAt: now },
    ],
  });
  expect(mockHealthConnect.aggregateGroupByDuration).toHaveBeenCalledWith(expect.objectContaining({
    timeRangeFilter: { operator: 'between', startTime: '2026-12-20T17:00:00.000Z', endTime: now.toISOString() },
  }));
});

test('asks to install or update Health Connect', async () => {
  mockHealthConnect.getSdkStatus.mockResolvedValue(2);
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

  await expect(readDailySteps(days, now)).resolves.toEqual({ status: 'install' });
  await connectStepSource();
  expect(openURL).toHaveBeenCalledWith(expect.stringContaining('com.google.android.apps.healthdata'));
});

test('opens the settings once the user has refused', async () => {
  mockHealthConnect.getGrantedPermissions.mockResolvedValue([]);

  await expect(readDailySteps(days, now)).resolves.toEqual({ status: 'permission', settings: false });
  await connectStepSource();
  await expect(readDailySteps(days, now)).resolves.toEqual({ status: 'permission', settings: true });

  await connectStepSource();
  expect(mockHealthConnect.requestPermission).toHaveBeenCalledTimes(1);
  expect(mockHealthConnect.openHealthConnectSettings).toHaveBeenCalledTimes(1);
});
