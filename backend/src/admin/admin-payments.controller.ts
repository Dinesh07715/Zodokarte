import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { money, Paginated } from '../common/response.js';
import { IsMoney, OptionalText, Text } from '../common/validators.js';
import { PaymentProvider, PaymentStatus, TransactionStatus, TransactionType, type Prisma } from '../generated/prisma/client.js';
import { PaymentLedger } from '../payments/payment-ledger.service.js';
import { SHOWN_PURPOSES, shownPurpose, type ShownPurpose } from '../payments/payment-rules.js';
import { ReferenceDto } from '../payments/payments.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

const METHODS = ['cash', 'upi', 'bank transfer', 'card'] as const;

class ListPaymentsQuery {
  @ApiPropertyOptional({ enum: PaymentStatus }) @IsOptional() @IsEnum(PaymentStatus) status?: PaymentStatus;
  @ApiPropertyOptional({ description: 'Booking or order number, name, phone or provider reference' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class RecordPaymentDto extends ReferenceDto {
  @ApiProperty({ description: 'Made by the browser; the same id is recorded once' }) @IsUUID() id!: string;
  @ApiProperty({ example: '500.00' }) @IsMoney() amount!: string;
  @ApiProperty({ enum: METHODS }) @IsIn(METHODS) method!: (typeof METHODS)[number];
}
class RefundDto {
  @ApiProperty({ description: 'Made by the browser; the same id is refunded once' }) @IsUUID() id!: string;
  @ApiProperty({ example: '500.00' }) @IsMoney() amount!: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(500) reason!: string;
}
class TransactionResponse {
  @ApiProperty({ enum: TransactionType }) type!: TransactionType;
  @ApiProperty({ enum: TransactionStatus }) status!: TransactionStatus;
  @ApiProperty() amount!: string;
  @ApiProperty({ type: String, nullable: true, description: 'The provider’s payment or refund id' }) providerRef!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Why it failed, or why money went back' }) note!: string | null;
  @ApiProperty() at!: string;
}
class AdminPaymentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Booking or order number' }) reference!: string;
  @ApiProperty() contactName!: string;
  @ApiProperty() contactPhone!: string;
  @ApiProperty({ enum: SHOWN_PURPOSES }) purpose!: ShownPurpose;
  @ApiProperty({ enum: PaymentProvider }) provider!: PaymentProvider;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiProperty({ type: String, nullable: true }) method!: string | null;
  @ApiProperty() amount!: string;
  @ApiProperty() refundedAmount!: string;
  @ApiProperty({ description: 'Of the whole booking or order' }) totalAmount!: string;
  @ApiProperty({ description: 'Still to be paid for the whole booking or order' }) balanceAmount!: string;
  @ApiProperty() at!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Who recorded a payment made in person' }) recordedBy!: string | null;
  @ApiProperty({ type: [TransactionResponse] }) transactions!: TransactionResponse[];
}
class PaymentListResponse extends Paginated {
  @ApiProperty({ type: [AdminPaymentResponse] }) payments!: AdminPaymentResponse[];
}

const PAGE_SIZE = 25;
const target = { contactName: true, contactPhone: true, totalAmount: true, amountPaid: true } as const;
const include = {
  booking: { select: { bookingNumber: true, advanceAmount: true, ...target } },
  order: { select: { orderNumber: true, ...target } },
  recordedBy: { select: { email: true } },
  transactions: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PaymentInclude;

function toResponse(p: Prisma.PaymentGetPayload<{ include: typeof include }>): AdminPaymentResponse {
  const { contactName, contactPhone, totalAmount, amountPaid } = (p.booking ?? p.order)!; // One of them always exists (CHECK).
  return {
    id: p.id,
    reference: p.booking?.bookingNumber ?? p.order?.orderNumber ?? '',
    contactName,
    contactPhone,
    purpose: shownPurpose(p.purpose, p.booking),
    provider: p.provider,
    status: p.status,
    method: p.method,
    amount: money(p.amount),
    refundedAmount: money(p.refundedAmount),
    totalAmount: money(totalAmount),
    balanceAmount: money(totalAmount.sub(amountPaid)),
    at: (p.paidAt ?? p.createdAt).toISOString(),
    recordedBy: p.recordedBy?.email ?? null,
    transactions: p.transactions.map((t) => ({ type: t.type, status: t.status, amount: money(t.amount), providerRef: t.providerRef, note: t.failureReason ?? t.reason, at: t.createdAt.toISOString() })),
  };
}

@StaffOnly()
@ApiTags('admin')
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: PaymentLedger,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Payments, newest first' })
  @ApiOkResponse({ type: PaymentListResponse })
  async list(@Query() { status, search, page }: ListPaymentsQuery): Promise<PaymentListResponse> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const contact = [{ contactName: contains }, { contactPhone: { contains: search?.replace(/\s/g, '') } }];
    const where: Prisma.PaymentWhereInput = {
      status,
      ...(search && {
        OR: [
          { booking: { OR: [{ bookingNumber: contains }, ...contact] } },
          { order: { OR: [{ orderNumber: contains }, ...contact] } },
          { providerOrderId: search },
          { transactions: { some: { providerRef: search } } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.payment.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      this.prisma.payment.count({ where }),
    ]);
    return { page, pageSize: PAGE_SIZE, total, payments: rows.map(toResponse) };
  }

  @Get(':id')
  @ApiOkResponse({ type: AdminPaymentResponse })
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminPaymentResponse> {
    const payment = await this.prisma.payment.findUnique({ where: { id }, include });
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'We could not find this payment.' });
    return toResponse(payment);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Record cash or a transfer that has been received' })
  @ApiOkResponse({ type: AdminPaymentResponse })
  async record(@CurrentUser() user: AuthUser, @Body() dto: RecordPaymentDto): Promise<AdminPaymentResponse> {
    await this.ledger.recordOffline(dto, user.id, (tx, entityId) =>
      this.audit.record(tx, user, { action: 'payment.recorded', entityType: 'payment', entityId, after: { reference: dto.reference, amount: dto.amount, method: dto.method } }),
    );
    return this.get(dto.id);
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Post(':id/refunds')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give money back, in full or in part. For payments made in person this only records it.' })
  @ApiOkResponse({ type: AdminPaymentResponse })
  async refund(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundDto): Promise<AdminPaymentResponse> {
    await this.ledger.refund(id, dto.id, dto.amount, dto.reason, (tx) =>
      this.audit.record(tx, user, { action: 'payment.refunded', entityType: 'payment', entityId: id, after: { amount: dto.amount, reason: dto.reason } }),
    );
    return this.get(id);
  }
}
