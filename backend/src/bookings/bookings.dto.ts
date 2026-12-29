import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested,
} from 'class-validator';
import { MEALS, type Meal } from '../common/meals.js';
import { ContactDto, VenueDto } from '../common/contact.dto.js';
import { IsCoordinate, IsDay, IsMoney, IsPincode, IsPlaceId, OptionalText, Text } from '../common/validators.js';
import { ALL_DELIVERY_SLOTS, DELIVERY_SLOTS, type DeliverySlot } from './booking-rules.js';
import { MENU_REQUEST_STATES, type MenuRequestState } from './menu-request.js';
import { ONION_PREFERENCES, type OnionPreference } from './booking.mapper.js';
import { BookingStatus, ChargeType, CustomizationType } from '../generated/prisma/client.js';

export class AvailabilityQuery {
  @ApiProperty({ example: '2026-12-28' }) @IsDay() from!: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(42) days!: number;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) guests!: number;
}

/** Dishes of the customer's own choice, in place of a menu. Staff set the price. */
export class OwnMenuDto {
  @ApiProperty({ type: [String], description: 'Dishes of the kitchen, by name; see /catering/dishes' }) @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(200, { each: true }) dishes!: string[];
  @ApiProperty({ type: [String], description: 'Dishes that are not on the kitchen’s list' }) @IsArray() @ArrayMaxSize(20) @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v)) : value)) @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(100, { each: true }) others!: string[];
}

export class QuoteDto {
  @ApiPropertyOptional({ example: 'festive-veg-spread', description: 'Needed unless `ownMenu` is given' }) @ValidateIf((dto: QuoteDto) => !dto.ownMenu) @IsString() @MaxLength(200) menuSlug?: string;
  @ApiPropertyOptional({ type: OwnMenuDto, description: 'In place of `menuSlug`. The food has no price until staff set one: the total is that of the delivery alone.' }) @IsOptional() @ValidateNested() @Type(() => OwnMenuDto) ownMenu?: OwnMenuDto;
  @ApiProperty() @IsInt() @Min(1) @Max(100_000) guestCount!: number;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true }) swapOptionIds!: string[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true }) addonIds!: string[];
}

export class PriceDto extends QuoteDto {
  @ApiPropertyOptional({ example: '500050', description: 'Where it goes. Without it the price is that of the food alone' }) @IsOptional() @IsPincode() pincode?: string;
  @ApiPropertyOptional() @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ description: 'The exact point, which wins over the place' }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
}

const IsDeliverySlot = () => IsIn(ALL_DELIVERY_SLOTS, { message: 'Please choose one of the delivery slots offered for this meal.' });

export class ReachDto {
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'The suggestion the customer chose; see /places' }) @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ description: 'The exact point, which wins over the place' }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
}

export class CheckEventDto {
  @ApiProperty({ example: '2026-12-28' }) @IsDay() eventDate!: string;
  @ApiProperty({ enum: MEALS }) @IsIn(MEALS) slot!: Meal;
  @ApiProperty() @IsInt() @Min(1) @Max(100_000) guestCount!: number;
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'The suggestion the customer chose; see /places' }) @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ description: 'The exact point, which wins over the place' }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
  @ApiProperty({ enum: ALL_DELIVERY_SLOTS, description: 'When the food is delivered. Belongs to the meal; see /bookings/window' }) @IsDeliverySlot() deliverySlot!: DeliverySlot;
}

export class NeedsDto {
  @ApiProperty() @IsBoolean() lessSpice!: boolean;
  @ApiProperty() @IsBoolean() jainFood!: boolean;
  @ApiPropertyOptional({ enum: ONION_PREFERENCES, description: 'Left out when the customer has no preference' }) @IsOptional() @IsIn(ONION_PREFERENCES) onionPreference?: OnionPreference;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(1000) instructions?: string;
}

/** Older bookings also say how to reach the place. New ones are not asked. */
export class NeedsResponse extends NeedsDto {
  @ApiPropertyOptional() hasLiftAccess?: boolean;
  @ApiPropertyOptional() floorNumber?: string;
  @ApiPropertyOptional() parkingInfo?: string;
}

