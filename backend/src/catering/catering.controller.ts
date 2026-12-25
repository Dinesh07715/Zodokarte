import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.js';
import { ErrorResponse } from '../common/error-response.js';
import { FeaturedQuery } from '../common/query.js';
import { CustomizationResponse, DailyMenuResponse, DishResponse, MenuResponse } from './catering.responses.js';
import { CateringService } from './catering.service.js';

@Public()
@ApiTags('catering')
@Controller('catering')
export class CateringController {
  constructor(private readonly catering: CateringService) {}

  @Get('menus')
  @ApiOperation({ summary: 'Catering menus on sale' })
  @ApiOkResponse({ type: [MenuResponse] })
  listMenus(@Query() query: FeaturedQuery): Promise<MenuResponse[]> {
    return this.catering.listMenus(query.featured);
  }

  @Get('menus/:slug')
  @ApiOperation({ summary: 'One catering menu' })
  @ApiOkResponse({ type: MenuResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  getMenu(@Param('slug') slug: string): Promise<MenuResponse> {
    return this.catering.getMenu(slug);
  }

  @Get('menus/:slug/customization')
  @ApiOperation({ summary: 'Dish swaps and extras offered on a menu' })
  @ApiOkResponse({ type: CustomizationResponse })
  @ApiNotFoundResponse({ type: ErrorResponse })
  getCustomization(@Param('slug') slug: string): Promise<CustomizationResponse> {
    return this.catering.getCustomization(slug);
  }

  @Get('dishes')
  @ApiOperation({ summary: 'Dishes the kitchen cooks' })
  @ApiOkResponse({ type: [DishResponse] })
  listDishes(@Query() query: FeaturedQuery): Promise<DishResponse[]> {
    return this.catering.listDishes(query.featured);
  }

  @Get('daily-menu/today')
  @ApiOperation({ summary: "Today's kitchen menu" })
  @ApiOkResponse({ type: DailyMenuResponse })
  getTodaysMenu(): Promise<DailyMenuResponse> {
    return this.catering.getTodaysMenu();
  }
}
