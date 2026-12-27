import { Module } from '@nestjs/common';
import { MapsModule } from '../maps/maps.module.js';
import { PlacesModule } from '../places/places.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { DeliveryController } from './delivery.controller.js';
import { DeliveryService } from './delivery.service.js';
import { RoadDistanceService } from './road-distance.service.js';

@Module({ imports: [MapsModule, PlacesModule, SettingsModule], controllers: [DeliveryController], providers: [DeliveryService, RoadDistanceService], exports: [DeliveryService, RoadDistanceService] })
export class DeliveryModule {}
