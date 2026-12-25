import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { toSummary } from '../bookings/booking.mapper.js';
import { BookingSummaryResponse } from '../bookings/bookings.dto.js';
import { Paginated } from '../common/response.js';
import { OptionalText } from '../common/validators.js';
import { UserStatus, type Prisma } from '../generated/prisma/client.js';
import { toOrderSummary } from '../orders/order.mapper.js';
import { OrderSummaryResponse } from '../orders/orders.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

class ListCustomersQuery {
  @ApiPropertyOptional({ enum: UserStatus }) @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @ApiPropertyOptional({ description: 'Name, phone or email' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class SetCustomerStatusDto {
  @ApiProperty({ enum: UserStatus, description: 'SUSPENDED: signed out everywhere and cannot sign in' }) @IsEnum(UserStatus) status!: UserStatus;
}
class CustomerSummaryResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ enum: UserStatus }) status!: UserStatus;
  @ApiProperty() bookingCount!: number;
  @ApiProperty() orderCount!: number;
  @ApiProperty() since!: string;
}
class CustomerListResponse extends Paginated {
  @ApiProperty({ type: [CustomerSummaryResponse] }) customers!: CustomerSummaryResponse[];
}
class CustomerResponse extends CustomerSummaryResponse {
  @ApiProperty({ type: String, nullable: true }) lastSignIn!: string | null;
  @ApiProperty({ type: [String] }) addresses!: string[];
  @ApiProperty({ type: [BookingSummaryResponse], description: 'The latest 25' }) bookings!: BookingSummaryResponse[];
  @ApiProperty({ type: [OrderSummaryResponse], description: 'The latest 25' }) orders!: OrderSummaryResponse[];
}

const PAGE_SIZE = 25;
const include = { profile: true, _count: { select: { bookings: true, orders: true } } } satisfies Prisma.UserInclude;
const toCustomer = (user: Prisma.UserGetPayload<{ include: typeof include }>): CustomerSummaryResponse => ({
  id: user.id,
  name: user.profile?.fullName ?? null,
  phone: user.phone,
  email: user.profile?.contactEmail ?? null,
  status: user.status,
  bookingCount: user._count.bookings,
  orderCount: user._count.orders,
  since: user.createdAt.toISOString(),
});

@StaffOnly()
@ApiTags('admin')
@Controller('admin/customers')
export class AdminCustomersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'People who have signed in, newest first' })
  @ApiOkResponse({ type: CustomerListResponse })
  async list(@Query() { status, search, page }: ListCustomersQuery): Promise<CustomerListResponse> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.UserWhereInput = {
      role: 'CUSTOMER',
      deletedAt: null,
      status,
      ...(search && { OR: [{ phone: { contains: search.replace(/\s/g, '') } }, { profile: { fullName: contains } }, { profile: { contactEmail: contains } }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.user.count({ where }),
    ]);
    return { page, pageSize: PAGE_SIZE, total, customers: rows.map(toCustomer) };
  }

  @Get(':id')
  @ApiOkResponse({ type: CustomerResponse })
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<CustomerResponse> {
    const latest = { orderBy: { createdAt: 'desc' as const }, take: PAGE_SIZE };
    const user = await this.prisma.user.findFirst({
      where: { id, role: 'CUSTOMER', deletedAt: null },
      include: { ...include, addresses: { where: { deletedAt: null }, orderBy: { isDefault: 'desc' } }, bookings: latest, orders: { ...latest, include: { items: true } } },
    });
    if (!user) throw new NotFoundException({ code: 'CUSTOMER_NOT_FOUND', message: 'This customer does not exist.' });
    return {
      ...toCustomer(user),
      lastSignIn: user.lastLoginAt?.toISOString() ?? null,
      addresses: user.addresses.map((a) => [a.line1, a.line2, a.landmark, `${a.city} ${a.pincode}`].filter(Boolean).join(', ')),
      bookings: user.bookings.map(toSummary),
      orders: user.orders.map(toOrderSummary),
    };
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Patch(':id/status')
  @ApiOperation({ summary: 'Suspend an account, or let it in again. Its bookings and orders stay as they are.' })
  @ApiOkResponse({ type: CustomerResponse })
  async setStatus(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { status }: SetCustomerStatusDto): Promise<CustomerResponse> {
    const before = await this.get(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status } });
      if (status === 'SUSPENDED') await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, actor, { action: 'customer.status_changed', entityType: 'user', entityId: id, before: { status: before.status }, after: { status } });
    });
    return this.get(id);
  }
}
