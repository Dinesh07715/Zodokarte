import { exportJWK, generateKeyPair, SignJWT } from 'jose';

/** Who "signs in", and what is wrong with the token if anything. Travels inside the authorization code. */
export interface FakeSignIn {
  nonce: string;
  sub?: string;
  email?: string;
  name?: string;
  claims?: Record<string, unknown>;
  issuer?: string;
  audience?: string;
  issuedAt?: number;
  expiresAt?: number;
  signedBy?: 'google' | 'someone else';
}
export const FAKE_CLIENT = { GOOGLE_CLIENT_ID: '1-test.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'test-google-secret' };
export const fakeCode = (signIn: FakeSignIn) => Buffer.from(JSON.stringify(signIn)).toString('base64url');

/** Google's two addresses the API calls, in its place. Tokens are really signed, so the API's checks are real. */
export async function createFakeGoogle(otherwise: typeof fetch) {
  const keys = { google: await generateKeyPair('RS256', { extractable: true }), 'someone else': await generateKeyPair('RS256') };
  const jwk = { ...(await exportJWK(keys.google.publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
  const answer = (status: number, body: unknown) => Promise.resolve(Response.json(body, { status }));

  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return answer(200, { keys: [jwk] });
    if (url !== 'https://oauth2.googleapis.com/token') return otherwise(input, init);
    const form = init?.body as URLSearchParams;
    if (form.get('client_id') !== FAKE_CLIENT.GOOGLE_CLIENT_ID || form.get('client_secret') !== FAKE_CLIENT.GOOGLE_CLIENT_SECRET) return answer(401, { error: 'invalid_client' });
    let signIn: FakeSignIn;
    try {
      signIn = JSON.parse(Buffer.from(form.get('code') ?? '', 'base64url').toString()) as FakeSignIn;
    } catch {
      return answer(400, { error: 'invalid_grant' });
    }
    const { nonce, sub = 'google-1', email = 'Asha@Example.com', name = 'Asha Rao', claims, signedBy = 'google' } = signIn;
    const now = Math.floor(Date.now() / 1000);
    const idToken = await new SignJWT({ nonce, email, email_verified: true, name, azp: FAKE_CLIENT.GOOGLE_CLIENT_ID, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setSubject(sub)
      .setIssuer(signIn.issuer ?? 'https://accounts.google.com')
      .setAudience(signIn.audience ?? FAKE_CLIENT.GOOGLE_CLIENT_ID)
      .setIssuedAt(signIn.issuedAt ?? now)
      .setExpirationTime(signIn.expiresAt ?? now + 3600)
      .sign(keys[signedBy].privateKey);
    return answer(200, { id_token: idToken, access_token: 'unused' });
  };
}
