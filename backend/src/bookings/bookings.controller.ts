import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles, type AuthUser } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { AvailabilityQuery, BookingResponse, BookingSummaryResponse, BookingWindowResponse, CheckEventDto, CheckEventResponse, CreateBookingDto, DayResponse, PriceDto, QuoteResponse, ReachDto, ReachResponse } from './bookings.dto.js';
import { BookingsService } from './bookings.service.js';

@Roles('CUSTOMER')
@ApiTags('bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Public()
  @Get('window')
  @ApiOperation({ summary: 'Whether online booking is open' })
  @ApiOkResponse({ type: BookingWindowResponse })
  window(): Promise<BookingWindowResponse> {
    return this.bookings.getWindow();
  }

  @Public()
  @Get('availability')
  @ApiOperation({ summary: 'Which dates and meals can take this many guests' })
  @ApiOkResponse({ type: [DayResponse] })
  availability(@Query() { from, days, guests }: AvailabilityQuery): Promise<DayResponse[]> {
    return this.bookings.getAvailability(from, days, guests);
  }

  @Public()
  @Post('check')
  @HttpCode(200)
  @ApiOperation({ summary: 'Whether an event can be booked: date, notice, capacity, guests and distance. Answers with the reason if not.' })
  @ApiOkResponse({ type: CheckEventResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  check(@Body() dto: CheckEventDto): Promise<CheckEventResponse> {
    return this.bookings.check(dto);
  }

  @Public()
  @Post('reach')
  @HttpCode(200)
  @ApiOperation({ summary: 'Whether we cater at an address, by its road distance. POST, so that where people live stays out of logs.' })
  @ApiOkResponse({ type: ReachResponse })
  reach(@Body() dto: ReachDto): Promise<ReachResponse> {
    return this.bookings.getReach(dto);
  }

  @Public()
  @Post('quote')
  @HttpCode(200)
  @ApiOperation({ summary: 'Price a menu with its changes, and the delivery to an address' })
  @ApiOkResponse({ type: QuoteResponse })
  quote(@Body() dto: PriceDto): Promise<QuoteResponse> {
    return this.bookings.quote(dto);
  }

  @Post()
  @ApiOperation({ summary: 'Request a booking. Checks availability and price again and reserves the place.' })
  @ApiCreatedResponse({ type: BookingResponse })
  @ApiConflictResponse({ type: ErrorResponse })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBookingDto): Promise<BookingResponse> {
    return this.bookings.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: "The signed-in customer's bookings" })
  @ApiOkResponse({ type: [BookingSummaryResponse] })
  list(@CurrentUser() user: AuthUser): Promise<BookingSummaryResponse[]> {
    return this.bookings.listMine(user.id);
  }

  @Get(':bookingNumber')
  @ApiOperation({ summary: 'One of their bookings, with its timeline' })
  @ApiOkResponse({ type: BookingResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  get(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string): Promise<BookingResponse> {
    return this.bookings.getMine(user.id, bookingNumber);
  }

  @Post(':bookingNumber/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Withdraw a request that is not confirmed yet' })
  @ApiOkResponse({ type: BookingResponse })
  cancel(@CurrentUser() user: AuthUser, @Param('bookingNumber') bookingNumber: string): Promise<BookingResponse> {
    return this.bookings.cancelMine(user.id, bookingNumber);
  }
}
