import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { IsMoney, IsPincode, OptionalText, Text } from '../common/validators.js';
import { PackagingType } from '../generated/prisma/client.js';
import { AdminDeliveryService } from './admin-delivery.service.js';

const Unless = (key: keyof SaveZoneDto) => ValidateIf((o: SaveZoneDto) => o[key] !== null);

export class SaveZoneDto {
  @ApiProperty() @IsUUID() id!: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'By road, included. null: no limit' }) @Unless('maxKm') @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100_000) maxKm!: number | null;
  @ApiProperty({ enum: PackagingType, isArray: true }) @IsArray() @ArrayUnique() @IsEnum(PackagingType, { each: true }) allowedPackaging!: PackagingType[];
  @ApiProperty({ type: String, nullable: true, description: 'null: pending configuration' }) @Unless('baseCharge') @IsMoney() baseCharge!: string | null;
  @ApiProperty() @IsMoney() perKmCharge!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null: never free' }) @Unless('freeAboveAmount') @IsMoney() freeAboveAmount!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'null: pending configuration. 0: no minimum' }) @Unless('minOrderAmount') @IsMoney() minOrderAmount!: string | null;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
class SaveZonesDto {
  @ApiProperty({ type: [SaveZoneDto], description: 'Every zone, nearest first' }) @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => SaveZoneDto) zones!: SaveZoneDto[];
}
class PincodeParam {
  @ApiProperty() @IsPincode() pincode!: string;
}
export class SavePincodeDto {
  @ApiProperty({ description: 'By road from the kitchen, never a straight line' }) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100_000) distanceKm!: number;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class AdminZoneResponse extends SaveZoneDto {
  @ApiProperty() minKm!: number;
  @ApiProperty({ description: 'The charge or the minimum order is not decided, so nothing can be ordered there' }) isPending!: boolean;
}
class AdminPincodeResponse extends SavePincodeDto {
  @ApiProperty() pincode!: string;
}
class MapsUsageResponse {
  @ApiProperty() suggestions!: number;
  @ApiProperty() placeDetails!: number;
  @ApiProperty() geocoding!: number;
  @ApiProperty() routes!: number;
}
class AdminMapsResponse {
  @ApiProperty({ description: 'Whether Google Maps is connected' }) isConnected!: boolean;
  @ApiProperty({ description: 'Whether road distances have a place to start from' }) hasKitchen!: boolean;
  @ApiProperty({ description: 'Requests a day to each of the APIs' }) dailyLimit!: number;
  @ApiProperty({ type: MapsUsageResponse, description: 'Today, since the API last started' }) usage!: MapsUsageResponse;
}
export class AdminDeliveryResponse {
  @ApiProperty({ type: AdminMapsResponse }) maps!: AdminMapsResponse;
  @ApiProperty({ type: [AdminZoneResponse] }) zones!: AdminZoneResponse[];
  @ApiProperty({ type: [AdminPincodeResponse] }) pincodes!: AdminPincodeResponse[];
}

@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/delivery')
export class AdminDeliveryController {
  constructor(private readonly delivery: AdminDeliveryService) {}

  @Get()
  @ApiOkResponse({ type: AdminDeliveryResponse })
  get(): Promise<AdminDeliveryResponse> {
    return this.delivery.get();
  }

  @Put('zones')
  @ApiOperation({ summary: 'Distances, packaging, charges and minimum orders' })
  @ApiOkResponse({ type: AdminDeliveryResponse })
  saveZones(@CurrentUser() user: AuthUser, @Body() dto: SaveZonesDto): Promise<AdminDeliveryResponse> {
    return this.delivery.saveZones(user, dto.zones);
  }

  @Put('pincodes/:pincode')
  @ApiOperation({ summary: 'Enter the road distance to a PIN code. It wins over the maps provider.' })
  @ApiOkResponse({ type: AdminDeliveryResponse })
  savePincode(@CurrentUser() user: AuthUser, @Param() { pincode }: PincodeParam, @Body() dto: SavePincodeDto): Promise<AdminDeliveryResponse> {
    return this.delivery.savePincode(user, pincode, dto);
  }

  @Delete('pincodes/:pincode')
  @HttpCode(200)
  @ApiOkResponse({ type: AdminDeliveryResponse })
  removePincode(@CurrentUser() user: AuthUser, @Param() { pincode }: PincodeParam): Promise<AdminDeliveryResponse> {
    return this.delivery.removePincode(user, pincode);
  }
}
