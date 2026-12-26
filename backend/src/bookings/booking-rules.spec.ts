import { describe, expect, it } from 'vitest';
import type { AllSettings } from '../settings/settings.service.js';
import { scheduleProblem } from './booking-rules.js';

const settings = { 'catering.lunchWindow': { start: '11:00', end: '14:00' }, 'catering.dinnerWindow': { start: '18:00', end: '21:00' } } as AllSettings;
const problem = (times: object, slot: 'LUNCH' | 'DINNER' = 'LUNCH') => scheduleProblem(settings, slot, { eventStart: '10:00', delivery: '12:00', serving: '13:00', ...times });

describe('scheduleProblem', () => {
  it.each([
    ['an ordinary lunch', {}],
    ['an event that starts long before the food', { eventStart: '06:30' }],
    ['everything at once', { eventStart: '12:00', serving: '12:00', setup: '12:00' }],
    ['the first and the last delivery time', { delivery: '11:00' }],
    ['the last delivery time, eaten later', { delivery: '14:00', serving: '15:30' }],
    ['tables laid before the food arrives', { setup: '11:15' }],
  ])('accepts %s', (_, times) => expect(problem(times)).toBeNull());

  it.each([
    ['delivery outside the times of the meal', { delivery: '14:30', serving: '15:00' }, 'between 11:00 and 14:00'],
    ['serving before delivery', { serving: '11:30' }, 'before it is delivered'],
    ['serving before the event', { eventStart: '13:30' }, 'before the event starts'],
    ['setting up after serving', { setup: '13:15' }, 'before the food is served'],
  ])('refuses %s', (_, times, text) => expect(problem(times)).toContain(text));

  it('follows the times the owner has set for each meal', () => {
    expect(problem({}, 'DINNER')).toContain('dinner between 18:00 and 21:00');
    expect(problem({ delivery: '19:00', serving: '20:00' }, 'DINNER')).toBeNull();
  });
});
