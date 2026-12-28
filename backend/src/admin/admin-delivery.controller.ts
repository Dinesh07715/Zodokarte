import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { IsMoney, IsPincode, IsPrice, OptionalText, Text } from '../common/validators.js';
import { PackagingType } from '../generated/prisma/client.js';
import { AdminDeliveryService } from './admin-delivery.service.js';

const Unless = (key: keyof SaveZoneDto) => ValidateIf((o: SaveZoneDto) => o[key] !== null);

export class SaveZoneDto {
  @ApiProperty() @IsUUID() id!: string;
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'By road, included. null: no limit' }) @Unless('maxKm') @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100_000) maxKm!: number | null;
  @ApiProperty({ enum: PackagingType, isArray: true }) @IsArray() @ArrayUnique() @IsEnum(PackagingType, { each: true }) allowedPackaging!: PackagingType[];
  @ApiProperty({ type: String, nullable: true, description: 'null: pending configuration. 0: no minimum' }) @Unless('minOrderAmount') @IsMoney() minOrderAmount!: string | null;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
class SaveZonesDto {
  @ApiProperty({ type: [SaveZoneDto], description: 'Every zone for snacks, nearest first' }) @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => SaveZoneDto) zones!: SaveZoneDto[];
}
export class TariffDto {
  @ApiProperty({ description: 'In rupees, above 0' }) @IsPrice() minCharge!: string;
  @ApiProperty({ description: 'In rupees, at least the minimum' }) @IsPrice() maxCharge!: string;
  @ApiProperty({ description: 'In rupees for each kilometre by road' }) @IsMoney() perKmCharge!: string;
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
  @ApiProperty({ type: String, nullable: true, description: 'From before snacks had their own tariff' }) baseCharge!: string | null;
  @ApiProperty({ description: 'From before snacks had their own tariff' }) perKmCharge!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Always null: delivery is never free. Pages opened before still read it' }) freeAboveAmount!: null;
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
class EarlierChargeResponse {
  @ApiProperty() minKm!: number;
  @ApiProperty({ type: Number, nullable: true }) maxKm!: number | null;
  @ApiProperty({ type: String, nullable: true }) baseCharge!: string | null;
  @ApiProperty() perKmCharge!: string;
}
class CategoryDeliveryResponse {
  @ApiProperty({ type: TariffDto, nullable: true, description: 'null: not decided' }) tariff!: TariffDto | null;
  @ApiProperty({ type: [EarlierChargeResponse], description: 'What is charged until the tariff is decided' }) earlier!: EarlierChargeResponse[];
}
class CateringDeliveryResponse extends CategoryDeliveryResponse {
  @ApiProperty({ type: Number, nullable: true, description: 'The setting catering.maxDistanceKm. null: no limit' }) maxDistanceKm!: number | null;
}
export class AdminDeliveryResponse {
  @ApiProperty({ type: CateringDeliveryResponse }) catering!: CateringDeliveryResponse;
  @ApiProperty({ type: CategoryDeliveryResponse }) snacks!: CategoryDeliveryResponse;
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
  @ApiOperation({ summary: 'How far snacks go: distances, packaging and minimum orders' })
  @ApiOkResponse({ type: AdminDeliveryResponse })
  saveZones(@CurrentUser() user: AuthUser, @Body() dto: SaveZonesDto): Promise<AdminDeliveryResponse> {
    return this.delivery.saveZones(user, dto.zones);
  }

  @Put('catering')
  @ApiOperation({ summary: 'What the delivery of catering costs. Snacks are not affected.' })
  @ApiOkResponse({ type: AdminDeliveryResponse })
  saveCatering(@CurrentUser() user: AuthUser, @Body() dto: TariffDto): Promise<AdminDeliveryResponse> {
    return this.delivery.saveTariff(user, 'catering', dto);
  }

  @Put('snacks')
  @ApiOperation({ summary: 'What the delivery of snacks costs. Catering is not affected.' })
  @ApiOkResponse({ type: AdminDeliveryResponse })
  saveSnacks(@CurrentUser() user: AuthUser, @Body() dto: TariffDto): Promise<AdminDeliveryResponse> {
    return this.delivery.saveTariff(user, 'snacks', dto);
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
