import { describe, expect, it } from 'vitest';
import type { AllSettings } from '../settings/settings.service.js';
import { ALL_DELIVERY_SLOTS, deliverySlots, deliveryTimes, isBoxed, timeStatus } from './booking-rules.js';

const settings = {
  'business.timezone': 'Asia/Kolkata', 'catering.advanceNoticeHours': 48, 'catering.breakfastNoticeHours': 24, 'catering.bookingHorizonDays': 180,
  'catering.breakfastWindow': { start: '07:00', end: '09:00' }, 'catering.lunchWindow': { start: '11:00', end: '13:00' }, 'catering.dinnerWindow': { start: '18:00', end: '20:00' },
} as AllSettings;
const DAY = '2030-01-15';

describe('delivery slots', () => {
  it('belong to one meal each', () => {
    expect(deliverySlots(settings, 'BREAKFAST')).toEqual(['07:00-08:00', '08:00-09:00']);
    expect(deliverySlots(settings, 'LUNCH')).toEqual(['11:30-12:00', '12:00-12:30', '12:30-13:00']);
    expect(deliverySlots(settings, 'DINNER')).toEqual(['18:00-19:00', '19:00-20:00']);
    for (const slot of ALL_DELIVERY_SLOTS) expect([deliveryTimes(settings, DAY, 'BREAKFAST', slot), deliveryTimes(settings, DAY, 'LUNCH', slot), deliveryTimes(settings, DAY, 'DINNER', slot)].filter(Boolean)).toHaveLength(1);
  });

  it('are instants on the day, by the clock of the kitchen', () => {
    expect(deliveryTimes(settings, DAY, 'DINNER', '19:00-20:00')).toEqual({ startsAt: new Date('2030-01-15T13:30:00Z'), endsAt: new Date('2030-01-15T14:30:00Z') });
  });

  it('stay inside the delivery times the owner has set', () => {
    const shorter = { ...settings, 'catering.lunchWindow': { start: '12:00', end: '12:45' }, 'catering.dinnerWindow': { start: '18:30', end: '19:30' } } as AllSettings;
    expect(deliverySlots(shorter, 'LUNCH')).toEqual(['12:00-12:30']);
    expect(deliverySlots(shorter, 'DINNER')).toEqual([]);
    const now = new Date('2030-01-01T00:00:00Z');
    expect(timeStatus(shorter, DAY, 'LUNCH', now)).toBe('AVAILABLE');
    expect(timeStatus(shorter, DAY, 'DINNER', now)).toBe('NOT_OFFERED');
    expect(deliverySlots({ ...settings, 'catering.lunchWindow': null }, 'LUNCH')).toEqual([]);
  });

  it('need one day for breakfast and two for the others', () => {
    // 30 hours before 07:00 and 34 before 11:00 in Hyderabad.
    const now = new Date('2030-01-13T19:30:00Z');
    expect(timeStatus(settings, DAY, 'BREAKFAST', now)).toBe('AVAILABLE');
    expect(timeStatus(settings, DAY, 'LUNCH', now)).toBe('TOO_SOON');
    expect(timeStatus(settings, DAY, 'BREAKFAST', new Date('2030-01-14T01:31:00Z'))).toBe('TOO_SOON');
  });

  it('packs food in boxes for more than 10 guests', () => {
    expect([10, 11].map(isBoxed)).toEqual([false, true]);
  });
});
