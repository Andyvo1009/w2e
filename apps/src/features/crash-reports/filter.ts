import type { ErrorEvent, Exception, StackFrame } from '@sentry/react-native';

import { ApiError, ConnectionError } from '@/api/client';

// What a report may hold. Everything else is left out, so new SDK fields and values that nobody
// thought of are never sent. Error texts are left out too, because they can quote what the app read.

// The parts of the app that report errors they handled.
export const areas = ['step-sync', 'recording-sync'] as const;
export type Area = (typeof areas)[number];

const errorName = /^[A-Za-z]\w{0,60}$/;
const bundlePath = /^app:\/\/\/(?:[\w.-]+\/)*[\w.-]+$/;

// The app's code, without the part of the path that differs per phone.
function codeFile(file: string | undefined) {
  return file !== undefined && bundlePath.test(file) ? file : undefined;
}

function cleanFrame({ filename, function: name, lineno, colno, in_app }: StackFrame): StackFrame {
  return { filename: codeFile(filename), function: name, lineno, colno, in_app };
}

function cleanException({ type, stacktrace, mechanism }: Exception): Exception {
  return {
    type: type !== undefined && errorName.test(type) ? type : 'Error',
    stacktrace: stacktrace && { frames: stacktrace.frames?.map(cleanFrame) },
    mechanism: mechanism && { type: mechanism.type, handled: mechanism.handled },
  };
}

type Phone = { os: string; osVersion: string };

export function cleanEvent(event: ErrorEvent, error: unknown, { os, osVersion }: Phone): ErrorEvent {
  const { event_id, timestamp, level, release, environment, tags, exception, debug_meta } = event;
  const area = areas.find((name) => name === tags?.area);
  return {
    type: undefined,
    event_id,
    timestamp,
    platform: 'javascript', // the service looks for source maps only with this
    level,
    release,
    environment,
    tags: {
      ...(area && { area }),
      ...(error instanceof ApiError && { status: error.status }),
    },
    contexts: { os: { name: os, version: osVersion } },
    exception: { values: exception?.values?.map(cleanException) },
    // Says which source map belongs to the code.
    debug_meta: {
      images: debug_meta?.images?.flatMap((image) => {
        const file = image.type === 'sourcemap' ? codeFile(image.code_file) : undefined;
        return image.type === 'sourcemap' && file !== undefined ? [{ type: image.type, code_file: file, debug_id: image.debug_id }] : [];
      }),
    },
  };
}

// How Health Connect, HealthKit and the location service say that access is missing or the phone is locked.
const noAccess = /permission|authoriz|denied|protected health data/i;

// What happens in normal use: no connection, a cancelled or refused request, or no permission.
export function isExpected(error: unknown) {
  if (error instanceof ApiError) return error.status < 500;
  if (error instanceof ConnectionError) return true;
  if (!(error instanceof Error)) return false;
  const code = 'code' in error ? String(error.code) : '';
  return error.name === 'AbortError' || noAccess.test(code) || noAccess.test(error.message);
}
