import { expect, it } from 'vitest';
import { businessDay } from './business-time.js';

it('uses the business day, not the UTC day', () => {
  expect(businessDay('Asia/Kolkata', new Date('2026-12-25T18:29:59Z'))).toBe('2026-12-25');
  expect(businessDay('Asia/Kolkata', new Date('2026-12-25T18:30:00Z'))).toBe('2026-12-26');
});
