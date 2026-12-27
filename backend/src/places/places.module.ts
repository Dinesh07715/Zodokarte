import { Module } from '@nestjs/common';
import { MapsModule } from '../maps/maps.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { PlacesController } from './places.controller.js';
import { PlacesService } from './places.service.js';

@Module({ imports: [MapsModule, SettingsModule], controllers: [PlacesController], providers: [PlacesService], exports: [PlacesService] })
export class PlacesModule {}
