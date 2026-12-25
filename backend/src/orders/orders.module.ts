import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { OrderingGate } from './ordering-gate.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({ imports: [NotificationsModule, AuthModule, DeliveryModule, SettingsModule], controllers: [OrdersController], providers: [OrderingGate, OrdersService], exports: [OrderingGate, OrdersService] })
export class OrdersModule {}
