import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { PlacesController } from './places.controller.js';
import { PlacesService } from './places.service.js';

@Module({ imports: [SettingsModule], controllers: [PlacesController], providers: [PlacesService], exports: [PlacesService] })
export class PlacesModule {}
