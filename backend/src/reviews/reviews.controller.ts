import { Body, ConflictException, Controller, Get, NotFoundException, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Public, Roles, type AuthUser } from '../auth/access.js';
import { Text } from '../common/validators.js';
import { PrismaService } from '../prisma/prisma.service.js';

export class ReviewResponse {
  @ApiProperty() id!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty({ type: Number, nullable: true }) rating!: number | null;
  @ApiProperty() body!: string;
}

class WriteReviewDto {
  @ApiProperty({ description: 'Of a delivered booking or snack order' }) @Text() @IsNotEmpty() @MaxLength(20) number!: string;
  @ApiProperty({ description: 'As others will see it' }) @Text() @IsNotEmpty() @MaxLength(100) authorName!: string;
  @ApiProperty({ description: 'Out of 5' }) @IsInt() @Min(1) @Max(5) rating!: number;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(1000) body!: string;
}

class ReviewableResponse {
  @ApiProperty() number!: string;
  @ApiProperty({ example: 'Bagara Special' }) name!: string;
}

/** Hidden ones stay away from visitors. */
const SHOWN = {
  where: { status: 'APPROVED', isFeatured: true },
  orderBy: { createdAt: 'desc' },
  select: { id: true, authorName: true, rating: true, body: true },
} as const;

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'All reviews, newest first' })
  @ApiOkResponse({ type: [ReviewResponse] })
  all(): Promise<ReviewResponse[]> {
    // Far more than there will be for years. It only keeps the answer from growing without end.
    return this.prisma.review.findMany({ ...SHOWN, take: 1000 });
  }

  @Public()
  @Get('featured')
  @ApiOperation({ summary: 'The newest six, for the home page' })
  @ApiOkResponse({ type: [ReviewResponse] })
  featured(): Promise<ReviewResponse[]> {
    return this.prisma.review.findMany({ ...SHOWN, take: 6 });
  }
}

/** Customers write one review for each booking or order that reached them. It is public at once; the owner can hide it. */
@Roles('CUSTOMER')
@ApiTags('account')
@Controller('account/reviews')
export class CustomerReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('open')
  @ApiOperation({ summary: 'Delivered bookings and orders without a review, newest first' })
  @ApiOkResponse({ type: [ReviewableResponse] })
  async open(@CurrentUser() user: AuthUser): Promise<ReviewableResponse[]> {
    const where = { customerId: user.id, status: 'DELIVERED' } as const;
    const [bookings, orders] = await Promise.all([
      this.prisma.booking.findMany({ where: { ...where, review: null }, select: { bookingNumber: true, menuName: true, createdAt: true } }),
      this.prisma.snackOrder.findMany({ where: { ...where, reviews: { none: {} } }, select: { orderNumber: true, createdAt: true, items: { select: { productName: true } } } }),
    ]);
    return [
      ...bookings.map((b) => ({ number: b.bookingNumber, name: b.menuName, at: b.createdAt })),
      ...orders.map((o) => ({ number: o.orderNumber, name: [...new Set(o.items.map((item) => item.productName))].join(', '), at: o.createdAt })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map(({ number, name }) => ({ number, name }));
  }

  @Post()
  @ApiCreatedResponse({ type: ReviewResponse })
  write(@CurrentUser() user: AuthUser, @Body() { number, ...words }: WriteReviewDto): Promise<ReviewResponse> {
    return this.prisma.$transaction(async (tx) => {
      // The lock makes a second click wait, and then find the first review.
      await tx.$queryRaw`SELECT id FROM bookings WHERE booking_number = ${number} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM snack_orders WHERE order_number = ${number} FOR UPDATE`;
      const own = { customerId: user.id, status: 'DELIVERED' } as const;
      const booking = await tx.booking.findFirst({ where: { ...own, bookingNumber: number }, select: { id: true, review: { select: { id: true } } } });
      const order = booking ? null : await tx.snackOrder.findFirst({ where: { ...own, orderNumber: number }, select: { id: true, reviews: { select: { id: true } } } });
      if (!booking && !order) throw new NotFoundException({ code: 'NOT_DELIVERED', message: 'You can review an order once it is delivered.' });
      if (booking?.review || order?.reviews.length) throw new ConflictException({ code: 'ALREADY_REVIEWED', message: 'You have already reviewed this order. Thank you!' });
      return tx.review.create({ data: { ...words, customerId: user.id, bookingId: booking?.id, orderId: order?.id, status: 'APPROVED', isFeatured: true }, select: SHOWN.select });
    });
  }
}
