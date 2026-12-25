import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { CallbacksController } from './callbacks.controller.js';
import { CallbacksService } from './callbacks.service.js';

@Module({ imports: [SettingsModule], controllers: [CallbacksController], providers: [CallbacksService] })
export class CallbacksModule {}
