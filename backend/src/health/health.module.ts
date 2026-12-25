import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { Housekeeping } from './housekeeping.service.js';
import { WorkMonitor } from './work-monitor.service.js';

@Module({ controllers: [HealthController], providers: [WorkMonitor, Housekeeping] })
export class HealthModule {}
