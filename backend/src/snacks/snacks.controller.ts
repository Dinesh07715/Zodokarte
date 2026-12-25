import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { FeaturedQuery } from '../common/query.js';
import { ImageResponse } from '../common/response.js';
import { SnacksService } from './snacks.service.js';

export class ProductSummaryResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ type: ImageResponse, nullable: true }) image!: ImageResponse | null;
  @ApiProperty({ example: '120.00', description: 'Cheapest pack' }) fromPrice!: string;
  @ApiProperty({ type: [String], example: ['250 g', '500 g'] }) packs!: string[];
  @ApiProperty() inStock!: boolean;
}

@Public()
@ApiTags('snacks')
@Controller('snacks')
export class SnacksController {
  constructor(private readonly snacks: SnacksService) {}

  @Get('products')
  @ApiOperation({ summary: 'Published snacks that have a price' })
  @ApiOkResponse({ type: [ProductSummaryResponse] })
  list(@Query() query: FeaturedQuery): Promise<ProductSummaryResponse[]> {
    return this.snacks.list(query.featured);
  }
}
