import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, MaxLength, MinLength } from 'class-validator';
import { IsDay, Text } from '../common/validators.js';
import { MealSlot } from '../generated/prisma/client.js';

export class ReportQuery {
  @ApiProperty({ example: '2026-12-01' }) @IsDay() from!: string;
  @ApiProperty({ example: '2026-12-31', description: 'Included. At most a year after `from`.' }) @IsDay() to!: string;
}
export class SearchQuery {
  @ApiProperty() @Text() @IsNotEmpty() @MinLength(2) @MaxLength(100) q!: string;
}

export class AttentionResponse {
  @ApiProperty({ description: 'Booking requests to look at' }) bookings!: number;
  @ApiProperty({ description: 'Snack orders to accept' }) orders!: number;
  @ApiProperty({ description: 'People waiting for a call' }) callbacks!: number;
  @ApiProperty() failedMessages!: number;
  @ApiProperty({ description: 'Packs on sale with nothing left to sell' }) soldOut!: number;
}
export class EventResponse {
  @ApiProperty() bookingNumber!: string;
  @ApiProperty() date!: string;
  @ApiProperty({ enum: MealSlot }) slot!: MealSlot;
  @ApiProperty() guestCount!: number;
  @ApiProperty() menuName!: string;
  @ApiProperty() contactName!: string;
  @ApiProperty() city!: string;
}
export class ActivityResponse {
  @ApiProperty({ enum: ['BOOKING', 'ORDER', 'CALLBACK'] }) kind!: 'BOOKING' | 'ORDER' | 'CALLBACK';
  @ApiProperty({ description: 'Its number, or the id of a callback request' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null: the customer’s payment or the system' }) by!: string | null;
  @ApiProperty() at!: string;
}
class BookingCountsResponse {
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'Not yet looked at, or waiting for the advance' }) pending!: number;
  @ApiProperty({ description: 'Confirmed and not yet delivered' }) confirmed!: number;
}
class OrderCountsResponse {
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'Not yet delivered or cancelled' }) open!: number;
}
class MoneyResponse {
  @ApiProperty() revenueThisMonth!: string;
  @ApiProperty() revenueTotal!: string;
  @ApiProperty({ description: 'Unpaid on confirmed bookings and accepted orders' }) outstanding!: string;
}
export class DashboardResponse {
  @ApiProperty() today!: string;
  @ApiProperty({ type: BookingCountsResponse }) bookings!: BookingCountsResponse;
  @ApiProperty({ type: OrderCountsResponse }) orders!: OrderCountsResponse;
  @ApiProperty({ type: MoneyResponse, nullable: true, description: 'null for the STAFF role' }) money!: MoneyResponse | null;
  @ApiProperty({ type: [EventResponse] }) todaysEvents!: EventResponse[];
  @ApiProperty({ type: [EventResponse] }) upcoming!: EventResponse[];
  @ApiProperty({ type: [ActivityResponse] }) activity!: ActivityResponse[];
}

export class MoneyByPeriodResponse {
  @ApiProperty({ description: 'YYYY-MM-DD or YYYY-MM' }) period!: string;
  @ApiProperty({ description: 'Received less refunded; can be negative' }) catering!: string;
  @ApiProperty() snacks!: string;
}
class BookingTotalsResponse {
  @ApiProperty({ description: 'Without cancelled ones' }) count!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() guests!: number;
  @ApiProperty() value!: string;
}
class OrderTotalsResponse {
  @ApiProperty({ description: 'Without cancelled ones' }) count!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() packs!: number;
  @ApiProperty() value!: string;
}
class PopularMenuResponse {
  @ApiProperty() name!: string;
  @ApiProperty() bookings!: number;
  @ApiProperty() guests!: number;
  @ApiProperty() value!: string;
}
class PopularProductResponse {
  @ApiProperty() name!: string;
  @ApiProperty() packs!: number;
  @ApiProperty() value!: string;
}
export class OutstandingResponse {
  @ApiProperty() reference!: string;
  @ApiProperty() name!: string;
  @ApiProperty() phone!: string;
  @ApiProperty({ description: 'Of the event, or when the order was placed' }) date!: string;
  @ApiProperty() total!: string;
  @ApiProperty() balance!: string;
}
export class ReportResponse extends ReportQuery {
  @ApiProperty({ type: [MoneyByPeriodResponse] }) days!: MoneyByPeriodResponse[];
  @ApiProperty({ type: [MoneyByPeriodResponse], description: 'The 12 months up to the end of the range' }) months!: MoneyByPeriodResponse[];
  @ApiProperty({ type: BookingTotalsResponse, description: 'Made in the range, whenever the event is' }) bookings!: BookingTotalsResponse;
  @ApiProperty({ type: OrderTotalsResponse }) orders!: OrderTotalsResponse;
  @ApiProperty({ type: [PopularMenuResponse] }) menus!: PopularMenuResponse[];
  @ApiProperty({ type: [PopularProductResponse] }) products!: PopularProductResponse[];
  @ApiProperty({ type: [OutstandingResponse], description: 'As of now, whatever the range. At most 100.' }) outstanding!: OutstandingResponse[];
}
export class SearchHitResponse {
  @ApiProperty({ enum: ['BOOKING', 'ORDER', 'CUSTOMER'] }) kind!: 'BOOKING' | 'ORDER' | 'CUSTOMER';
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() detail!: string;
}
