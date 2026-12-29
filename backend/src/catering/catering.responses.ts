import { ApiProperty } from '@nestjs/swagger';
import { ImageResponse } from '../common/response.js';
import { MEALS, type Meal } from '../common/meals.js';
import { ChargeType } from '../generated/prisma/client.js';

export class CourseResponse {
  @ApiProperty({ example: 'curries' }) slug!: string;
  @ApiProperty({ example: 'Curries' }) name!: string;
}

export class DishResponse {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ type: CourseResponse }) course!: CourseResponse;
  @ApiProperty({ description: 'Stands for whatever is cooked that day in this course' }) rotatesDaily!: boolean;
}

export class MenuResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ example: '149.00' }) pricePerPerson!: string;
  @ApiProperty() minGuests!: number;
  @ApiProperty({ description: "The menu's own limit, or the business-wide one" }) maxGuests!: number;
  @ApiProperty({ enum: MEALS, isArray: true, description: 'What it can be booked for' }) meals!: Meal[];
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ type: [DishResponse], description: 'In serving order, grouped by course' }) dishes!: DishResponse[];
}

export class SwapOptionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ example: '15.00' }) extraPerPerson!: string;
  @ApiProperty() minGuests!: number;
}

export class SwappableDishResponse {
  @ApiProperty() name!: string;
  @ApiProperty() course!: string;
  @ApiProperty({ type: [SwapOptionResponse] }) options!: SwapOptionResponse[];
}

export class AddonResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ enum: ChargeType }) chargeType!: ChargeType;
  @ApiProperty({ example: '20.00' }) price!: string;
  @ApiProperty() minGuests!: number;
}

export class CustomizationResponse {
  @ApiProperty({ type: [SwappableDishResponse] }) swaps!: SwappableDishResponse[];
  @ApiProperty({ type: [AddonResponse] }) addons!: AddonResponse[];
}

export class DailyMenuDishResponse extends DishResponse {
  @ApiProperty({ description: 'False once the kitchen has run out' }) isAvailable!: boolean;
}

export class DailyMenuResponse {
  @ApiProperty({ example: '2026-12-25', description: 'Today in the business time zone' }) date!: string;
  @ApiProperty({ description: 'False until the owner publishes the day' }) isPublished!: boolean;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: [DailyMenuDishResponse] }) dishes!: DailyMenuDishResponse[];
}
