import { expect, it } from 'vitest';
import { normalizeIndianMobile } from './validators.js';

it.each(['9876543210', '98765 43210', '09876543210', '+91 98765-43210', '+919876543210'])('normalises %s', (input) => {
  expect(normalizeIndianMobile(input)).toBe('+919876543210');
});

it.each(['12345', '+14155550123', 'abc'])('leaves %s for validation to reject', (input) => {
  expect(normalizeIndianMobile(input)).toBe(input);
});
