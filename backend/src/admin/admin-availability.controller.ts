import { Body, Controller, Get, Param, ParseEnumPipe, Put, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { addDays } from '../common/business-time.js';
import { IsDay, OptionalText } from '../common/validators.js';
import { MealSlot, type BookingAvailability } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

class RangeQuery {
  @ApiProperty() @IsDay() from!: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(42) days!: number;
}
class DayParam {
  @ApiProperty() @IsDay() date!: string;
  @ApiProperty({ enum: MealSlot }) @IsString() slot!: string;
}
class UpdateSlotDto {
  @ApiProperty() @IsBoolean() isBlocked!: boolean;
  @ApiProperty() @IsBoolean() isHoliday!: boolean;
  @ApiProperty({ required: false }) @OptionalText() @IsOptional() @IsString() @MaxLength(200) reason?: string;
  @ApiProperty({ type: Number, nullable: true, description: 'null: use the general limit' }) @ValidateIf((o: UpdateSlotDto) => o.maxBookings !== null) @IsInt() @Min(0) @Max(10_000) maxBookings!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'null: use the general limit' }) @ValidateIf((o: UpdateSlotDto) => o.maxGuests !== null) @IsInt() @Min(0) @Max(1_000_000) maxGuests!: number | null;
}
class SlotLedgerResponse extends UpdateSlotDto {
  @ApiProperty() date!: string;
  @ApiProperty({ enum: MealSlot }) slot!: MealSlot;
  @ApiProperty() bookedCount!: number;
  @ApiProperty() bookedGuests!: number;
}

const toLedger = (row: BookingAvailability): SlotLedgerResponse => ({
  date: row.date.toISOString().slice(0, 10),
  slot: row.slot,
  isBlocked: row.isBlocked,
  isHoliday: row.isHoliday,
  reason: row.reason ?? undefined,
  maxBookings: row.maxBookings,
  maxGuests: row.maxGuests,
  bookedCount: row.bookedCount,
  bookedGuests: row.bookedGuests,
});

@StaffOnly()
@ApiTags('admin')
@Controller('admin/availability')
export class AdminAvailabilityController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Dates with bookings, blocks or their own limits' })
  @ApiOkResponse({ type: [SlotLedgerResponse] })
  async list(@Query() { from, days }: RangeQuery): Promise<SlotLedgerResponse[]> {
    const rows = await this.prisma.bookingAvailability.findMany({
      where: { date: { gte: new Date(from), lt: new Date(addDays(from, days)) } },
      orderBy: [{ date: 'asc' }, { slot: 'asc' }],
    });
    return rows.map(toLedger);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Put(':date/:slot')
  @ApiOperation({ summary: 'Block a date and meal, or give it its own limits. Existing bookings stay.' })
  @ApiOkResponse({ type: SlotLedgerResponse })
  async update(
    @CurrentUser() user: AuthUser,
    @Param() { date }: DayParam,
    @Param('slot', new ParseEnumPipe(MealSlot)) slot: MealSlot,
    @Body() dto: UpdateSlotDto,
  ): Promise<SlotLedgerResponse> {
    const key = { date: new Date(date), slot };
    const data = { ...dto, reason: dto.reason ?? null };
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.bookingAvailability.findUnique({ where: { date_slot: key } });
      const row = await tx.bookingAvailability.upsert({ where: { date_slot: key }, create: { ...key, ...data }, update: data });
      await this.audit.record(tx, user, {
        action: 'availability.changed',
        entityType: 'availability',
        entityId: `${date} ${slot}`,
        before: before && toLedger(before),
        after: toLedger(row),
      });
      return toLedger(row);
    });
  }
}
