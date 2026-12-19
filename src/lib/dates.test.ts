import { describe, expect, it } from 'vitest';

import { dateAndTime, longDate, plainDate, shortDate } from './dates';

describe('dates', () => {
  it('writes a calendar date in full, for reading aloud', () => {
    expect(longDate('2026-12-20')).toBe('Sunday, 20 December 2026');
    expect(longDate('2027-03-01')).toBe('Monday, 1 March 2027');
  });

  it('writes a calendar date briefly, for small spaces', () => {
    expect(shortDate('2026-12-20')).toBe('Sun, 20 Dec 2026');
  });

  it('writes the day of a timestamp without the weekday', () => {
    expect(plainDate('2027-03-19T08:15:00.000Z')).toBe('19 March 2027');
    expect(plainDate('2027-03-19')).toBe('19 March 2027');
  });

  it('never shifts a calendar date by time zone', () => {
    // A due date is a day, not an instant: it reads the same east and west of Greenwich.
    const before = process.env.TZ;
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = zone;
      expect(longDate('2026-01-01')).toBe('Thursday, 1 January 2026');
      expect(shortDate('2026-12-31')).toBe('Thu, 31 Dec 2026');
    }
    process.env.TZ = before;
  });

  it('writes a moment as a date and a 24-hour time', () => {
    expect(dateAndTime('2026-12-19T01:59:30.000Z', 'UTC')).toBe('19 December 2026 at 01:59');
    expect(dateAndTime('2026-12-19T23:30:00.000Z', 'Asia/Tokyo')).toBe('20 December 2026 at 08:30');
  });

  it('gives back what it cannot read', () => {
    expect(longDate('soon')).toBe('soon');
    expect(shortDate('')).toBe('');
  });
});
