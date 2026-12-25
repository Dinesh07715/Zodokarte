/** Never the development database: the suite deletes data. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://zodokarte:zodokarte@localhost:5432/zodokarte_test';

if (!new URL(TEST_DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must name a database ending in "_test"');
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  CORS_ORIGINS: 'http://localhost:3000',
  LOG_LEVEL: 'silent',
  PAYMENT_PROVIDER: 'mock',
  SMS_PROVIDER: 'console',
  OTP_HASH_SECRET: 'test-secret-test-secret-test-secret',
  RATE_LIMIT_PER_MINUTE: '100000',
  ENABLE_API_DOCS: 'true',
  TRUST_PROXY_HOPS: '0',
});
