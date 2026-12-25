/** Dates are `YYYY-MM-DD` strings, which sort and compare as plain text. */

const WEEKDAYS = "日月火水木金土";

/** Today in the local time zone. */
export function getToday(): string {
  return new Date().toLocaleDateString("sv-SE");
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Finds the next date that falls on a weekday. Today itself never counts. */
export function getNextWeekday(today: string, weekday: number): string {
  return addDays(today, (weekday - getWeekday(today) + 6) % 7 + 1);
}

export function parseWeekday(name: string): number {
  return WEEKDAYS.indexOf(name);
}

/** Returns `今日`, `明日`, `昨日`, `1月8日(金)` or `2025年3月1日(土)`. */
export function formatDate(date: string, today: string): string {
  if (date === today) return "今日";
  if (date === addDays(today, 1)) return "明日";
  if (date === addDays(today, -1)) return "昨日";
  const isSoon = date > today && date < addDays(today, 180);
  const needsYear = !isSoon && date.slice(0, 4) !== today.slice(0, 4);
  return needsYear ? `${Number(date.slice(0, 4))}年${formatMonthDay(date)}` : formatMonthDay(date);
}

/** Returns the form `1月8日(金)`. */
export function formatMonthDay(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${month}月${day}日(${WEEKDAYS[getWeekday(date)]})`;
}

function getWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
