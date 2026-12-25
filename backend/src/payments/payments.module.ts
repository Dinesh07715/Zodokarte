import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { OrdersModule } from '../orders/orders.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { GATEWAY, MockGateway, RazorpayGateway, type PaymentGateway } from './gateway.js';
import { PaymentLedger } from './payment-ledger.service.js';
import { PaymentSweeper } from './payment-sweeper.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { RazorpayWebhookController } from './razorpay-webhook.controller.js';

const gateway = {
  provide: GATEWAY,
  inject: [ENV],
  useFactory: (env: Env): PaymentGateway | null => (env.PAYMENT_PROVIDER === 'razorpay' ? new RazorpayGateway(env) : env.PAYMENT_PROVIDER === 'mock' ? new MockGateway() : null),
};

@Module({
  imports: [NotificationsModule, BookingsModule, OrdersModule, SettingsModule],
  controllers: [PaymentsController, RazorpayWebhookController],
  providers: [gateway, PaymentLedger, PaymentsService, PaymentSweeper],
  exports: [PaymentLedger, PaymentsService],
})
export class PaymentsModule {}
