import { createHmac } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { signedForm } from '../uploads/cloudinary.js';

/** Kept beside the settings, because customers have no column for it. Move it to `customer_profiles` with the next migration. */
const keyOf = (userId: string) => `customer.photo:${userId}`;

/** One photo per customer. Each has a single place at Cloudinary, so nobody can fill our account or change another's. */
@Injectable()
export class CustomerPhotosService {
  private readonly logger = new Logger(CustomerPhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  get isConnected(): boolean {
    return !!this.env.CLOUDINARY_API_SECRET;
  }

  async find(userId: string): Promise<string | null> {
    const row = await this.prisma.businessSetting.findUnique({ where: { key: keyOf(userId) } });
    return typeof row?.value === 'string' ? row.value : null;
  }

  /** Made small and square on arrival, which also drops where and when it was taken. */
  sign(userId: string) {
    return signedForm(this.env, 'upload', { allowed_formats: 'jpg,png,webp', invalidate: 'true', overwrite: 'true', public_id: this.placeOf(userId), transformation: 'c_fill,h_400,w_400' });
  }

  async save(userId: string, url: string): Promise<void> {
    const [start, end] = [`https://res.cloudinary.com/${this.env.CLOUDINARY_CLOUD_NAME}/image/upload/v`, `/${this.placeOf(userId)}`];
    const isOwn = url.startsWith(start) && new RegExp(`^\\d+${end}\\.(jpg|png|webp)$`).test(url.slice(start.length));
    if (!this.isConnected || !isOwn) throw new BadRequestException({ code: 'NOT_YOUR_PHOTO', message: 'This photo could not be saved. Please choose it again.' });
    const key = keyOf(userId);
    await this.prisma.businessSetting.upsert({ where: { key }, create: { key, value: url }, update: { value: url } });
  }

  async remove(userId: string): Promise<void> {
    await this.prisma.businessSetting.deleteMany({ where: { key: keyOf(userId) } });
    if (!this.isConnected) return;
    const { url, fields } = signedForm(this.env, 'destroy', { invalidate: 'true', public_id: this.placeOf(userId) });
    try {
      const answer = await fetch(url, { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000) });
      if (!answer.ok) this.logger.warn(`Cloudinary did not delete a customer photo: ${answer.status}`);
    } catch (error) {
      this.logger.warn(`Cloudinary did not delete a customer photo: ${error instanceof Error ? error.name : 'unknown'}`);
    }
  }

  /** Cannot be guessed from the customer's id. */
  private placeOf(userId: string): string {
    return `zodokarte/customers/${createHmac('sha256', this.env.CLOUDINARY_API_SECRET ?? '').update(userId).digest('hex').slice(0, 32)}`;
  }
}
