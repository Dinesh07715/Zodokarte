import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, Res } from '@nestjs/common';
import { ApiConflictResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, OptionalAuth, Roles, type AuthRequest, type AuthUser } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { AddItemDto, CartResponse, ReorderDto, ReorderResponse, SetPincodeDto, SetQuantityDto } from './cart.dto.js';
import { CartService } from './cart.service.js';

@OptionalAuth()
@ApiTags('cart')
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  @ApiOperation({ summary: 'The cart with current prices, stock and delivery' })
  @ApiOkResponse({ type: CartResponse })
  view(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response): Promise<CartResponse> {
    return this.cart.view(req, res);
  }

  @Post('items')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add packs to whatever is there' })
  @ApiOkResponse({ type: CartResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  add(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response, @Body() dto: AddItemDto): Promise<CartResponse> {
    return this.cart.add(req, res, dto.variantId, dto.quantity);
  }

  @Roles('CUSTOMER')
  @Post('reorder')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put the items of an earlier order in the cart, at current prices' })
  @ApiOkResponse({ type: ReorderResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  reorder(@CurrentUser() user: AuthUser, @Req() req: AuthRequest, @Res({ passthrough: true }) res: Response, @Body() dto: ReorderDto): Promise<ReorderResponse> {
    return this.cart.reorder(req, res, user.id, dto.orderNumber);
  }

  @Put('items/:variantId')
  @ApiOperation({ summary: 'Set how many packs' })
  @ApiOkResponse({ type: CartResponse })
  setQuantity(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: SetQuantityDto,
  ): Promise<CartResponse> {
    return this.cart.setQuantity(req, res, variantId, dto.quantity);
  }

  @Put('pincode')
  @ApiOperation({ summary: 'Where the order should go. Decides what can be sent and the charge.' })
  @ApiOkResponse({ type: CartResponse })
  setPincode(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response, @Body() dto: SetPincodeDto): Promise<CartResponse> {
    return this.cart.setPincode(req, res, dto.pincode);
  }
}
