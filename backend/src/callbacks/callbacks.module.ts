import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { CallbacksController } from './callbacks.controller.js';
import { CallbacksService } from './callbacks.service.js';

@Module({ imports: [NotificationsModule, SettingsModule], controllers: [CallbacksController], providers: [CallbacksService] })
export class CallbacksModule {}
