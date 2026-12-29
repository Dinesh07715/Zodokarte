import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { IsPhotoUrl, IsPrice, OptionalText, Text } from '../common/validators.js';
import { PackagingType, ProductStatus } from '../generated/prisma/client.js';

export class SaveCategoryDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsBoolean() isActive!: boolean;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) sortOrder!: number;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Left out: as it was. null: none' })
  @ValidateIf((o: SaveCategoryDto) => o.photo !== undefined && o.photo !== null)
  @IsPhotoUrl()
  photo?: string | null;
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
  @IsPhotoUrl() url!: string;
  @ApiProperty({ description: 'What the photograph shows, for people who cannot see it' }) @Text() @IsNotEmpty() @MaxLength(200) alt!: string;
  @ApiPropertyOptional({ description: 'The photograph it takes the place of' }) @IsOptional() @IsUUID() replaces?: string;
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
