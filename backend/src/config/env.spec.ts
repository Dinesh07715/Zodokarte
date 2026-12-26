import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', PAYMENT_PROVIDER: 'mock', OTP_HASH_SECRET: 'x'.repeat(32) };
const razorpay = {
  PAYMENT_PROVIDER: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_test_id',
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

  it('refuses Razorpay values that were copied wrongly, without showing them', () => {
    expect(() => parseEnv({ ...base, ...razorpay, RAZORPAY_KEY_ID: 'secret' })).toThrow(/RAZORPAY_KEY_ID: starts with/);
    const copied = () => parseEnv({ ...base, ...razorpay, RAZORPAY_KEY_SECRET: 'hidden-value\n' });
    expect(copied).toThrow(/RAZORPAY_KEY_SECRET: must not contain spaces/);
    expect(copied).not.toThrow(/hidden-value/);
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

  it('accepts Google sign-in only as a whole, for a website Google can send people back to', () => {
    const google = { GOOGLE_CLIENT_ID: '1-a.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'secret', CORS_ORIGINS: 'https://example.com' };
    expect(parseEnv({ ...base, ...google })).toMatchObject({ GOOGLE_CLIENT_ID: google.GOOGLE_CLIENT_ID });
    expect(parseEnv({ ...base, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }).GOOGLE_CLIENT_ID).toBeUndefined();
    expect(() => parseEnv({ ...base, ...google, GOOGLE_CLIENT_SECRET: '' })).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() => parseEnv({ ...base, ...google, GOOGLE_CLIENT_ID: '' })).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() => parseEnv({ ...base, ...google, GOOGLE_CLIENT_ID: 'my-client' })).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() => parseEnv({ ...base, ...google, CORS_ORIGINS: '' })).toThrow(/WEBSITE_URL/);
    expect(() => parseEnv({ ...base, ...razorpay, ...google, NODE_ENV: 'production', CORS_ORIGINS: 'http://example.com' })).toThrow(/https/);
  });

  it('uses the MSG91 widget only when everything for it is there, without turning on other SMS', () => {
    const widget = { OTP_PROVIDER: 'msg91_widget', MSG91_WIDGET_ID: 'widget', MSG91_WIDGET_TOKEN: 'hidden-token', MSG91_AUTH_KEY: 'key' };
    expect(parseEnv({ ...base, ...razorpay, ...widget, NODE_ENV: 'production' })).toMatchObject({ OTP_PROVIDER: 'msg91_widget', SMS_PROVIDER: 'none' });
    for (const key of Object.keys(widget).slice(1)) expect(() => parseEnv({ ...base, ...widget, [key]: '' })).toThrow(new RegExp(`${key}: required when OTP_PROVIDER=msg91_widget`));
    const copied = () => parseEnv({ ...base, ...widget, MSG91_WIDGET_TOKEN: 'hidden-token\n' });
    expect(copied).toThrow(/MSG91_WIDGET_TOKEN: must not contain spaces/);
    expect(copied).not.toThrow(/hidden-token/);
  });

  it('sends codes by WhatsApp only when everything for it is there, without turning on other WhatsApp messages', () => {
    const whatsapp = { OTP_PROVIDER: 'whatsapp', WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_BUSINESS_ACCOUNT_ID: '2', WHATSAPP_ACCESS_TOKEN: 'token', WHATSAPP_OTP_TEMPLATE_NAME: 'login_code' };
    expect(parseEnv(base).OTP_PROVIDER).toBe('sms');
    expect(parseEnv({ ...base, ...whatsapp })).toMatchObject({ OTP_PROVIDER: 'whatsapp', WHATSAPP_PROVIDER: 'none', SMS_PROVIDER: 'none', WHATSAPP_OTP_TEMPLATE_LANGUAGE: 'en' });
    for (const key of Object.keys(whatsapp).slice(1)) expect(() => parseEnv({ ...base, ...whatsapp, [key]: '' })).toThrow(new RegExp(`${key}: required when OTP_PROVIDER=whatsapp`));
    expect(() => parseEnv({ ...base, ...whatsapp, WHATSAPP_OTP_TEMPLATE_LANGUAGE: 'english' })).toThrow(/LANGUAGE/);
  });
});
