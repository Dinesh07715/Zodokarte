import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { CreateOrderDto, OrderResponse, OrderSummaryResponse } from './orders.dto.js';
import { OrdersService } from './orders.service.js';

@Roles('CUSTOMER')
@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @ApiOperation({ summary: 'Order what is in the cart. Checks price, delivery and stock again and reserves the stock.' })
  @ApiCreatedResponse({ type: OrderResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto): Promise<OrderResponse> {
    return this.orders.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "The signed-in customer's snack orders" })
  @ApiOkResponse({ type: [OrderSummaryResponse] })
  list(@CurrentUser() user: AuthUser): Promise<OrderSummaryResponse[]> {
    return this.orders.listMine(user.id);
  }

  @Get(':orderNumber')
  @ApiOkResponse({ type: OrderResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  get(@CurrentUser() user: AuthUser, @Param('orderNumber') orderNumber: string): Promise<OrderResponse> {
    return this.orders.getMine(user.id, orderNumber);
  }

  @Post(':orderNumber/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel an order the kitchen has not accepted yet' })
  @ApiOkResponse({ type: OrderResponse })
  cancel(@CurrentUser() user: AuthUser, @Param('orderNumber') orderNumber: string): Promise<OrderResponse> {
    return this.orders.cancelMine(user.id, orderNumber);
  }
}
