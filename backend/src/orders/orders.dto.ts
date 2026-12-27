import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { Equals, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { ContactDto, ContactResponse, VenueDto } from '../common/contact.dto.js';
import { OptionalText } from '../common/validators.js';
import { OrderStatus, PackagingType } from '../generated/prisma/client.js';

export class CreateOrderDto {
  @ApiProperty({ description: 'New for each attempt; repeating it returns the same order' }) @IsUUID() idempotencyKey!: string;
  @ApiProperty({ type: ContactDto }) @ValidateNested() @Type(() => ContactDto) @IsNotEmpty() contact!: ContactDto;
  @ApiProperty({ type: VenueDto, description: "The PIN code must be the cart's" }) @ValidateNested() @Type(() => VenueDto) @IsNotEmpty() address!: VenueDto;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(500) instructions?: string;
  @ApiProperty({ example: '540.00', description: 'The total the customer saw. Never used as the price: the order is refused if it differs from ours.' })
  @Matches(/^\d{1,10}\.\d{2}$/)
  expectedTotal!: string;
  @ApiProperty() @Equals(true, { message: 'Please accept the cancellation policy.' }) acceptedPolicy!: boolean;
}

export class OrderSummaryResponse {
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty() placedAt!: string;
  @ApiProperty() itemCount!: number;
  @ApiProperty() totalAmount!: string;
  @ApiProperty({ description: 'Net of refunds. Only payments the server has verified, or staff have recorded.' }) amountPaid!: string;
}
export class OrderItemResponse {
  @ApiProperty() name!: string;
  @ApiProperty() pack!: string;
  @ApiProperty({ enum: PackagingType }) packaging!: PackagingType;
  @ApiProperty() unitPrice!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() lineTotal!: string;
}
export class OrderTimelineEntryResponse {
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty() at!: string;
}
export class OrderResponse extends OrderSummaryResponse {
  @ApiProperty({ type: ContactResponse }) contact!: ContactResponse;
  @ApiProperty({ type: VenueDto }) address!: VenueDto;
  @ApiProperty({ type: String, nullable: true }) instructions!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'By road' }) distanceKm!: number | null;
  @ApiProperty({ type: [OrderItemResponse] }) items!: OrderItemResponse[];
  @ApiProperty() subtotal!: string;
  @ApiProperty() deliveryCharge!: string;
  @ApiProperty() balanceAmount!: string;
  @ApiProperty() cancellationPolicy!: string;
  @ApiProperty({ type: String, nullable: true }) cancellationReason!: string | null;
  @ApiProperty({ type: [OrderTimelineEntryResponse] }) timeline!: OrderTimelineEntryResponse[];
  @ApiProperty() canCancel!: boolean;
}
