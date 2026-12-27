import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { MealSlot } from '../generated/prisma/client.js';
import { IsPhotoUrl, IsPrice, OptionalText, Text } from '../common/validators.js';

export class SaveMenuDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiProperty({ type: String, nullable: true }) @ValidateIf((o: SaveMenuDto) => o.categoryId !== null) @IsUUID() categoryId!: string | null;
  @ApiProperty({ example: '149.00' }) @IsPrice() pricePerPerson!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(100_000) minGuests!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'null: the general limit' }) @ValidateIf((o: SaveMenuDto) => o.maxGuests !== null) @IsInt() @Min(1) @Max(100_000) maxGuests!: number | null;
  @ApiPropertyOptional({ enum: MealSlot, isArray: true, description: 'When it can be booked for. Left out: as before; for a new menu, lunch and dinner' })
  @IsOptional() @IsArray() @ArrayNotEmpty({ message: 'Choose at least one meal for this menu.' }) @ArrayUnique() @IsEnum(MealSlot, { each: true }) meals?: MealSlot[];
  @ApiProperty() @IsBoolean() isFeatured!: boolean;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) sortOrder!: number;
  @ApiProperty({ type: String, nullable: true }) @ValidateIf((o: SaveMenuDto) => o.imageUrl !== null) @IsPhotoUrl() imageUrl!: string | null;
  @ApiPropertyOptional({ description: 'What the photograph shows' }) @OptionalText() @IsOptional() @IsString() @MaxLength(200) imageAlt?: string;
}
export class SetMenuActiveDto {
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
export class SetMenuDishesDto {
  @ApiProperty({ type: [String], description: 'All dishes of the menu, in order' }) @IsArray() @ArrayUnique() @ArrayMaxSize(100) @IsUUID(undefined, { each: true }) dishIds!: string[];
}

export class SaveDishDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(500) description?: string;
  @ApiProperty({ description: 'The course it belongs to' }) @IsUUID() categoryId!: string;
  @ApiProperty() @IsBoolean() isPremium!: boolean;
  @ApiProperty({ description: 'Under “Popular dishes” on the homepage' }) @IsBoolean() isFeatured!: boolean;
  @ApiProperty({ description: 'Stands for whatever is cooked that day in this course' }) @IsBoolean() rotatesDaily!: boolean;
  @ApiProperty({ description: 'false: hidden everywhere, also from menus' }) @IsBoolean() isActive!: boolean;
  @ApiProperty({ type: String, nullable: true }) @ValidateIf((o: SaveDishDto) => o.imageUrl !== null) @IsPhotoUrl() imageUrl!: string | null;
}
export class AdminDishResponse extends SaveDishDto {
  @ApiProperty() id!: string;
  @ApiProperty() course!: string;
  @ApiProperty({ type: [String], description: 'Menus it is part of' }) menus!: string[];
}

export class SaveGroupDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) sortOrder!: number;
}
export class GroupResponse extends SaveGroupDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Dishes or menus in it' }) count!: number;
}
