import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ImageResponse } from '../common/response.js';
import { IsCoordinate, IsPincode, IsPlaceId } from '../common/validators.js';
import { PackagingType } from '../generated/prisma/client.js';

export class AddItemDto {
  @ApiProperty() @IsUUID() variantId!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(1000) quantity!: number;
}
export class SetQuantityDto {
  @ApiProperty({ description: '0 removes the item' }) @IsInt() @Min(0) @Max(1000) quantity!: number;
}
export class SetPincodeDto {
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'An exact place in that PIN code' }) @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ description: 'The exact point, which wins over the place. The distance to it is always worked out here' }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
}

export class ReorderDto {
  @ApiProperty({ example: '204718365' }) @IsString() @MaxLength(20) orderNumber!: string;
}

export class CartItemResponse {
  @ApiProperty() variantId!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() pack!: string;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty() unitPrice!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() lineTotal!: string;
  @ApiProperty({ description: 'How many can be bought now' }) available!: number;
  @ApiProperty({ enum: ['UNAVAILABLE', 'OUT_OF_STOCK', 'NOT_ENOUGH_STOCK', 'CANNOT_TRAVEL'], nullable: true }) problem!: string | null;
}
export class CartDeliveryResponse {
  @ApiProperty() pincode!: string;
  @ApiProperty({ type: String, nullable: true, description: 'The exact place, if the distance is measured to one' }) placeId!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'The exact point, if the customer has given one' }) latitude!: number | null;
  @ApiProperty({ type: Number, nullable: true }) longitude!: number | null;
  @ApiProperty({ enum: ['READY', 'DISTANCE_UNKNOWN', 'OUT_OF_RANGE', 'NOT_CONFIGURED'] }) status!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'By road from the kitchen' }) distanceKm!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'The same in metres' }) distanceMeters!: number | null;
  @ApiProperty({ description: 'With DISTANCE_UNKNOWN: Google could not be asked just now, so trying again may help' }) isTemporary!: boolean;
  @ApiProperty({ enum: PackagingType, isArray: true, description: 'What may be sent there' }) allowedPackaging!: PackagingType[];
  @ApiProperty({ type: String, nullable: true, description: 'null: not known yet' }) charge!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Always null: delivery is never free. Pages opened before still read it' }) freeAbove!: null;
  @ApiProperty({ type: String, nullable: true }) minOrder!: string | null;
  @ApiProperty({ description: 'Still missing to reach the minimum order' }) shortBy!: string;
}
export class CartResponse {
  @ApiProperty({ description: 'Whether orders are being taken online' }) isOpen!: boolean;
  @ApiProperty({ type: [CartItemResponse] }) items!: CartItemResponse[];
  @ApiProperty() itemCount!: number;
  @ApiProperty() subtotal!: string;
  @ApiProperty({ type: CartDeliveryResponse, nullable: true }) delivery!: CartDeliveryResponse | null;
  @ApiProperty() total!: string;
  @ApiProperty() canCheckout!: boolean;
}
export class ReorderResponse {
  @ApiProperty({ type: CartResponse }) cart!: CartResponse;
  @ApiProperty({ type: [String], description: 'Items that could not be added in full' }) skipped!: string[];
}
