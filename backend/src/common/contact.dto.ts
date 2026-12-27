import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsCoordinate, IsIndianMobile, IsPincode, IsPlaceId, OptionalText, Text } from './validators.js';

export class ContactDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsIndianMobile() phone!: string;
  @ApiProperty({ description: 'Gets the confirmation, every update and the invoice' }) @Text() @IsEmail({}, { message: 'Please enter your email address.' }) @MaxLength(254) email!: string;
}

export class ContactResponse {
  @ApiProperty() name!: string;
  @ApiProperty() phone!: string;
  @ApiPropertyOptional({ description: 'Missing on older bookings and orders, which did not have to give one' }) email?: string;
}

export class VenueDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(500) addressLine!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(200) landmark?: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) city!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(100) state?: string;
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
  @ApiPropertyOptional({ description: 'The suggestion the customer chose; see /places' }) @IsOptional() @IsPlaceId() placeId?: string;
  @ApiPropertyOptional({ description: 'Where the chosen suggestion is, for the driver. Sent by the browser, so never used for prices or distances.' }) @IsCoordinate(90) latitude?: number;
  @ApiPropertyOptional() @IsCoordinate(180) longitude?: number;
}
