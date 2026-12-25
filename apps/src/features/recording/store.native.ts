import * as SQLite from 'expo-sqlite';

import type { Recording, RecordingKind, TrackPoint } from './types';

// Recordings stay on this phone. The app does not upload them yet.
let database: Promise<SQLite.SQLiteDatabase> | null = null;

function open() {
  database ??= (async () => {
    const db = await SQLite.openDatabaseAsync('recordings.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS recordings (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('walk', 'run')),
        status TEXT NOT NULL CHECK (status IN ('recording', 'paused', 'finished')),
        interrupted INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS recordings_one_active ON recordings ((1)) WHERE status <> 'finished';
      CREATE TABLE IF NOT EXISTS segments (
        recording_id TEXT NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
        number INTEGER NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        PRIMARY KEY (recording_id, number)
      );
      CREATE TABLE IF NOT EXISTS points (
        recording_id TEXT NOT NULL,
        segment INTEGER NOT NULL,
        recorded_at INTEGER NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        accuracy REAL,
        speed REAL,
        PRIMARY KEY (recording_id, recorded_at),
        FOREIGN KEY (recording_id, segment) REFERENCES segments (recording_id, number) ON DELETE CASCADE
      ) WITHOUT ROWID;
    `);
    // Phones that recorded before speed was saved.
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(points)');
    if (!columns.some(({ name }) => name === 'speed')) await db.execAsync('ALTER TABLE points ADD COLUMN speed REAL');
    return db;
  })().catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

type Row = {
  id: string;
  user_id: string;
  kind: RecordingKind;
  status: Recording['status'];
  interrupted: number;
  started_at: number;
  recorded_ms: number;
  segment: number;
  segment_started_at: number | null;
};

export type StoredRecording = Recording & { userID: string; segment: number };

const select = `
  SELECT r.*,
    (SELECT coalesce(sum(ended_at - started_at), 0) FROM segments WHERE recording_id = r.id) AS recorded_ms,
    (SELECT max(number) FROM segments WHERE recording_id = r.id) AS segment,
    (SELECT started_at FROM segments WHERE recording_id = r.id AND ended_at IS NULL) AS segment_started_at
  FROM recordings r`;

function toRecording(row: Row): StoredRecording {
  return {
    id: row.id,
    userID: row.user_id,
    kind: row.kind,
    status: row.status,
    interrupted: row.interrupted === 1,
    startedAt: row.started_at,
    recordedMs: row.recorded_ms,
    segment: row.segment,
    segmentStartedAt: row.segment_started_at,
  };
}

export async function findActive() {
  const db = await open();
  const row = await db.getFirstAsync<Row>(`${select} WHERE r.status <> 'finished'`);
  return row && toRecording(row);
}

export async function findFinished(userID: string) {
  const db = await open();
  const rows = await db.getAllAsync<Row>(`${select} WHERE r.user_id = ? AND r.status = 'finished' ORDER BY r.started_at DESC`, userID);
  return rows.map(toRecording);
}

export async function insertRecording(id: string, userID: string, kind: RecordingKind, now: number) {
  const db = await open();
  await db.withTransactionAsync(async () => {
    await db.runAsync("INSERT INTO recordings (id, user_id, kind, status, started_at) VALUES (?, ?, ?, 'recording', ?)", id, userID, kind, now);
    await db.runAsync('INSERT INTO segments (recording_id, number, started_at) VALUES (?, 1, ?)', id, now);
  });
}

export async function openSegment(recording: StoredRecording, now: number) {
  const db = await open();
  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE recordings SET status = 'recording', interrupted = 0 WHERE id = ?", recording.id);
    await db.runAsync('INSERT INTO segments (recording_id, number, started_at) VALUES (?, ?, ?)', recording.id, recording.segment + 1, now);
  });
}

export async function closeSegment(id: string, status: 'paused' | 'finished', now: number, interrupted = false) {
  const db = await open();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE segments SET ended_at = max(started_at, ?) WHERE recording_id = ? AND ended_at IS NULL', now, id);
    await db.runAsync('UPDATE recordings SET status = ?, interrupted = ? WHERE id = ?', status, interrupted ? 1 : 0, id);
  });
}

export async function insertPoints(recording: StoredRecording, points: Omit<TrackPoint, 'segment'>[]) {
  const db = await open();
  await db.withTransactionAsync(async () => {
    for (const point of points) {
      await db.runAsync(
        'INSERT OR IGNORE INTO points (recording_id, segment, recorded_at, latitude, longitude, accuracy, speed) VALUES (?, ?, ?, ?, ?, ?, ?)',
        recording.id, recording.segment, point.recordedAt, point.latitude, point.longitude, point.accuracy, point.speed,
      );
    }
  });
}

export async function lastPointAt(id: string) {
  const db = await open();
  const row = await db.getFirstAsync<{ at: number | null }>('SELECT max(recorded_at) AS at FROM points WHERE recording_id = ?', id);
  return row?.at ?? null;
}

export async function listPoints(id: string, after = 0) {
  const db = await open();
  return db.getAllAsync<TrackPoint>(
    'SELECT segment, latitude, longitude, accuracy, speed, recorded_at AS recordedAt FROM points WHERE recording_id = ? AND recorded_at > ? ORDER BY recorded_at', id, after);
}

export async function removeRecording(id: string) {
  const db = await open();
  await db.runAsync('DELETE FROM recordings WHERE id = ?', id);
}

export async function removeUserRecordings(userID: string) {
  const db = await open();
  await db.runAsync('DELETE FROM recordings WHERE user_id = ?', userID);
}
