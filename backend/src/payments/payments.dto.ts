import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { SHOWN_PURPOSES, type ShownPurpose } from './payment-rules.js';

/** Nine digits, or ZB- or ZS- on older ones; see newNumber. */
const IsReference = () => Matches(/^(?:[12]\d{8}|Z[BS]-?[\w-]{4,30})$/, { message: 'This is not a booking or order number.' });

export class ReferenceDto {
  @ApiProperty({ description: 'Booking or order number' }) @IsReference() reference!: string;
}
/** What Razorpay's window hands to the browser. Worth nothing until the signature is checked. */
export class ConfirmPaymentDto {
  @ApiProperty() @IsString() @MaxLength(100) razorpay_payment_id!: string;
  @ApiProperty() @IsString() @MaxLength(100) razorpay_order_id!: string;
  @ApiProperty() @Matches(/^[\da-f]{64}$/, { message: 'This is not a signature.' }) razorpay_signature!: string;
}
export class MockPaymentDto {
  @ApiProperty({ enum: ['SUCCEEDED', 'FAILED'] }) @IsIn(['SUCCEEDED', 'FAILED']) outcome!: 'SUCCEEDED' | 'FAILED';
}

export class PaymentAvailabilityResponse {
  @ApiProperty({ description: 'Customers can pay online' }) isAvailable!: boolean;
  @ApiProperty({ enum: ['LIVE', 'TEST', 'SIMULATED'], description: 'Anything but LIVE moves no money and must be labelled' }) mode!: 'LIVE' | 'TEST' | 'SIMULATED';
  @ApiProperty({ description: 'Minutes a new snack order waits for its payment' }) holdMinutes!: number;
  @ApiProperty({ description: 'false: the full amount is due as soon as a booking is sent' }) reviewBookingsFirst!: boolean;
}
export class DueResponse extends PaymentAvailabilityResponse {
  @ApiProperty({ enum: SHOWN_PURPOSES, nullable: true, description: 'null: nothing to pay now' }) purpose!: ShownPurpose | null;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Unpaid after this, the booking or order is cancelled' }) deadline!: string | null;
  @ApiProperty({ type: String, nullable: true, description: "The owner's own words on how to pay without online payment" }) instructions!: string | null;
}
export class PaymentRequestResponse {
  @ApiProperty() id!: string;
  @ApiProperty() amount!: string;
  @ApiProperty({ type: String, nullable: true }) deadline!: string | null;
  @ApiProperty({ type: Object, nullable: true, description: 'For Razorpay’s window; null when simulated' })
  razorpay!: { keyId: string; orderId: string; amountInPaise: number } | null;
}
export class PaymentResultResponse {
  @ApiProperty({ description: 'The money has arrived, as the provider confirms' }) isPaid!: boolean;
}
