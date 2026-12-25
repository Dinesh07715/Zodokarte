import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module.js';
import { Channels } from './channels.js';
import { DeliveryWebhooksController } from './delivery-webhooks.controller.js';
import { NotificationSender } from './notification-sender.service.js';
import { NotificationsService } from './notifications.service.js';

/** Must not import what it tells people about: bookings, orders, payments and callbacks import it. */
@Module({ imports: [SettingsModule], controllers: [DeliveryWebhooksController], providers: [Channels, NotificationsService, NotificationSender], exports: [Channels, NotificationsService] })
export class NotificationsModule {}
