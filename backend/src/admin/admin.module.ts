import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AdminAvailabilityController } from './admin-availability.controller.js';
import { AdminBookingsController } from './admin-bookings.controller.js';
import { AdminMenusController } from './admin-menus.controller.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { AuditService } from './audit.service.js';

@Module({
  imports: [AuthModule, BookingsModule, SettingsModule],
  controllers: [AdminSettingsController, AdminAvailabilityController, AdminBookingsController, AdminMenusController],
  providers: [AuditService],
})
export class AdminModule {}
