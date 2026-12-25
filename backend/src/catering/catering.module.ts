import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { CateringController } from './catering.controller.js';
import { CateringService } from './catering.service.js';

@Module({ imports: [SettingsModule], controllers: [CateringController], providers: [CateringService] })
export class CateringModule {}
