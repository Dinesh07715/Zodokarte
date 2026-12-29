import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { FeaturedQuery } from '../common/query.js';
import { OptionalText } from '../common/validators.js';
import { PackagingType } from '../generated/prisma/client.js';
import { ProductResponse, ProductSummaryResponse, SnackCategoryResponse } from './snacks.responses.js';
import { SnacksService } from './snacks.service.js';

const SORTS = ['name', 'price-low', 'price-high'] as const;

export class ProductsQuery extends FeaturedQuery {
  @ApiPropertyOptional({ description: 'Words in the name, description, ingredients or category' })
  @OptionalText() @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: 'Category slug' }) @OptionalText() @IsOptional() @IsString() @MaxLength(200) category?: string;

  @ApiPropertyOptional({ description: 'Comma-separated: any of these kinds of packaging', example: 'TRAVEL_SAFE,VACUUM_SEALED' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',') : value))
  @IsArray() @IsEnum(PackagingType, { each: true })
  packaging?: PackagingType[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ enum: SORTS, description: "Default: the owner's order" }) @IsOptional() @IsIn(SORTS) sort?: (typeof SORTS)[number];
}

@Public()
@ApiTags('snacks')
@Controller('snacks')
export class SnacksController {
  constructor(private readonly snacks: SnacksService) {}

  @Get('products')
  @ApiOperation({ summary: 'Published snacks: search, filter and sort' })
  @ApiOkResponse({ type: [ProductSummaryResponse] })
  list(@Query() query: ProductsQuery): Promise<ProductSummaryResponse[]> {
    return this.snacks.list(query);
  }

  @Get('products/:slug')
  @ApiOkResponse({ type: ProductResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  get(@Param('slug') slug: string): Promise<ProductResponse> {
    return this.snacks.get(slug);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Categories that have something on sale or a photo' })
  @ApiOkResponse({ type: [SnackCategoryResponse] })
  categories(): Promise<SnackCategoryResponse[]> {
    return this.snacks.listCategories();
  }
}
