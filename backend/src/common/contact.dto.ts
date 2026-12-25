import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsIndianMobile, IsPincode, OptionalText, Text } from './validators.js';

export class ContactDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsIndianMobile() phone!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsEmail() @MaxLength(254) email?: string;
}

export class VenueDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(500) addressLine!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(200) landmark?: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) city!: string;
  @ApiProperty({ example: '500050' }) @IsPincode() pincode!: string;
}
