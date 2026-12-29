import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { toBooking, toSummary, type BookingRow } from '../bookings/booking.mapper.js';
import { NEXT_STATUSES } from '../bookings/booking-rules.js';
import { BookingResponse, BookingSummaryResponse, DecideMenuRequestDto } from '../bookings/bookings.dto.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { isWaiting, MENU_REQUEST_STATES, type MenuRequestState } from '../bookings/menu-request.js';
import { AdminBookingDeliveryService } from './admin-booking-delivery.service.js';
import { AdminMenuRequestsService } from './admin-menu-requests.service.js';
import { Paginated } from '../common/response.js';
import { IsPrice, OptionalText, Text } from '../common/validators.js';
import { BookingStatus, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

/** CHANGED: the customer changed a menu or made their own. WAITING: of those, the ones staff must still decide on. */
const MENU_FILTERS = ['CHANGED', 'WAITING'] as const;

class ListBookingsQuery {
  @ApiPropertyOptional({ enum: MENU_FILTERS }) @IsOptional() @IsIn(MENU_FILTERS) menu?: (typeof MENU_FILTERS)[number];
  @ApiPropertyOptional({ enum: BookingStatus }) @IsOptional() @IsEnum(BookingStatus) status?: BookingStatus;
  @ApiPropertyOptional({ description: 'Booking number, name or phone' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class UpdateStatusDto {
  @ApiProperty({ enum: BookingStatus }) @IsEnum(BookingStatus) status!: BookingStatus;
  @ApiPropertyOptional({ description: 'Shown to the customer. Required when cancelling.' }) @OptionalText() @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class AddNoteDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(2000) body!: string;
}
class SetDeliveryChargeDto {
  @ApiProperty({ description: 'In rupees, above 0' }) @IsPrice() charge!: string;
}
class AdminBookingSummaryResponse extends BookingSummaryResponse {
  @ApiProperty() contactName!: string;
  @ApiProperty() contactPhone!: string;
}
class BookingListResponse extends Paginated {
  @ApiProperty({ type: [AdminBookingSummaryResponse] }) bookings!: AdminBookingSummaryResponse[];
}
class NoteResponse {
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) author!: string | null;
  @ApiProperty() at!: string;
}
class AdminBookingResponse extends BookingResponse {
  @ApiProperty({ enum: BookingStatus, isArray: true }) nextStatuses!: BookingStatus[];
  @ApiProperty({ type: [NoteResponse], description: 'Internal; customers never see these' }) notes!: NoteResponse[];
  @ApiProperty({ type: Number, nullable: true, description: 'By road from the kitchen, as known now' }) distanceKm!: number | null;
}

const PAGE_SIZE = 25;

@StaffOnly()
@ApiTags('admin')
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly menuRequests: AdminMenuRequestsService,
    private readonly delivery: AdminBookingDeliveryService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Bookings, soonest event first' })
  @ApiOkResponse({ type: BookingListResponse })
  async list(@Query() { status, menu, search, page }: ListBookingsQuery): Promise<BookingListResponse> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const inState = (state: MenuRequestState) => ({ policySnapshot: { path: ['menuRequest', 'state'], equals: state } });
    const where: Prisma.BookingWhereInput = {
      status,
      ...(menu === 'CHANGED' && { AND: { OR: MENU_REQUEST_STATES.map(inState) } }),
      ...(menu === 'WAITING' && { AND: [inState('PENDING'), { status: { not: 'CANCELLED' } }] }),
      ...(search && { OR: [{ bookingNumber: contains }, { contactName: contains }, { contactPhone: { contains: search.replace(/\s/g, '') } }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({ where, orderBy: [{ eventDate: 'asc' }, { createdAt: 'asc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.booking.count({ where }),
    ]);
    return {
      page,
      pageSize: PAGE_SIZE,
      total,
      bookings: rows.map((row) => ({ ...toSummary(row), contactName: row.contactName, contactPhone: row.contactPhone })),
    };
  }

  @Get(':bookingNumber')
  @ApiOkResponse({ type: AdminBookingResponse })
  async get(@Param('bookingNumber') bookingNumber: string): Promise<AdminBookingResponse> {
    return this.withNotes(await this.bookings.find({ bookingNumber }));
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':bookingNumber')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a cancelled booking for which no payment was ever started' })
  async remove(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string): Promise<void> {
    const { id, status } = await this.bookings.find({ bookingNumber });
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.booking.deleteMany({ where: { id, status: 'CANCELLED', payments: { none: {} } } });
      if (count === 0) {
        throw new ConflictException({
          code: 'NOT_DELETABLE',
          message: status === 'CANCELLED' ? 'Payments belong to this booking, so it has to stay in your records.' : 'Cancel this booking first. Then you can delete it.',
        });
      }
      await this.audit.record(tx, user, { action: 'booking.deleted', entityType: 'booking', entityId: bookingNumber, before: { status } });
    });
  }

  @Patch(':bookingNumber/status')
  @ApiOperation({ summary: 'Move a booking on. Confirming checks the date and price again.' })
  @ApiOkResponse({ type: AdminBookingResponse })
  async updateStatus(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string, @Body() dto: UpdateStatusDto): Promise<AdminBookingResponse> {
    if (dto.status === 'CANCELLED' && !dto.note) {
      throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Give the customer a reason for the cancellation.' });
    }
    const booking = await this.bookings.find({ bookingNumber });
    await this.bookings.changeStatus(booking, dto.status, {
      changedById: user.id,
      note: dto.note,
      reason: dto.status === 'CANCELLED' ? dto.note : undefined,
    });
    return this.get(bookingNumber);
  }

  @Post(':bookingNumber/menu-request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve, alter or reject the menu changes a customer asked for, and set what they cost' })
  @ApiOkResponse({ type: AdminBookingResponse })
  async decideMenuRequest(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string, @Body() dto: DecideMenuRequestDto): Promise<AdminBookingResponse> {
    await this.menuRequests.decide(user, bookingNumber, dto);
    return this.get(bookingNumber);
  }

  @Post(':bookingNumber/delivery-charge')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set the delivery charge of a booking whose distance was not known, once and before payment' })
  @ApiOkResponse({ type: AdminBookingResponse })
  async setDeliveryCharge(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string, @Body() dto: SetDeliveryChargeDto): Promise<AdminBookingResponse> {
    await this.delivery.setCharge(user, bookingNumber, dto.charge);
    return this.get(bookingNumber);
  }

  @Post(':bookingNumber/notes')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add an internal note' })
  @ApiOkResponse({ type: AdminBookingResponse })
  async addNote(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string, @Body() dto: AddNoteDto): Promise<AdminBookingResponse> {
    const { id } = await this.bookings.find({ bookingNumber });
    await this.prisma.bookingNote.create({ data: { bookingId: id, authorId: user.id, body: dto.body } });
    return this.get(bookingNumber);
  }

  private async withNotes(booking: BookingRow): Promise<AdminBookingResponse> {
    const [notes, distanceKm] = await Promise.all([
      this.prisma.bookingNote.findMany({ where: { bookingId: booking.id }, orderBy: { createdAt: 'asc' }, include: { author: true } }),
      this.bookings.distanceTo(booking),
    ]);
    return {
      ...toBooking(booking),
      nextStatuses: isWaiting(booking) ? NEXT_STATUSES[booking.status].filter((status) => status === 'CANCELLED') : NEXT_STATUSES[booking.status],
      distanceKm,
      notes: notes.map((note) => ({ body: note.body, author: note.author?.email ?? null, at: note.createdAt.toISOString() })),
    };
  }
}
