// The picker moves in these steps. Goals typed in older versions can be any number.
export const goalStep = 500;
export const smallestGoal = 500;
export const largestGoal = 50_000;
export const suggestedGoal = 8_000;

// The next goal on the ruler, also from a goal that lies between two marks.
export function nextGoal(goal: number, direction: 1 | -1) {
  const next = direction === 1 ? (Math.floor(goal / goalStep) + 1) * goalStep : (Math.ceil(goal / goalStep) - 1) * goalStep;
  return Math.min(largestGoal, Math.max(smallestGoal, next));
}

// A rough guide for an adult: 0.7 meters a step and 100 steps a minute.
const metersPerStep = 0.7;
const stepsPerMinute = 100;

const kilometers = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function describeGoal(goal: number) {
  const minutes = Math.round(goal / stepsPerMinute);
  const hours = Math.floor(minutes / 60);
  const time = [hours > 0 && `${hours} giờ`, minutes % 60 > 0 && `${minutes % 60} phút`].filter(Boolean).join(' ');
  return `Khoảng ${kilometers.format((goal * metersPerStep) / 1000)} km, đi bộ ${time}`;
}
