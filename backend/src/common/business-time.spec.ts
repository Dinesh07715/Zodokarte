import { expect, it } from 'vitest';
import { addDays, businessDay, businessInstant } from './business-time.js';

it('uses the business day, not the UTC day', () => {
  expect(businessDay('Asia/Kolkata', new Date('2026-12-25T18:29:59Z'))).toBe('2026-12-25');
  expect(businessDay('Asia/Kolkata', new Date('2026-12-25T18:30:00Z'))).toBe('2026-12-26');
});

it('finds the instant of a local clock time', () => {
  expect(businessInstant('Asia/Kolkata', '2026-12-28', '11:00').toISOString()).toBe('2026-12-28T05:30:00.000Z');
  expect(businessInstant('Asia/Kolkata', '2026-12-28', '00:30').toISOString()).toBe('2026-12-27T19:00:00.000Z');
  // Clocks in New York went back at 02:00 on this day.
  expect(businessInstant('America/New_York', '2026-11-01', '12:00').toISOString()).toBe('2026-11-01T17:00:00.000Z');
});

it('adds days across months and years', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
});
