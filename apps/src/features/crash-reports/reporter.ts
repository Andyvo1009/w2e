import type { Area } from './filter';

// The web preview sends no reports. iOS and Android use reporter.native.ts, which exports the same functions.
export function startCrashReports() {}

// Reports an error that the app handled but did not expect.
export function reportError(_error: unknown, _area: Area) {}
