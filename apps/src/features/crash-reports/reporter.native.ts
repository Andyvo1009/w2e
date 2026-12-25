import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { type Area, cleanEvent, isExpected } from './filter';

const phone = { os: Platform.OS === 'ios' ? 'iOS' : 'Android', osVersion: String(Platform.Version) };

// Finds uncaught errors, and the source map for them. The SDK's other integrations collect more than a
// report may hold, or send it without passing `beforeSend`.
const integrations = ['ReactNativeErrorHandlers', 'InboundFilters', 'Dedupe', 'RewriteFrames', 'DebugMeta'];

export function startCrashReports() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  // Only release builds that were given an address send reports.
  if (__DEV__ || !dsn) return;
  Sentry.init({
    dsn,
    release: `dibo@${Constants.expoConfig?.version}`,
    environment: 'production',
    // The native SDK sends its crash reports without passing `beforeSend`. They hold an ID for the
    // install, and on iOS can hold text from the app's memory. The stores show those crashes instead.
    enableNative: false,
    enableNativeNagger: false,
    integrations: (defaults) => defaults.filter(({ name }) => integrations.includes(name)),
    sendDefaultPii: false,
    sendClientReports: false,
    enableAutoSessionTracking: false,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    beforeSend: (event, { originalException }) => (
      isExpected(originalException) ? null : cleanEvent(event, originalException, phone)
    ),
    beforeSendTransaction: () => null,
  });
}

// Reports an error that the app handled but did not expect.
export function reportError(error: unknown, area: Area) {
  Sentry.captureException(error, { tags: { area } });
}
