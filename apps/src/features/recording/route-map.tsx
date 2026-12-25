import { Message } from '@/components/message';

import type { TrackPoint } from './types';

export type RouteMapProps = { lines: TrackPoint[][]; label: string };

// Google Maps on Android closes the app when it has no API key, so only iOS shows the map for now.
// iOS uses route-map.ios.tsx.
export function RouteMap(props: RouteMapProps) {
  void props;
  return <Message title="Bản đồ chưa sẵn sàng trên thiết bị này" body="Quãng đường, thời gian và nhịp độ vẫn được tính đầy đủ." />;
}
