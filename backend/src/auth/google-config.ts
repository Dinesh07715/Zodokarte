import type { Env } from '../config/env.js';

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Origin of the website. Google sends customers back here, and it passes `/api` on to this server. */
  website: string;
  redirectUri: string;
}

export const GOOGLE_CALLBACK_PATH = '/api/v1/auth/google/callback';

/** null: Google sign-in is not set up. `parseEnv` has refused half a configuration already. */
export function googleConfig(env: Env): GoogleConfig | null {
  const website = env.WEBSITE_URL ?? env.CORS_ORIGINS[0];
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !website) return null;
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, website, redirectUri: website + GOOGLE_CALLBACK_PATH };
}
