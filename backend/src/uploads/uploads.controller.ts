import { createHash } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Post, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Roles } from '../auth/access.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

const FOLDERS = ['menus', 'dishes', 'products', 'site'] as const;

class SignUploadDto {
  @ApiProperty({ enum: FOLDERS }) @IsIn(FOLDERS) folder!: (typeof FOLDERS)[number];
}
class UploadStatusResponse {
  @ApiProperty({ description: 'false: paste addresses of photographs instead' }) isConnected!: boolean;
}
class SignedUploadResponse {
  @ApiProperty({ description: 'Send the form here, with the file as “file”' }) url!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) fields!: Record<string, string>;
}

/** Cloudinary's rule: the parameters in alphabetical order, then the secret, hashed with SHA-1. */
export function signUpload(params: Record<string, string>, secret: string): string {
  const text = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('&');
  return createHash('sha1').update(text + secret).digest('hex');
}

/** The browser sends photographs straight to Cloudinary. We only sign what may be sent; the secret stays here. */
@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/uploads')
export class UploadsController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @Get()
  @ApiOkResponse({ type: UploadStatusResponse })
  status(): UploadStatusResponse {
    return { isConnected: !!this.env.CLOUDINARY_API_SECRET };
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Permission to upload one photograph within the hour' })
  @ApiOkResponse({ type: SignedUploadResponse })
  sign(@Body() { folder }: SignUploadDto): SignedUploadResponse {
    const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = this.env;
    if (!cloud || !apiKey || !secret) throw new ServiceUnavailableException({ code: 'UPLOADS_OFF', message: 'Photograph upload is not connected yet.' });
    const params = { allowed_formats: 'jpg,png,webp', folder: `zodokarte/${folder}`, timestamp: String(Math.floor(Date.now() / 1000)) };
    return { url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`, fields: { ...params, api_key: apiKey, signature: signUpload(params, secret) } };
  }
}