export class MenuChangeDto {
  @ApiProperty({ description: 'A dish of the menu, by its name' }) @Text() @IsNotEmpty() @MaxLength(200) dish!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'What to serve instead. Left out: the dish is removed' }) @IsOptional() @Text() @IsNotEmpty() @MaxLength(200) replacement?: string | null;
}
/** What a customer would like changed. A wish: staff decide, and nothing is priced from it. */
export class MenuWishesDto {
  @ApiProperty({ type: [MenuChangeDto] }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => MenuChangeDto) changes!: MenuChangeDto[];
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Special food requirements' }) @OptionalText() @IsOptional() @IsString() @MaxLength(1000) requirements?: string | null;
}
export class MenuChargeDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty({ enum: ChargeType }) @IsEnum(ChargeType) chargeType!: ChargeType;
  @ApiProperty({ example: '20.00' }) @IsMoney() price!: string;
}
export class DecideMenuRequestDto extends MenuWishesDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'], description: 'REJECTED: the original package stays, and the rest of the decision is ignored' }) @IsIn(['APPROVED', 'REJECTED']) decision!: 'APPROVED' | 'REJECTED';
  @ApiProperty({ type: [MenuChargeDto] }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => MenuChargeDto) charges!: MenuChargeDto[];
  @ApiPropertyOptional({ description: 'Shown to the customer. Required when rejecting.' }) @OptionalText() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CreateBookingDto extends QuoteDto {
  @ApiProperty({ description: 'New for each booking attempt; repeating it returns the same booking' }) @IsUUID() idempotencyKey!: string;
  @ApiProperty({ example: '2026-12-28' }) @IsDay() eventDate!: string;
  @ApiProperty({ enum: MEALS }) @IsIn(MEALS) slot!: Meal;
  @ApiProperty({ enum: ALL_DELIVERY_SLOTS, description: 'When the food is delivered. Belongs to the meal; see /bookings/window' }) @IsDeliverySlot() deliverySlot!: DeliverySlot;
  @ApiPropertyOptional({ deprecated: true, description: 'No longer used. Accepted from pages opened before it was removed, and ignored.' }) @IsOptional() eventType?: unknown;
  @ApiProperty({ type: ContactDto }) @ValidateNested() @Type(() => ContactDto) @IsNotEmpty() contact!: ContactDto;
  @ApiProperty({ type: VenueDto }) @ValidateNested() @Type(() => VenueDto) @IsNotEmpty() venue!: VenueDto;
  @ApiProperty({ type: NeedsDto }) @ValidateNested() @Type(() => NeedsDto) @IsNotEmpty() needs!: NeedsDto;
  @ApiPropertyOptional({ type: MenuWishesDto, description: 'Changes to the menu for staff to decide on. The booking is priced as the original package until then.' }) @IsOptional() @ValidateNested() @Type(() => MenuWishesDto) menuRequest?: MenuWishesDto;
  @ApiProperty({ example: '12000.00', description: 'The total the customer saw. Never used as the price: the booking is refused if it differs from ours.' })
  @Matches(/^\d{1,10}\.\d{2}$/)
  expectedTotal!: string;
  @ApiProperty({ description: 'The customer accepted the cancellation policy' }) @Equals(true, { message: 'Please accept the cancellation policy.' }) acceptedPolicy!: boolean;
}

export class SlotResponse {
  @ApiProperty({ enum: MEALS }) slot!: Meal;
  @ApiProperty({ enum: ['AVAILABLE', 'FULL', 'CLOSED', 'TOO_SOON', 'TOO_FAR', 'NOT_OFFERED'] }) status!: string;
}
export class DayResponse {
  @ApiProperty() date!: string;
  @ApiProperty({ type: [SlotResponse] }) slots!: SlotResponse[];
}
export class BookingWindowResponse {
  @ApiProperty() isOpen!: boolean;
  @ApiProperty({ description: 'Today in the business time zone' }) today!: string;
  @ApiProperty({ example: DELIVERY_SLOTS, description: 'The delivery slots offered for each meal, on the kitchen’s clock' }) deliverySlots!: Record<Meal, DeliverySlot[]>;
  @ApiProperty({ description: 'Always true: delivery is charged by itself, and /bookings/quote takes the address' }) chargesDelivery!: boolean;
  @ApiProperty({ description: 'Always true: a booking may say whether the food is cooked with onions' }) takesOnionPreference!: boolean;
  @ApiProperty({ description: 'Always true: a booking may ask for changes to the menu' }) takesMenuRequests!: boolean;
  @ApiProperty({ description: 'Always true: dishes can be chosen one by one in place of a menu' }) takesOwnMenus!: boolean;
}

export class CheckEventResponse {
  @ApiProperty({ description: 'false: the owner has set no distance limit, so staff check the address before confirming' }) isDeliveryChecked!: boolean;
}

