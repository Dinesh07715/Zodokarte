import { addDays, businessDay, businessInstant } from '../common/business-time.js';
import type { CallbackStatus } from '../generated/prisma/client.js';
import type { AllSettings } from '../settings/settings.service.js';

type Settings = Pick<AllSettings, 'business.timezone' | 'business.hours' | 'callbacks.daysAhead'>;

/** Closed requests can be reopened, because staff press the wrong button too. */
export const NEXT_CALLBACK_STATUSES: Record<CallbackStatus, CallbackStatus[]> = {
  NEW: ['CONTACTED', 'COMPLETED', 'CANCELLED'],
  CONTACTED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: ['CONTACTED'],
  CANCELLED: ['CONTACTED'],
};

/** The instant asked for, or why staff could not call then. */
export function callbackTime(settings: Settings, date: string, time: string, now: Date): { at: Date } | { problem: string } {
  const zone = settings['business.timezone'];
  const at = businessInstant(zone, date, time);
  if (at <= now) return { problem: 'That time has passed. Please choose a later one.' };
  const daysAhead = settings['callbacks.daysAhead'];
  if (date > addDays(businessDay(zone, now), daysAhead)) return { problem: `Please choose a day within the next ${daysAhead} days.` };
  const hours = settings['business.hours'];
  if (!hours) return { at };
  const today = hours[(new Date(date).getUTCDay() + 6) % 7]; // Monday first
  if (!today) return { problem: 'We are closed on that day. Please choose another.' };
  if (time < today.start || time > today.end) return { problem: `On that day we can call between ${today.start} and ${today.end}.` };
  return { at };
}
