// How dates are written everywhere in the UI. One fixed style (day, month in words, year), so the
// server and the browser render the same text and nobody has to decode 2026-12-20.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The parts of a calendar date (`2026-12-20`, or the day a timestamp starts with). No time zone is involved. */
function parts(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  if (Number.isNaN(weekday) || month < 1 || month > 12) return null;
  return { year, day, month: MONTHS[month - 1], weekday: WEEKDAYS[weekday] };
}

/** `Sunday, 20 December 2026`: a calendar date in full. This is the form screen readers should get. */
export function longDate(date: string): string {
  const p = parts(date);
  return p ? `${p.weekday}, ${p.day} ${p.month} ${p.year}` : date;
}

/** `Sun, 20 Dec 2026`: for places too small for the full form. Pair it with `longDate` for screen readers. */
export function shortDate(date: string): string {
  const p = parts(date);
  return p ? `${p.weekday.slice(0, 3)}, ${p.day} ${p.month.slice(0, 3)} ${p.year}` : date;
}

/** `20 December 2026`: the day alone, for tables. */
export function plainDate(date: string): string {
  const p = parts(date);
  return p ? `${p.day} ${p.month} ${p.year}` : date;
}

/** `19 December 2026 at 01:59`: a moment, in the reader's time zone (or the one given). */
export function dateAndTime(iso: string, timeZone?: string): string {
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) return iso;
  const get = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(moment)
      .map((part) => [part.type, part.value]),
  );
  return `${Number(get.day)} ${MONTHS[Number(get.month) - 1]} ${get.year} at ${get.hour}:${get.minute}`;
}
