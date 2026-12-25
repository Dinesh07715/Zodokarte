import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { OtpSender } from '../auth/otp-sender.js';
import { isBookingOpen, missingForBooking } from '../bookings/booking-rules.js';
import type { FieldError } from '../common/error-response.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SETTINGS, type SettingKey } from '../settings/settings.registry.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';

class UpdateSettingsDto {
  @ApiProperty({ type: 'object', additionalProperties: true, example: { 'catering.maxBookingsPerSlot': 3 } })
  @IsObject()
  values!: Record<string, unknown>;
}

class SettingsResponse {
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'null: pending configuration' }) values!: Record<string, unknown>;
  @ApiProperty() isBookingOpen!: boolean;
  @ApiProperty({ type: [String], description: 'Settings to fill in before online booking can open' }) missingForBooking!: string[];
}

@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly otpSender: OtpSender,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every business setting, and what online booking still needs' })
  @ApiOkResponse({ type: SettingsResponse })
  async get(): Promise<SettingsResponse> {
    const values = await this.settings.getAll();
    const canSignIn = this.otpSender.isAvailable;
    return { values, isBookingOpen: isBookingOpen(values, canSignIn), missingForBooking: missingForBooking(values, canSignIn) };
  }

  @Patch()
  @ApiOperation({ summary: 'Change some settings. All of them are saved, or none.' })
  @ApiOkResponse({ type: SettingsResponse })
  async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto): Promise<SettingsResponse> {
    const before = await this.settings.getAll();
    const errors: FieldError[] = [];
    const changes: [SettingKey, unknown][] = [];
    for (const [key, value] of Object.entries(dto.values)) {
      if (!Object.hasOwn(SETTINGS, key)) {
        errors.push({ field: key, messages: ['Unknown setting'] });
        continue;
      }
      const parsed = SETTINGS[key as SettingKey].schema.safeParse(value);
      if (parsed.success) changes.push([key as SettingKey, parsed.data]);
      else errors.push({ field: key, messages: parsed.error.issues.map((issue) => issue.message) });
    }

    const after = { ...before, ...Object.fromEntries(changes) };
    if (after['catering.minGuests'] > after['catering.maxGuests']) {
      errors.push({ field: 'catering.maxGuests', messages: ['Must be at least the minimum number of guests'] });
    }
    const missing = missingForBooking(after, this.otpSender.isAvailable);
    // Turning booking off, and unrelated changes while it is off, always work.
    if (after['catering.onlineBookingEnabled'] && missing.length > 0) {
      errors.push({ field: 'catering.onlineBookingEnabled', messages: [`Online booking still needs: ${missing.join(', ')}`] });
    }
    if (errors.length) throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Some settings are invalid. Nothing was saved.', details: errors });

    await this.prisma.$transaction(async (tx) => {
      for (const [key, value] of changes) {
        const json = value === null ? Prisma.JsonNull : (value as Prisma.InputJsonValue);
        await tx.businessSetting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } });
        await this.audit.record(tx, user, { action: 'setting.changed', entityType: 'setting', entityId: key, before: { value: before[key] }, after: { value } });
      }
    });
    return this.get();
  }
}
