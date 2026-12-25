import { addDays, getNextWeekday, parseWeekday } from "./dates";

export interface QuickInput {
  title: string;
  tags: string[];
  /** `null` when the text does not mention it. */
  priority: number | null;
  due_on: string | null;
}

const RELATIVE_DAYS: Record<string, number> = { 今日: 0, 明日: 1, 明後日: 2, あさって: 2 };

/** Reads `牛乳 明日 !! #買い物`. Only words set apart by spaces count, so ordinary titles stay intact. */
export function parseQuickInput(text: string, today: string): QuickInput {
  const words: string[] = [];
  const tags = new Set<string>();
  let priority: number | null = null;
  let dueOn: string | null = null;

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tag = /^[#＃](.+)$/.exec(word)?.[1];
    const date = parseDate(word, today);
    if (tag) tags.add(tag);
    else if (/^[!！]{1,2}$/.test(word)) priority = word.length;
    else if (date) dueOn = date;
    else words.push(word);
  }
  return { title: words.join(" "), tags: [...tags], priority, due_on: dueOn };
}

export function removeTags(text: string): string {
  return text.replaceAll(/(^|\s+)[#＃]\S+/g, "");
}

function parseDate(word: string, today: string): string | null {
  const days = RELATIVE_DAYS[word];
  if (days !== undefined) return addDays(today, days);

  const weekday = /^([日月火水木金土])曜日?$/.exec(word)?.[1];
  if (weekday) return getNextWeekday(today, parseWeekday(weekday));

  const [, month, day] = /^(\d{1,2})\/(\d{1,2})$/.exec(word) ?? [];
  if (!month || !day) return null;
  const year = Number(today.slice(0, 4));
  const candidates = [year, year + 1].map((value) => `${value}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);
  return candidates.find((date) => date >= today && isRealDate(date)) ?? null;
}

function isRealDate(date: string): boolean {
  return !Number.isNaN(Date.parse(date)) && addDays(date, 0) === date;
}
