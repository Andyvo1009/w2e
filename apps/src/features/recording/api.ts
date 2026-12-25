import { api } from '@/api/client';
import type { Consent, ConsentUpdate } from '@/features/auth/dto';

import type { RecordingDetail, RecordingPage, RecordingQuery, RecordingSummary, RecordingUpload } from './dto';

// A long recording can be over a megabyte, which takes a while on a slow connection.
const uploadTimeout = 60_000;
const pageSize = 50;

export function uploadRecording(recording: RecordingUpload, signal: AbortSignal) {
  return api.post<RecordingSummary, RecordingUpload>('recordings', recording, signal, uploadTimeout);
}

export function fetchSavedCopies(cursor: string | null, signal: AbortSignal) {
  return api.get<RecordingPage, RecordingQuery>('recordings', signal, { limit: pageSize, cursor });
}

export function fetchSavedCopy(id: string, signal: AbortSignal) {
  return api.get<RecordingDetail>(['recordings', id], signal);
}

export function deleteSavedCopy(id: string, signal?: AbortSignal) {
  return api.delete(['recordings', id], signal);
}

// Version 1 describes sending routes and times for backup, use on another phone and checking activity,
// with routes deleted after 90 days.
const uploadConsentVersion = 1;

export function allowsUpload(consent: Consent) {
  return consent.status === 'granted' && consent.policy_version === uploadConsentVersion;
}

export function fetchUploadConsent(signal: AbortSignal) {
  return api.get<Consent>('me/recording-consent', signal);
}

export function saveUploadConsent(granted: boolean) {
  return api.put<Consent, ConsentUpdate>(
    'me/recording-consent',
    granted ? { granted, policy_version: uploadConsentVersion } : { granted },
  );
}
