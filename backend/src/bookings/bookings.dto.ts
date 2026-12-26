import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { ContactDto, VenueDto } from '../common/contact.dto.js';
import { IsDay, IsPincode, IsPlaceId, OptionalText } from '../common/validators.js';
import { BookingStatus, ChargeType, CustomizationType, MealSlot } from '../generated/prisma/client.js';

export class AvailabilityQuery {
  @ApiProperty({ example: '2026-12-28' }) @IsDay() from!: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(42) days!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) guests!: number;
}

export class QuoteDto {
  @ApiProperty({ example: 'festive-veg-spread' }) @IsString() @MaxLength(200) menuSlug!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(100_000) guestCount!: number;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true }) swapOptionIds!: string[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true }) addonIds!: string[];
}

const IsClock = () => Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: '$property must be a time such as 12:30.' });

/** Times on the day of the event, on the kitchen's clock. */
export class ScheduleDto {
  @ApiProperty({ example: '11:30', description: 'When the event itself begins' }) @IsClock() eventStart!: string;
  @ApiProperty({ example: '12:00', description: 'When the food should arrive. Lies in the delivery times of the meal.' }) @IsClock() delivery!: string;
  @ApiProperty({ example: '13:00', description: 'When the guests eat' }) @IsClock() serving!: string;
  @ApiPropertyOptional({ example: '12:15', description: 'When the food can be set up, if anything needs setting up' }) @OptionalText() @IsOptional() @IsClock() setup?: string;
}

export class ReachDto {
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'The suggestion the customer chose; see /places' }) @IsOptional() @IsPlaceId() placeId?: string;
}

export class CheckEventDto {
  @ApiProperty({ example: '2026-12-28' }) @IsDay() eventDate!: string;
  @ApiProperty({ enum: MealSlot }) @IsEnum(MealSlot) slot!: MealSlot;
  @ApiProperty() @IsInt() @Min(1) @Max(100_000) guestCount!: number;
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'The suggestion the customer chose; see /places' }) @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ type: ScheduleDto }) @IsOptional() @ValidateNested() @Type(() => ScheduleDto) schedule?: ScheduleDto;
}

export class NeedsDto {
  @ApiProperty() @IsBoolean() lessSpice!: boolean;
  @ApiProperty() @IsBoolean() jainFood!: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() hasLiftAccess?: boolean;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(50) floorNumber?: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(300) parkingInfo?: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(1000) instructions?: string;
}

export class CreateBookingDto extends QuoteDto {
  @ApiProperty({ description: 'New for each booking attempt; repeating it returns the same booking' }) @IsUUID() idempotencyKey!: string;
  @ApiProperty({ example: '2026-12-28' }) @IsDay() eventDate!: string;
  @ApiProperty({ enum: MealSlot }) @IsEnum(MealSlot) slot!: MealSlot;
  @ApiProperty({ type: ScheduleDto }) @ValidateNested() @Type(() => ScheduleDto) @IsNotEmpty() schedule!: ScheduleDto;
  @ApiPropertyOptional({ deprecated: true, description: 'No longer used. Accepted from pages opened before it was removed, and ignored.' }) @IsOptional() eventType?: unknown;
  @ApiProperty({ type: ContactDto }) @ValidateNested() @Type(() => ContactDto) @IsNotEmpty() contact!: ContactDto;
  @ApiProperty({ type: VenueDto }) @ValidateNested() @Type(() => VenueDto) @IsNotEmpty() venue!: VenueDto;
  @ApiProperty({ type: NeedsDto }) @ValidateNested() @Type(() => NeedsDto) @IsNotEmpty() needs!: NeedsDto;
  @ApiProperty({ example: '12000.00', description: 'The total the customer saw. Never used as the price: the booking is refused if it differs from ours.' })
  @Matches(/^\d{1,10}\.\d{2}$/)
  expectedTotal!: string;
  @ApiProperty({ description: 'The customer accepted the cancellation policy' }) @Equals(true, { message: 'Please accept the cancellation policy.' }) acceptedPolicy!: boolean;
}

