import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { OptionalText, Text } from '../common/validators.js';
import { PackagingType, ProductStatus } from '../generated/prisma/client.js';

const IsPrice = () => Matches(/^(?!0+(\.0+)?$)\d{1,8}(\.\d{1,2})?$/, { message: 'Enter a price in rupees above 0, such as 120 or 120.50.' });

export class SaveCategoryDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsBoolean() isActive!: boolean;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) sortOrder!: number;
}
export class SaveProductDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(150) name!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(2000) ingredients?: string;
  @ApiProperty({ type: String, nullable: true }) @ValidateIf((o: SaveProductDto) => o.categoryId !== null) @IsUUID() categoryId!: string | null;
  @ApiProperty({ enum: PackagingType, isArray: true }) @IsArray() @ArrayUnique() @IsEnum(PackagingType, { each: true }) packaging!: PackagingType[];
  @ApiProperty() @IsBoolean() isFeatured!: boolean;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) sortOrder!: number;
}
export class SetStatusDto {
  @ApiProperty({ enum: ProductStatus }) @IsEnum(ProductStatus) status!: ProductStatus;
}
export class SaveVariantDto {
  @ApiProperty({ example: '250 g' }) @Text() @IsNotEmpty() @MaxLength(50) label!: string;
  @ApiProperty({ example: '120.00' }) @IsPrice() price!: string;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
export class ChangeStockDto {
  @ApiProperty({ description: 'Packs made (+) or taken out (-)' }) @IsInt() @Min(-100_000) @Max(100_000) change!: number;
}
export class AddImageDto {
  @ApiProperty({ example: 'https://res.cloudinary.com/…' })
  @MaxLength(1000) @Matches(/^https:\/\/res\.cloudinary\.com\/\S+$/, { message: 'Use a photograph uploaded to Cloudinary (https://res.cloudinary.com/…).' })
  url!: string;
  @ApiProperty({ description: 'What the photograph shows, for people who cannot see it' }) @Text() @IsNotEmpty() @MaxLength(200) alt!: string;
}

export class AdminCategoryResponse extends SaveCategoryDto {
  @ApiProperty() id!: string;
  @ApiProperty() productCount!: number;
}
export class AdminVariantResponse extends SaveVariantDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Packs in the kitchen' }) quantity!: number;
  @ApiProperty({ description: 'Of those, promised to orders' }) reserved!: number;
}
export class AdminImageResponse extends AddImageDto {
  @ApiProperty() id!: string;
}
export class AdminProductResponse extends SaveProductDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: ProductStatus }) status!: ProductStatus;
  @ApiProperty({ type: [AdminVariantResponse] }) variants!: AdminVariantResponse[];
  @ApiProperty({ type: [AdminImageResponse] }) images!: AdminImageResponse[];
  @ApiProperty({ type: [String], enum: ['PACKAGING', 'PACK'], description: 'Needed before it can be published' }) missing!: string[];
}
