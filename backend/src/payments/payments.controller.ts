import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles, type AuthUser } from '../auth/access.js';
import { ConfirmPaymentDto, DueResponse, MockPaymentDto, PaymentAvailabilityResponse, PaymentRequestResponse, PaymentResultResponse, ReferenceDto } from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

@Roles('CUSTOMER')
@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Whether, and how, customers can pay online' })
  @ApiOkResponse({ type: PaymentAvailabilityResponse })
  status(): Promise<PaymentAvailabilityResponse> {
    return this.payments.availability();
  }

  @Get('due')
  @ApiOperation({ summary: 'What the customer can pay now for one booking or order' })
  @ApiOkResponse({ type: DueResponse })
  due(@CurrentUser() user: AuthUser, @Query() { reference }: ReferenceDto): Promise<DueResponse> {
    return this.payments.due(user.id, reference);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Open a payment for the amount that is due. The server decides how much.' })
  @ApiOkResponse({ type: PaymentRequestResponse })
  start(@CurrentUser() user: AuthUser, @Body() { reference }: ReferenceDto): Promise<PaymentRequestResponse> {
    return this.payments.start(user.id, reference);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify the signature from Razorpay’s window, then ask Razorpay' })
  @ApiOkResponse({ type: PaymentResultResponse })
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmPaymentDto): Promise<PaymentResultResponse> {
    return this.payments.confirm(user.id, id, dto);
  }

  @Post(':id/check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask the provider whether the money has arrived' })
  @ApiOkResponse({ type: PaymentResultResponse })
  check(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<PaymentResultResponse> {
    return this.payments.check(user.id, id);
  }

  @Post(':id/simulate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Development only: finish a simulated payment. Not found with a real provider.' })
  @ApiOkResponse({ type: PaymentResultResponse })
  simulate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() { outcome }: MockPaymentDto): Promise<PaymentResultResponse> {
    return this.payments.simulate(user.id, id, outcome);
  }
}
