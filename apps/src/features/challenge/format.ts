// The API sends calendar days as YYYY-MM-DD.
export function formatDay(day: string) {
  const [, month, date] = day.split('-');
  return `${date}/${month}`;
}
