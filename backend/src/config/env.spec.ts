import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', PAYMENT_PROVIDER: 'mock', OTP_HASH_SECRET: 'x'.repeat(32) };
const razorpay = {
  PAYMENT_PROVIDER: 'razorpay',
  RAZORPAY_KEY_ID: 'id',
  RAZORPAY_KEY_SECRET: 'secret',
  RAZORPAY_WEBHOOK_SECRET: 'hook',
};

describe('parseEnv', () => {
  it('applies development defaults', () => {
    expect(parseEnv(base)).toMatchObject({ NODE_ENV: 'development', PORT: 4000, ENABLE_API_DOCS: true, CORS_ORIGINS: [] });
  });

  it('refuses mock payments in production', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production' })).toThrow(/PAYMENT_PROVIDER: mock payments/);
  });

  it('refuses to log sign-in codes in production', () => {
    expect(() => parseEnv({ ...base, ...razorpay, NODE_ENV: 'production', SMS_PROVIDER: 'console' })).toThrow(/SMS_PROVIDER/);
  });

  it('hides API docs in production unless asked', () => {
    const production = { ...base, ...razorpay, NODE_ENV: 'production' };
    expect(parseEnv(production).ENABLE_API_DOCS).toBe(false);
    expect(parseEnv({ ...production, ENABLE_API_DOCS: 'true' }).ENABLE_API_DOCS).toBe(true);
  });

  it('requires every Razorpay secret, treating blanks as missing', () => {
    expect(() => parseEnv({ ...base, ...razorpay, RAZORPAY_WEBHOOK_SECRET: '' })).toThrow(/RAZORPAY_WEBHOOK_SECRET/);
  });

  it('rejects wildcard and malformed origins', () => {
    for (const origin of ['*', 'https://a.example/', 'a.example']) {
      expect(() => parseEnv({ ...base, CORS_ORIGINS: origin })).toThrow(/CORS_ORIGINS/);
    }
  });

  it('never prints values', () => {
    let message = '';
    try {
      parseEnv({ ...base, DATABASE_URL: 'mysql://user:hunter2@host/db' });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('hunter2');
  });
});