export class ReachResponse {
  @ApiProperty({ enum: ['REACHABLE', 'CHECKED_BY_HAND', 'OUTSIDE', 'UNKNOWN'], description: 'CHECKED_BY_HAND: the owner has set no distance limit, so staff look at each address' }) status!: string;
  @ApiProperty({ description: 'For the customer' }) message!: string;
  @ApiPropertyOptional({ description: 'By road from the kitchen' }) distanceKm?: number;
  @ApiPropertyOptional() distanceMeters?: number;
}

export class QuoteLineResponse {
  @ApiProperty({ enum: CustomizationType }) type!: CustomizationType;
  @ApiProperty({ type: String, nullable: true }) replacedName!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ChargeType }) chargeType!: ChargeType;
  @ApiProperty() unitPrice!: string;
  @ApiProperty() totalPrice!: string;
}
export class DeliveryPriceResponse {
  @ApiProperty({ type: String, nullable: true, description: 'Part of the total. null: not known for this address, so not part of it' }) charge!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'By road from the kitchen' }) distanceKm!: number | null;
}
export class PriceResponse {
  @ApiProperty() basePricePerPerson!: string;
  @ApiProperty() pricePerPerson!: string;
  @ApiProperty({ description: 'Flat extras and delivery' }) additionalCharges!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty({ description: 'What confirms the booking: the full amount. Less only on older bookings, made with an advance.' }) advanceAmount!: string;
  @ApiProperty({ type: DeliveryPriceResponse, nullable: true, description: 'null: no address given, or booked while delivery was part of the menu price' }) delivery!: DeliveryPriceResponse | null;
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
export class DeliverySlotResponse {
  @ApiProperty() start!: string;
  @ApiProperty() end!: string;
}
export class BookingSummaryResponse {
  @ApiProperty() bookingNumber!: string;
  @ApiProperty({ enum: BookingStatus }) status!: BookingStatus;
  @ApiProperty() eventDate!: string;
  @ApiProperty({ enum: MEALS }) slot!: Meal;
  @ApiProperty({ type: DeliverySlotResponse, nullable: true, description: 'Instants. null: booked before customers chose a slot' }) deliverySlot!: DeliverySlotResponse | null;
  @ApiProperty() guestCount!: number;
  @ApiProperty() menuName!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() advanceAmount!: string;
  @ApiProperty({ description: 'Net of refunds. Only payments the server has verified, or staff have recorded.' }) amountPaid!: string;
  @ApiProperty({ description: 'The customer asked for menu changes, and staff have not decided yet' }) isMenuWaiting!: boolean;
  @ApiProperty({ description: 'The customer chose the dishes, and staff have not set their price yet: the total is without the food' }) isPriceOpen!: boolean;
}
/** Older bookings only. */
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
export class MenuRequestResponse {
  @ApiProperty({ enum: MENU_REQUEST_STATES }) state!: MenuRequestState;
  @ApiProperty({ description: 'The customer chose the dishes: `package` is that choice, and there is no menu to go back to' }) isOwn!: boolean;
  @ApiProperty({ type: [BookedCourseResponse], description: 'The original package' }) package!: BookedCourseResponse[];
  @ApiProperty({ type: MenuWishesDto }) asked!: MenuWishesDto;
  @ApiProperty({ type: MenuWishesDto, nullable: true, description: 'What staff approved, which may differ' }) agreed!: MenuWishesDto | null;
  @ApiProperty({ type: [MenuChargeDto], description: 'Added by the approval, and part of the price' }) charges!: MenuChargeDto[];
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true }) decidedAt!: string | null;
}
export class BookingResponse extends BookingSummaryResponse {
  @ApiProperty() startsAt!: string;
  @ApiProperty() endsAt!: string;
  @ApiProperty({ type: ScheduleResponse, nullable: true, description: 'Instants. Older bookings only: these times are no longer asked' }) schedule!: ScheduleResponse | null;
  @ApiProperty({ type: ContactDto }) contact!: ContactDto;
  @ApiProperty({ type: VenueDto }) venue!: VenueDto;
  @ApiProperty({ type: NeedsResponse }) needs!: NeedsResponse;
  @ApiProperty({ type: [BookedCourseResponse] }) courses!: BookedCourseResponse[];
  @ApiProperty({ type: MenuRequestResponse, nullable: true, description: 'null: the customer asked for no changes' }) menuRequest!: MenuRequestResponse | null;
  @ApiProperty({ type: PriceResponse }) price!: PriceResponse;
  @ApiProperty() balanceAmount!: string;
  @ApiProperty() cancellationPolicy!: string;
  @ApiProperty({ type: String, nullable: true }) cancellationReason!: string | null;
  @ApiProperty({ type: [TimelineEntryResponse] }) timeline!: TimelineEntryResponse[];
  @ApiProperty() canCancel!: boolean;
}
