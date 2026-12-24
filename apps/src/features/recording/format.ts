const kilometers = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, '0'));
  const hours = Math.floor(seconds / 3600);
  return hours > 0 ? `${hours}:${parts.join(':')}` : parts.join(':');
}

// Reads the duration in words, because screen readers read "05:12" as a time of day.
export function spokenDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 3600)} giờ ${Math.floor(seconds / 60) % 60} phút ${seconds % 60} giây`;
}

export function formatDistance(meters: number) {
  return `${kilometers.format(meters / 1000)} km`;
}
