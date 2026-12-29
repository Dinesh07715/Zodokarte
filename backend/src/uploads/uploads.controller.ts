import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Roles } from '../auth/access.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { signedForm } from './cloudinary.js';

const FOLDERS = ['menus', 'dishes', 'products', 'site'] as const;

class SignUploadDto {
  @ApiProperty({ enum: FOLDERS }) @IsIn(FOLDERS) folder!: (typeof FOLDERS)[number];
}
class UploadStatusResponse {
  @ApiProperty({ description: 'false: paste addresses of photographs instead' }) isConnected!: boolean;
}
export class SignedUploadResponse {
  @ApiProperty({ description: 'Send the form here, with the file as “file”' }) url!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } }) fields!: Record<string, string>;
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
    return signedForm(this.env, 'upload', { allowed_formats: 'jpg,png,webp', folder: `zodokarte/${folder}` });
  }
}
