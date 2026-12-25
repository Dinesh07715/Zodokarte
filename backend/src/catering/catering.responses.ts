import { ApiProperty } from '@nestjs/swagger';
import { ImageResponse } from '../common/response.js';

export class CourseResponse {
  @ApiProperty({ example: 'curries' }) slug!: string;
  @ApiProperty({ example: 'Curries' }) name!: string;
}

export class DishResponse {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ type: CourseResponse }) course!: CourseResponse;
}

export class MenuResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ example: '149.00' }) pricePerPerson!: string;
  @ApiProperty() minGuests!: number;
  @ApiProperty({ description: "The menu's own limit, or the business-wide one" }) maxGuests!: number;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ type: [DishResponse], description: 'In serving order, grouped by course' }) dishes!: DishResponse[];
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
