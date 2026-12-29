import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Patch, Put, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { Paginated } from '../common/response.js';
import { IsIndianMobile, OptionalText, Text } from '../common/validators.js';
import { OrderStatus, type Prisma } from '../generated/prisma/client.js';
import { toOrder, toOrderSummary, type OrderRow } from '../orders/order.mapper.js';
import { NEXT_ORDER_STATUSES, WAITING_FOR_STAFF } from '../orders/order-rules.js';
import { OrderResponse, OrderSummaryResponse } from '../orders/orders.dto.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

const TO_ACCEPT = 'TO_ACCEPT';
class ListOrdersQuery {
  @ApiPropertyOptional({ enum: [TO_ACCEPT, ...Object.values(OrderStatus)] }) @IsOptional() @IsIn([TO_ACCEPT, ...Object.values(OrderStatus)]) status?: OrderStatus | typeof TO_ACCEPT;
  @ApiPropertyOptional({ description: 'Order number, name or phone' }) @OptionalText() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page = 1;
}
class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus }) @IsEnum(OrderStatus) status!: OrderStatus;
  @ApiPropertyOptional({ description: 'Shown to the customer. Required when cancelling.' }) @OptionalText() @IsOptional() @IsString() @MaxLength(500) note?: string;
}
/** Without city and PIN code: they decided the charge and what may be sent. */
class SaveDeliveryDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsIndianMobile() phone!: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(300) addressLine!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(200) landmark?: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(500) instructions?: string;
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
  @ApiProperty({ description: 'The delivery details can still change' }) canEditDelivery!: boolean;
}

const PAGE_SIZE = 25;
const IN_KITCHEN: OrderStatus[] = ['PLACED', 'PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_DISPATCH'];
const toAdminOrder = (order: OrderRow): AdminOrderResponse => ({ ...toOrder(order), nextStatuses: NEXT_ORDER_STATUSES[order.status], canEditDelivery: IN_KITCHEN.includes(order.status) });

@StaffOnly()
@ApiTags('admin')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Snack orders, longest waiting first' })
  @ApiOkResponse({ type: OrderListResponse })
  async list(@Query() { status, search, page }: ListOrdersQuery): Promise<OrderListResponse> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.SnackOrderWhereInput = {
      AND: status === TO_ACCEPT ? WAITING_FOR_STAFF : { status },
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

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Delete(':orderNumber')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a cancelled order for which no payment was ever started' })
  async remove(@CurrentUser() user: AuthUser, @Param('orderNumber') orderNumber: string): Promise<void> {
    const { id, status } = await this.orders.find({ orderNumber });
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.snackOrder.deleteMany({ where: { id, status: 'CANCELLED', payments: { none: {} } } });
      if (count === 0) {
        throw new ConflictException({
          code: 'NOT_DELETABLE',
          message: status === 'CANCELLED' ? 'Payments belong to this order, so it has to stay in your records.' : 'Cancel this order first. Then you can delete it.',
        });
      }
      await this.audit.record(tx, user, { action: 'order.deleted', entityType: 'order', entityId: orderNumber, before: { status } });
    });
  }

  @Put(':orderNumber/delivery')
  @ApiOperation({ summary: 'Correct who receives it and where, until it leaves the kitchen' })
  @ApiOkResponse({ type: AdminOrderResponse })
  async saveDelivery(@CurrentUser() user: AuthUser, @Param('orderNumber') orderNumber: string, @Body() dto: SaveDeliveryDto): Promise<AdminOrderResponse> {
    const before = await this.orders.find({ orderNumber });
    const data = {
      contactName: dto.name,
      contactPhone: dto.phone,
      addressLine: dto.addressLine,
      landmark: dto.landmark ?? null,
      deliveryInstructions: dto.instructions ?? null,
      // The place on the map belongs to the address it was chosen for.
      ...(dto.addressLine !== before.addressLine && { placeId: null, latitude: null, longitude: null }),
    };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.snackOrder.updateMany({ where: { orderNumber, status: { in: IN_KITCHEN } }, data });
      if (count === 0) throw new ConflictException({ code: 'ORDER_LEFT', message: 'This order has left the kitchen or is cancelled, so its delivery details can no longer change.' });
      const { contactName, contactPhone, addressLine, landmark, deliveryInstructions } = before;
      await this.audit.record(tx, user, { action: 'order.delivery_changed', entityType: 'order', entityId: orderNumber, before: { contactName, contactPhone, addressLine, landmark, deliveryInstructions }, after: data });
    });
    return this.get(orderNumber);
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
