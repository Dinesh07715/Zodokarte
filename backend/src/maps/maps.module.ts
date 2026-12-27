import { Module } from '@nestjs/common';
import { GoogleMapsService } from './google-maps.service.js';

@Module({ providers: [GoogleMapsService], exports: [GoogleMapsService] })
export class MapsModule {}
