import { Module } from '@nestjs/common';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { CustomerPhotosService } from './customer-photos.service.js';

@Module({ controllers: [AccountController], providers: [AccountService, CustomerPhotosService] })
export class AccountModule {}
