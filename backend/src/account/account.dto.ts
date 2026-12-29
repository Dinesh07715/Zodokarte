import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { VenueDto } from '../common/contact.dto.js';
import { IsIndianMobile, OptionalText, Text } from '../common/validators.js';
import { PaymentStatus } from '../generated/prisma/client.js';
import { SHOWN_PURPOSES, type ShownPurpose } from '../payments/payment-rules.js';

export class SaveProfileDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
}
export class SavePhotoDto {
  @ApiProperty({ description: 'As Cloudinary answered the upload' }) @IsString() @MaxLength(500) url!: string;
}
export class ProfileResponse {
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Proven by a code at sign-in, so it cannot be edited. null: they sign in with Google only' }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Google account they can sign in with' }) googleEmail!: string | null;
  @ApiProperty({ type: String, nullable: true }) photoUrl!: string | null;
  @ApiProperty({ description: 'false: photograph upload is not connected' }) canAddPhoto!: boolean;
}

export class SaveAddressDto extends VenueDto {
  @ApiPropertyOptional({ example: 'Home' }) @OptionalText() @IsOptional() @IsString() @MaxLength(50) label?: string;
  @ApiProperty({ description: 'Who receives the food' }) @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsIndianMobile() phone!: string;
}
export class AddressResponse extends SaveAddressDto {
  @ApiProperty() id!: string;
  @ApiProperty() isDefault!: boolean;
}

export class PaymentResponse {
  @ApiProperty({ description: 'Booking or order number' }) reference!: string;
  @ApiProperty({ enum: SHOWN_PURPOSES }) purpose!: ShownPurpose;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiProperty() amount!: string;
  @ApiProperty() refundedAmount!: string;
  @ApiProperty() at!: string;
}
