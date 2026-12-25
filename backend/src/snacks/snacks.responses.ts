import { ApiProperty } from '@nestjs/swagger';
import { ImageResponse } from '../common/response.js';
import { PackagingType } from '../generated/prisma/client.js';

export class SnackCategoryResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
}

export class ProductSummaryResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ example: '120.00', description: 'Cheapest pack' }) fromPrice!: string;
  @ApiProperty({ type: [String], example: ['250 g', '500 g'] }) packs!: string[];
  @ApiProperty() inStock!: boolean;
  @ApiProperty({ enum: PackagingType, isArray: true, description: 'Decides how far it can be sent' }) packaging!: PackagingType[];
}

export class PackResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '250 g' }) label!: string;
  @ApiProperty({ example: '120.00' }) price!: string;
  @ApiProperty() inStock!: boolean;
}

export class ProductResponse extends ProductSummaryResponse {
  @ApiProperty({ type: String, nullable: true }) ingredients!: string | null;
  @ApiProperty({ type: [ImageResponse] }) images!: ImageResponse[];
  @ApiProperty({ type: [PackResponse] }) variants!: PackResponse[];
}