export class SlotResponse {
  @ApiProperty({ enum: MealSlot }) slot!: MealSlot;
  @ApiProperty({ enum: ['AVAILABLE', 'FULL', 'CLOSED', 'TOO_SOON', 'TOO_FAR', 'NOT_OFFERED'] }) status!: string;
}
export class DayResponse {
  @ApiProperty() date!: string;
  @ApiProperty({ type: [SlotResponse] }) slots!: SlotResponse[];
}
export class BookingWindowResponse {
  @ApiProperty() isOpen!: boolean;
  @ApiProperty({ description: 'Today in the business time zone' }) today!: string;
}

export class CheckEventResponse {
  @ApiProperty({ description: 'false: the owner has set no distance limit, so staff check the address before confirming' }) isDeliveryChecked!: boolean;
}

export class ReachResponse {
  @ApiProperty({ enum: ['REACHABLE', 'CHECKED_BY_HAND', 'OUTSIDE', 'UNKNOWN'], description: 'CHECKED_BY_HAND: the owner has set no distance limit, so staff look at each address' }) status!: string;
  @ApiProperty({ description: 'For the customer' }) message!: string;
}

export class QuoteLineResponse {
  @ApiProperty({ enum: CustomizationType }) type!: CustomizationType;
  @ApiProperty({ type: String, nullable: true }) replacedName!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ChargeType }) chargeType!: ChargeType;
  @ApiProperty() unitPrice!: string;
  @ApiProperty() totalPrice!: string;
}
export class PriceResponse {
  @ApiProperty() basePricePerPerson!: string;
  @ApiProperty() pricePerPerson!: string;
  @ApiProperty() additionalCharges!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() advanceAmount!: string;
  @ApiProperty({ type: [QuoteLineResponse] }) lines!: QuoteLineResponse[];
}
export class QuoteResponse extends PriceResponse {
  @ApiProperty() balanceAmount!: string;
  @ApiProperty({ type: [String], description: 'What is served, after the changes' }) dishes!: string[];
}

export class TimelineEntryResponse {
  @ApiProperty({ enum: BookingStatus }) status!: BookingStatus;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty() at!: string;
}
export class BookingSummaryResponse {
  @ApiProperty() bookingNumber!: string;
  @ApiProperty({ enum: BookingStatus }) status!: BookingStatus;
  @ApiProperty() eventDate!: string;
  @ApiProperty({ enum: MealSlot }) slot!: MealSlot;
  @ApiProperty() guestCount!: number;
  @ApiProperty() menuName!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() advanceAmount!: string;
  @ApiProperty({ description: 'Net of refunds. Only payments the server has verified, or staff have recorded.' }) amountPaid!: string;
}
export class ScheduleResponse {
  @ApiProperty() eventStart!: string;
  @ApiProperty() delivery!: string;
  @ApiProperty() serving!: string;
  @ApiProperty({ type: String, nullable: true }) setup!: string | null;
}
export class BookedCourseResponse {
  @ApiProperty() name!: string;
  @ApiProperty({ type: [String] }) dishes!: string[];
}
export class BookingResponse extends BookingSummaryResponse {
  @ApiProperty() startsAt!: string;
  @ApiProperty() endsAt!: string;
  @ApiProperty({ type: ScheduleResponse, nullable: true, description: 'Instants. null: booked before these times were asked' }) schedule!: ScheduleResponse | null;
  @ApiProperty({ type: ContactDto }) contact!: ContactDto;
  @ApiProperty({ type: VenueDto }) venue!: VenueDto;
  @ApiProperty({ type: NeedsDto }) needs!: NeedsDto;
  @ApiProperty({ type: [BookedCourseResponse] }) courses!: BookedCourseResponse[];
  @ApiProperty({ type: PriceResponse }) price!: PriceResponse;
  @ApiProperty() balanceAmount!: string;
  @ApiProperty() cancellationPolicy!: string;
  @ApiProperty({ type: String, nullable: true }) cancellationReason!: string | null;
  @ApiProperty({ type: [TimelineEntryResponse] }) timeline!: TimelineEntryResponse[];
  @ApiProperty() canCancel!: boolean;
}
