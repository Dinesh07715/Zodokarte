import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { SnacksController } from './snacks.controller.js';
import { SnacksService } from './snacks.service.js';

@Module({ imports: [SettingsModule], controllers: [SnacksController], providers: [SnacksService] })
export class SnacksModule {}
