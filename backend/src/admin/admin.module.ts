import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { MapsModule } from '../maps/maps.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminAvailabilityController } from './admin-availability.controller.js';
import { AdminBookingDeliveryService } from './admin-booking-delivery.service.js';
import { AdminBookingsController } from './admin-bookings.controller.js';
import { AdminCallbacksController } from './admin-callbacks.controller.js';
import { AdminCustomersController } from './admin-customers.controller.js';
import { AdminDailyMenusController } from './admin-daily-menus.controller.js';
import { AdminDeliveryController } from './admin-delivery.controller.js';
import { AdminDeliveryService } from './admin-delivery.service.js';
import { AdminDishesController } from './admin-dishes.controller.js';
import { AdminDishesService } from './admin-dishes.service.js';
import { AdminMenuRequestsService } from './admin-menu-requests.service.js';
import { AdminMenusController } from './admin-menus.controller.js';
import { AdminMenusService } from './admin-menus.service.js';
import { AdminNotificationsController } from './admin-notifications.controller.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { AdminPaymentsController } from './admin-payments.controller.js';
import { AdminProductsController } from './admin-products.controller.js';
import { AdminProductsService } from './admin-products.service.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { AdminReviewsController } from './admin-reviews.controller.js';
import { AdminStaffController } from './admin-staff.controller.js';
import { AuditService } from './audit.service.js';

@Module({
  imports: [AuthModule, BookingsModule, DeliveryModule, MapsModule, NotificationsModule, OrdersModule, PaymentsModule, SettingsModule],
  controllers: [AdminSettingsController, AdminAvailabilityController, AdminBookingsController, AdminMenusController, AdminProductsController, AdminDeliveryController, AdminOrdersController, AdminCallbacksController, AdminPaymentsController, AdminNotificationsController, AdminDishesController, AdminDailyMenusController, AdminCustomersController, AdminStaffController, AdminReviewsController],
  providers: [AuditService, AdminProductsService, AdminMenuRequestsService, AdminBookingDeliveryService, AdminMenusService, AdminDishesService, AdminDeliveryService],
})
export class AdminModule {}
