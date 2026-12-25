import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { PackagingType } from '../generated/prisma/client.js';
import { DeliveryService } from './delivery.service.js';

export class DeliveryZoneResponse {
  @ApiProperty() name!: string;
  @ApiProperty() minKm!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'null: no upper limit' }) maxKm!: number | null;
  @ApiProperty({ enum: PackagingType, isArray: true }) allowedPackaging!: PackagingType[];
}

@Public()
@ApiTags('delivery')
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get('zones')
  @ApiOperation({ summary: 'Snack delivery bands by road distance, nearest first' })
  @ApiOkResponse({ type: [DeliveryZoneResponse] })
  async zones(): Promise<DeliveryZoneResponse[]> {
    const zones = await this.delivery.activeZones();
    return zones.map((zone) => ({
      name: zone.name,
      minKm: zone.minKm.toNumber(),
      maxKm: zone.maxKm?.toNumber() ?? null,
      allowedPackaging: zone.allowedPackaging,
    }));
  }
}
