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

export async function deleteRecording(id: string): Promise<void> {
  void id;
}

export async function deleteUserRecordings(userID: string): Promise<void> {
  void userID;
}

export async function checkRecordingAccess(): Promise<void> {}

export async function watchPosition(onChange: (position: Position) => void): Promise<(() => void) | null> {
  void onChange;
  return null;
}
