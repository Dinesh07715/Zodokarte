import { expect, it } from 'vitest';
import { SETTINGS } from './settings.registry.js';

it.each(Object.entries(SETTINGS))('%s has a default that satisfies its own schema', (_key, def) => {
  expect(def.schema.safeParse(def.default).success).toBe(true);
});
