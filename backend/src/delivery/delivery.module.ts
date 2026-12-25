import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { DeliveryController } from './delivery.controller.js';
import { DeliveryService } from './delivery.service.js';
import { RoadDistanceService } from './road-distance.service.js';

@Module({ imports: [SettingsModule], controllers: [DeliveryController], providers: [DeliveryService, RoadDistanceService], exports: [DeliveryService, RoadDistanceService] })
export class DeliveryModule {}
