import { Module } from '@nestjs/common';
import { DeliveryModule } from '../delivery/delivery.module.js';
import { PlacesModule } from '../places/places.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';

@Module({ imports: [DeliveryModule, OrdersModule, PlacesModule], controllers: [CartController], providers: [CartService] })
export class CartModule {}
