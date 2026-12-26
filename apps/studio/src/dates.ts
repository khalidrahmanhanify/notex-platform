/**
 * Days, as the library keeps them: "YYYY-MM-DD", with no time and no
 * timezone. The calendar works in Date objects made from the local year,
 * month and day, so a day never shifts on the way there and back.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FULL = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const pad = (number: number) => String(number).padStart(2, "0");

export const dateToDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function dayToDate(day: string) {
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  return year ? new Date(Number(year), Number(month) - 1, Number(date)) : undefined;
}

/** "24 Aug 2026". */
export function prettyDay(day: string) {
  const date = dayToDate(day);
  if (!date) return "";
  const month = MONTHS[date.getMonth()];
  return `${date.getDate()} ${month[0].toUpperCase()}${month.slice(1)} ${date.getFullYear()}`;
}

const month = (word: string) => {
  const at = MONTHS.indexOf(word.length === 3 ? word : "");
  return at >= 0 ? at + 1 : FULL.indexOf(word) + 1 || null;
};

/** A real day, or null (the 31st of February isn't one). */
function day(year: number, monthNumber: number, date: number) {
  const made = new Date(year, monthNumber - 1, date);
  return made.getMonth() === monthNumber - 1 && made.getDate() === date ? dateToDay(made) : null;
}

/**
 * What someone typed, as a day: "2026-08-24", "24/8/2026", "24 Aug", "Aug 24,
 * 2026", "today", "yesterday". The day comes before the month, as in
 * Afghanistan. Null when it isn't a day: never a guess.
 */
export function parseDay(typed: string, now = new Date()): string | null {
  const text = typed.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");

  if (text === "today") return dateToDay(now);
  if (text === "yesterday") return dateToDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

  const year = (part?: string) => (!part ? now.getFullYear() : part.length === 2 ? 2000 + Number(part) : Number(part));

  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const numbers = /^(\d{1,2})[-/. ](\d{1,2})(?:[-/. ](\d{4}|\d{2}))?$/.exec(text);
  if (numbers) return day(year(numbers[3]), Number(numbers[2]), Number(numbers[1]));

  const words = /^(\d{1,2}) ([a-z]+)(?: (\d{4}|\d{2}))?$/.exec(text) ?? /^([a-z]+) (\d{1,2})(?: (\d{4}|\d{2}))?$/.exec(text);
  if (!words) return null;

  const [date, name] = /^\d/.test(words[1]) ? [words[1], words[2]] : [words[2], words[1]];
  const number = month(name);
  return number ? day(year(words[3]), number, Number(date)) : null;
}
