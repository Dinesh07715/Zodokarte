import { createHash } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import type { Env } from '../config/env.js';

/** Cloudinary's rule: the parameters in alphabetical order, then the secret, hashed with SHA-1. */
export function signUpload(params: Record<string, string>, secret: string): string {
  const text = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('&');
  return createHash('sha1').update(text + secret).digest('hex');
}

/** A form that Cloudinary accepts within the hour, and only with exactly these parameters. */
export function signedForm(env: Env, action: 'upload' | 'destroy', params: Record<string, string>): { url: string; fields: Record<string, string> } {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = env;
  if (!cloud || !apiKey || !secret) throw new ServiceUnavailableException({ code: 'UPLOADS_OFF', message: 'Photograph upload is not connected yet.' });
  const signed = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
  return { url: `https://api.cloudinary.com/v1_1/${cloud}/image/${action}`, fields: { ...signed, api_key: apiKey, signature: signUpload(signed, secret) } };
}
