import { expect, it } from 'vitest';
import { SETTINGS } from './settings.registry.js';

it.each(Object.entries(SETTINGS))('%s has a default that satisfies its own schema', (_key, def) => {
  expect(def.schema.safeParse(def.default).success).toBe(true);
});

it.each(['catering.delivery', 'snacks.delivery'] as const)('%s needs a minimum above 0, and a maximum not below it', (key) => {
  const isValid = (more: object) => SETTINGS[key].schema.safeParse({ minCharge: '50', maxCharge: '200', perKmCharge: '10', ...more }).success;
  for (const good of [{}, { maxCharge: '50' }, { maxCharge: '50.00' }, { perKmCharge: '0' }, { minCharge: '9', maxCharge: '10' }]) expect(isValid(good)).toBe(true);
  for (const bad of [{ minCharge: '200.01' }, { minCharge: '0' }, { minCharge: '0.00' }, { minCharge: '-1' }, { maxCharge: '' }, { perKmCharge: '1e3' }, { perKmCharge: undefined }]) expect(isValid(bad)).toBe(false);
});
