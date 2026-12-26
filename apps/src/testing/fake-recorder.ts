import { notifyRecordingChanged } from '@/features/recording/recording-changes';
import type { Position, Recording, RecordingKind, StartResult, TrackPoint } from '@/features/recording/types';

type Upload = Recording & { endedAt: number };

const empty = () => ({
  active: null as Recording | null,
  finished: [] as Recording[],
  tracks: {} as Record<string, TrackPoint[]>,
  // Makes reading from the phone fail.
  broken: false,
  // What the phone answers when a recording starts, and where it is. Null means there is no access.
  access: 'started' as StartResult,
  position: null as Position | null,
  uploads: [] as Upload[],
  deletions: [] as string[],
  // How each upload ended, and the consent times that decided which ones are sent.
  marked: {} as Record<string, string>,
  decisions: [] as (number | null)[],
});

// Stands in for recorder.native.ts, which needs GPS and the phone's database.
export const phone = empty();

export function resetPhone() {
  Object.assign(phone, empty());
}

async function read<T>(value: T) {
  if (phone.broken) throw new Error('The database cannot be opened');
  return value;
}

export const recorder = {
  readActiveRecording: () => read(phone.active),
  readFinishedRecordings: () => read(phone.finished),
  readTrack: async (id: string, after = -Infinity) => read((phone.tracks[id] ?? []).filter(({ recordedAt }) => recordedAt > after)),
  findDeleted: () => read(phone.deletions),
  hasUploads: async () => phone.uploads.length > 0,
  decideUploads: async (_userID: string, agreedAt: number | null) => { phone.decisions.push(agreedAt); },
  findPendingUploads: async () => phone.uploads.filter(({ id }) => !(id in phone.marked)),
  markUpload: async (id: string, state: string) => { phone.marked[id] = state; },
  findPendingDeletions: async () => [...phone.deletions],
  finishDeletion: async (id: string) => { phone.deletions = phone.deletions.filter((other) => other !== id); },
  claimUploadQuestion: async () => false,
  startRecording: async (_userID: string, kind: RecordingKind) => {
    if (phone.access !== 'started') return phone.access;
    phone.active = {
      id: 'recording-1', kind, status: 'recording', interrupted: false, startedAt: Date.now(), recordedMs: 0, segmentStartedAt: Date.now(), upload: 'kept',
    };
    notifyRecordingChanged();
    return 'started' as const;
  },
  finishRecording: async () => {
    const recording = await read(phone.active);
    if (!recording) return null;
    const finished = { ...recording, status: 'finished' as const };
    phone.active = null;
    phone.finished = [finished, ...phone.finished];
    notifyRecordingChanged();
    return finished;
  },
  checkRecordingAccess: async () => undefined,
  watchPosition: async (onChange: (position: Position) => void) => {
    if (!phone.position) return null;
    onChange(phone.position);
    return () => undefined;
  },
  deleteUserRecordings: async () => undefined,
};
