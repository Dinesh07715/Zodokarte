import { Module } from '@nestjs/common';
import { SnacksController } from './snacks.controller.js';
import { SnacksService } from './snacks.service.js';

@Module({ controllers: [SnacksController], providers: [SnacksService] })
export class SnacksModule {}
