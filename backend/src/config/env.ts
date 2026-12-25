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
    /** console: print codes in the API log, for development. none: customers cannot sign in. */
    SMS_PROVIDER: z.enum(['console', 'none']).default('none'),
    /** google: road distances from the Routes API. none: only those the owner enters. */
    MAPS_PROVIDER: z.enum(['google', 'none']).default('none'),
    GOOGLE_MAPS_API_KEY: optional,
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
    if (env.MAPS_PROVIDER === 'google' && !env.GOOGLE_MAPS_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['GOOGLE_MAPS_API_KEY'], message: 'required when MAPS_PROVIDER=google' });
    }
    if (env.PAYMENT_PROVIDER === 'razorpay') {
      for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const) {
        if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'required when PAYMENT_PROVIDER=razorpay' });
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
