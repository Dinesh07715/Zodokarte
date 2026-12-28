import { Module } from '@nestjs/common';
import { CustomerReviewsController, ReviewsController } from './reviews.controller.js';

@Module({ controllers: [CustomerReviewsController, ReviewsController] })
export class ReviewsModule {}
