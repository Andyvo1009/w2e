import type { RecordingKind } from './types';

export type RecordingPoint = {
  recorded_at: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  speed_mps: number | null;
  segment: number;
};

export type RecordingUpload = {
  id: string;
  kind: RecordingKind;
  started_at: string;
  ended_at: string;
  // Without pauses.
  active_seconds: number;
  points: RecordingPoint[];
};

export type RecordingSummary = {
  id: string;
  kind: RecordingKind;
  started_at: string;
  active_seconds: number;
  distance_meters: number;
  route_status: 'stored' | 'none' | 'deleted';
};

export type RecordingDetail = RecordingSummary & {
  // GeoJSON, longitude first.
  route: { type: 'MultiLineString'; coordinates: [number, number][][] } | null;
};

export type RecordingPage = {
  recordings: RecordingSummary[];
  next_cursor: string | null;
};

export type RecordingQuery = {
  limit: number;
  cursor: string | null;
};
