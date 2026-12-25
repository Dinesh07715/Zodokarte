import { createFakeGoogle } from './fake-google.ts';

/** For the browser tests: `node --import ./test/fake-google-preload.js dist/main.js`. The API itself has no switch for this. */
globalThis.fetch = await createFakeGoogle(globalThis.fetch);
