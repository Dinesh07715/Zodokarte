import { z } from 'zod';

const flag = z.enum(['true', 'false']).transform((v) => v === 'true');
/** `KEY=` in an env file means "not set". */
const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());

const isOrigin = (value: string) => {
  const url = URL.parse(value);
  return url !== null && /^https?:$/.test(url.protocol) && url.origin === value;
};

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) => v.split(',').map((o) => o.trim()).filter(Boolean))
      .pipe(z.array(z.string().refine(isOrigin, 'must be an origin such as https://example.com, without a path or trailing slash'))),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    ENABLE_API_DOCS: flag.optional(),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
    /** Keys the hash of one-time codes. Changing it only invalidates codes in flight. */
    OTP_HASH_SECRET: z.string().min(32),
    /** Sign-in codes per hour for one visitor address. Raise it only for test runs or a shared office address. */
    OTP_MAX_PER_ADDRESS: z.coerce.number().int().positive().default(20),
    /** Sign-in codes per hour for everyone together. Each costs money, so this limits what an abuser can make you spend. */
    OTP_MAX_PER_HOUR: z.coerce.number().int().positive().default(300),
    /** How sign-in codes travel. sms: as SMS_PROVIDER says. msg91_widget: MSG91 makes, sends and checks them. whatsapp: with Meta, never by SMS instead. */
    OTP_PROVIDER: z.enum(['sms', 'msg91_widget', 'whatsapp']).default('sms'),
    /** console: print codes and messages in the API log, for development. none: no text messages. */
    SMS_PROVIDER: z.enum(['msg91', 'console', 'none']).default('none'),
    MSG91_AUTH_KEY: optional,
    MSG91_OTP_TEMPLATE_ID: optional,
    MSG91_WIDGET_ID: optional,
    /** From the widget's Tokens section. Stays on this server, like the auth key. */
    MSG91_WIDGET_TOKEN: optional,
    /** Both or none. With them customers can sign in with Google; see docs/deployment.md. */
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    WHATSAPP_PROVIDER: z.enum(['meta', 'console', 'none']).default('none'),
    WHATSAPP_PHONE_NUMBER_ID: optional,
    WHATSAPP_ACCESS_TOKEN: optional,
    /** Checks that delivery reports come from Meta. */
    WHATSAPP_APP_SECRET: optional,
    /** Any text of your own; Meta repeats it when the webhook address is entered. */
    WHATSAPP_VERIFY_TOKEN: optional,
    /** Meta retires versions after about two years. */
    WHATSAPP_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v25.0'),
    WHATSAPP_TEMPLATE_LANGUAGE: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/).default('en'),
    /** For sign-in codes only: where Meta says whether the template is approved. */
    WHATSAPP_BUSINESS_ACCOUNT_ID: optional,
    /** An approved authentication template with a "copy code" button. */
    WHATSAPP_OTP_TEMPLATE_NAME: optional,
    WHATSAPP_OTP_TEMPLATE_LANGUAGE: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/).default('en'),
    EMAIL_PROVIDER: z.enum(['resend', 'console', 'none']).default('none'),
    RESEND_API_KEY: optional,
    RESEND_WEBHOOK_SECRET: optional,
    /** Such as "Zodokarte <orders@example.com>", on a domain verified with Resend. */
    EMAIL_FROM: optional,
    /** For links in messages. Defaults to the first of CORS_ORIGINS. */
    WEBSITE_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().refine(isOrigin, 'must be an origin such as https://example.com').optional()),
    /** google or geoapify: road distances from that provider. none: only those the owner enters. */
    MAPS_PROVIDER: z.enum(['google', 'geoapify', 'none']).default('none'),
    GOOGLE_MAPS_API_KEY: optional,
    /** Not the website's key, which only works from the website. */
    GEOAPIFY_API_KEY: optional,
    /** All three or none. Without them, photographs are added by pasting their Cloudinary address. */
    CLOUDINARY_CLOUD_NAME: optional,
    CLOUDINARY_API_KEY: optional,
    CLOUDINARY_API_SECRET: optional,
    /** none: customers cannot pay online; staff record payments. mock: development only, moves no money. */
    PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'none']),
    RAZORPAY_KEY_ID: optional,
    RAZORPAY_KEY_SECRET: optional,
    RAZORPAY_WEBHOOK_SECRET: optional,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.PAYMENT_PROVIDER === 'mock') {
      ctx.addIssue({ code: 'custom', path: ['PAYMENT_PROVIDER'], message: 'mock payments are not allowed in production' });
    }
    if (env.NODE_ENV === 'production' && env.SMS_PROVIDER === 'console') {
      ctx.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'sign-in codes must not be logged in production' });
    }
    for (const key of ['WHATSAPP_PROVIDER', 'EMAIL_PROVIDER'] as const) {
      if (env.NODE_ENV === 'production' && env[key] === 'console') ctx.addIssue({ code: 'custom', path: [key], message: 'messages must not be logged in production' });
    }
    const needed = [
      ['OTP_PROVIDER', 'msg91_widget', 'MSG91_WIDGET_ID', 'MSG91_WIDGET_TOKEN', 'MSG91_AUTH_KEY'],
      ['OTP_PROVIDER', 'whatsapp', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_OTP_TEMPLATE_NAME'],
      ['SMS_PROVIDER', 'msg91', 'MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'],
      ['WHATSAPP_PROVIDER', 'meta', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'],
      ['EMAIL_PROVIDER', 'resend', 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET', 'EMAIL_FROM'],
    ] as const;
    for (const [setting, provider, ...keys] of needed) {
      if (env[setting] !== provider) continue;
      for (const key of keys) if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `required when ${setting}=${provider}` });
    }
    if (env.OTP_PROVIDER === 'msg91_widget') {
      // A copied space or line break would make MSG91 refuse everything. The value itself is never shown.
      for (const key of ['MSG91_WIDGET_ID', 'MSG91_WIDGET_TOKEN', 'MSG91_AUTH_KEY'] as const) {
        if (/\s/.test(env[key] ?? '')) ctx.addIssue({ code: 'custom', path: [key], message: 'must not contain spaces or line breaks' });
      }
    }
    if (env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_SECRET) {
      const issue = (key: string, message: string) => ctx.addIssue({ code: 'custom', path: [key], message });
      if (!env.GOOGLE_CLIENT_SECRET) issue('GOOGLE_CLIENT_SECRET', 'required with GOOGLE_CLIENT_ID');
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID ?? '')) issue('GOOGLE_CLIENT_ID', 'must be the client id from Google Cloud, ending in .apps.googleusercontent.com');
      const website = env.WEBSITE_URL ?? env.CORS_ORIGINS[0];
      if (!website) issue('WEBSITE_URL', 'required for Google sign-in: Google sends customers back to it');
      else if (env.NODE_ENV === 'production' && !website.startsWith('https:')) issue('WEBSITE_URL', 'must start with https: for Google sign-in');
    }
    if (env.MAPS_PROVIDER === 'google' && !env.GOOGLE_MAPS_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['GOOGLE_MAPS_API_KEY'], message: 'required when MAPS_PROVIDER=google' });
    }
    if (env.MAPS_PROVIDER === 'geoapify' && !env.GEOAPIFY_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['GEOAPIFY_API_KEY'], message: 'required when MAPS_PROVIDER=geoapify' });
    }
    const cloudinary = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const;
    if (cloudinary.some((key) => env[key])) {
      for (const key of cloudinary) if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'the three CLOUDINARY_ variables belong together' });
    }
    if (env.PAYMENT_PROVIDER === 'razorpay') {
      for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const) {
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required when PAYMENT_PROVIDER=razorpay' });
        // A copied space or line break would make every signature wrong. The value itself is never shown.
        else if (/\s/.test(env[key])) ctx.addIssue({ code: 'custom', path: [key], message: 'must not contain spaces or line breaks' });
      }
      if (env.RAZORPAY_KEY_ID && !/^rzp_(test|live)_/.test(env.RAZORPAY_KEY_ID)) {
        ctx.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'starts with rzp_test_ or rzp_live_' });
      }
    }
  })
  .transform((env) => ({ ...env, ENABLE_API_DOCS: env.ENABLE_API_DOCS ?? env.NODE_ENV !== 'production' }));

export type Env = z.output<typeof envSchema>;

/** Throws one readable error naming every bad variable. Values are never printed. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}
