import { describe, expect, it } from 'vitest';
import { callbackTime } from './callback-rules.js';

const day = { start: '09:00', end: '18:00' };
const settings = { 'business.timezone': 'Asia/Kolkata', 'business.hours': [day, day, day, day, day, { start: '10:00', end: '13:00' }, null], 'callbacks.daysAhead': 7 };
/** Friday 1 January 2027, 10:00 in India. */
const now = new Date('2027-01-01T04:30:00Z');
const ask = (date: string, time: string, overrides = {}) => callbackTime({ ...settings, ...overrides }, date, time, now);

describe('callbackTime', () => {
  it("reads the time on the kitchen's clock", () => {
    expect(ask('2027-01-01', '10:30')).toEqual({ at: new Date('2027-01-01T05:00:00Z') });
  });

  it.each([
    ['2027-01-01', '10:00', /has passed/],
    ['2027-01-02', '14:00', /between 10:00 and 13:00/],
    ['2027-01-03', '11:00', /closed on that day/],
    ['2027-01-09', '11:00', /next 7 days/],
  ])('refuses %s %s', (date, time, problem) => {
    expect(ask(date, time)).toEqual({ problem: expect.stringMatching(problem) as string });
  });

  it('includes the closing time and the last day', () => {
    expect(ask('2027-01-08', '18:00')).toHaveProperty('at');
  });

  it('takes any time while the hours are undecided', () => {
    expect(ask('2027-01-03', '23:00', { 'business.hours': null })).toHaveProperty('at');
  });
});
