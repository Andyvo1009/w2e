import { deleteSavedCopy } from './api';
import { notifyRecordingChanged } from './recording-changes';
import type { Position, Recording, RecordingKind, StartResult, TrackPoint } from './types';

// Web cannot record. iOS and Android use recorder.native.ts, which exports the same functions.

export async function readActiveRecording(userID: string): Promise<Recording | null> {
  void userID;
  return null;
}

export async function readFinishedRecordings(userID: string): Promise<Recording[]> {
  void userID;
  return [];
}

export async function readTrack(id: string, after?: number): Promise<TrackPoint[]> {
  void id;
  void after;
  return [];
}

export async function startRecording(userID: string, kind: RecordingKind): Promise<StartResult> {
  void userID;
  void kind;
  return 'unavailable';
}

export async function pauseRecording(): Promise<void> {}

export async function resumeRecording(): Promise<StartResult> {
  return 'unavailable';
}

export async function finishRecording(): Promise<Recording | null> {
  return null;
}

const deleted: string[] = [];

export async function deleteRecording(userID: string, id: string): Promise<void> {
  void userID;
  await deleteSavedCopy(id);
  deleted.push(id);
  notifyRecordingChanged();
}

export async function findDeleted(userID: string): Promise<string[]> {
  void userID;
  return [...deleted];
}

export async function findPendingDeletions(userID: string): Promise<string[]> {
  void userID;
  return [];
}

export async function finishDeletion(id: string): Promise<void> {
  void id;
}

export async function hasUploads(userID: string): Promise<boolean> {
  void userID;
  return false;
}

export async function decideUploads(userID: string, agreedAt: number | null): Promise<void> {
  void userID;
  void agreedAt;
}

export async function findPendingUploads(userID: string): Promise<(Recording & { endedAt: number })[]> {
  void userID;
  return [];
}

export async function markUpload(id: string, upload: 'uploaded' | 'stopped'): Promise<void> {
  void id;
  void upload;
}

export async function claimUploadQuestion(userID: string): Promise<boolean> {
  void userID;
  return false;
}

export async function deleteUserRecordings(userID: string): Promise<void> {
  void userID;
}

export async function checkRecordingAccess(): Promise<void> {}

export async function watchPosition(onChange: (position: Position) => void): Promise<(() => void) | null> {
  void onChange;
  return null;
}
