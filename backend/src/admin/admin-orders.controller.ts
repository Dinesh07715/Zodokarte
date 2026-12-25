import { BadRequestException, Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, StaffOnly, type AuthUser } from '../auth/access.js';
import { Paginated } from '../common/response.js';
import { OptionalText } from '../common/validators.js';
import { OrderStatus } from '../generated/prisma/client.js';
import { toOrder, toOrderSummary, type OrderRow } from '../orders/order.mapper.js';
import { NEXT_ORDER_STATUSES } from '../orders/order-rules.js';
import { OrderResponse, OrderSummaryResponse } from '../orders/orders.dto.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

class ListOrdersQuery {
  @ApiPropertyOptional({ enum: OrderStatus }) @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @ApiPropertyOptional({ description: 'Order number, name or phone' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus }) @IsEnum(OrderStatus) status!: OrderStatus;
  @ApiPropertyOptional({ description: 'Shown to the customer. Required when cancelling.' }) @OptionalText() @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class AdminOrderSummaryResponse extends OrderSummaryResponse {
  @ApiProperty() contactName!: string;
  @ApiProperty() contactPhone!: string;
  @ApiProperty() pincode!: string;
}
class OrderListResponse extends Paginated {
  @ApiProperty({ type: [AdminOrderSummaryResponse] }) orders!: AdminOrderSummaryResponse[];
}
class AdminOrderResponse extends OrderResponse {
  @ApiProperty({ enum: OrderStatus, isArray: true }) nextStatuses!: OrderStatus[];
}

const PAGE_SIZE = 25;
const toAdminOrder = (order: OrderRow): AdminOrderResponse => ({ ...toOrder(order), nextStatuses: NEXT_ORDER_STATUSES[order.status] });

@StaffOnly()
@ApiTags('admin')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Snack orders, longest waiting first' })
  @ApiOkResponse({ type: OrderListResponse })
  async list(@Query() { status, search, page }: ListOrdersQuery): Promise<OrderListResponse> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const where = {
      status,
      ...(search && { OR: [{ orderNumber: contains }, { contactName: contains }, { contactPhone: { contains: search.replace(/\s/g, '') } }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.snackOrder.findMany({ where, orderBy: { createdAt: 'asc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include: { items: true } }),
      this.prisma.snackOrder.count({ where }),
    ]);
    return {
      page,
      pageSize: PAGE_SIZE,
      total,
      orders: rows.map((row) => ({ ...toOrderSummary(row), contactName: row.contactName, contactPhone: row.contactPhone, pincode: row.pincode })),
    };
  }

  @Get(':orderNumber')
  @ApiOkResponse({ type: AdminOrderResponse })
  async get(@Param('orderNumber') orderNumber: string): Promise<AdminOrderResponse> {
    return toAdminOrder(await this.orders.find({ orderNumber }));
  }

  @Patch(':orderNumber/status')
  @ApiOperation({ summary: 'Move an order on. Dispatching takes the packs out of stock.' })
  @ApiOkResponse({ type: AdminOrderResponse })
  async updateStatus(@CurrentUser() user: AuthUser, @Param('orderNumber') orderNumber: string, @Body() { status, note }: UpdateOrderStatusDto): Promise<AdminOrderResponse> {
    if (status === 'CANCELLED' && !note) throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Give the customer a reason for the cancellation.' });
    const order = await this.orders.find({ orderNumber });
    return toAdminOrder(await this.orders.changeStatus(order, status, { changedById: user.id, note }));
  }
}
