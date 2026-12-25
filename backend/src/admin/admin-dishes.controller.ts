import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../auth/access.js';
import { AdminDishesService } from './admin-dishes.service.js';
import { AdminDishResponse, GroupResponse, SaveDishDto, SaveGroupDto } from './menus.dto.js';

const Id = () => Param('id', ParseUUIDPipe);

/** Every change answers with the whole list. */
@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin')
export class AdminDishesController {
  constructor(private readonly dishes: AdminDishesService) {}

  @StaffOnly()
  @Get('dishes')
  @ApiOkResponse({ type: [AdminDishResponse] })
  list(): Promise<AdminDishResponse[]> {
    return this.dishes.list();
  }

  @Post('dishes')
  @ApiCreatedResponse({ type: [AdminDishResponse] })
  add(@CurrentUser() user: AuthUser, @Body() dto: SaveDishDto): Promise<AdminDishResponse[]> {
    return this.dishes.save(user, null, dto);
  }

  @Put('dishes/:id')
  @ApiOkResponse({ type: [AdminDishResponse] })
  save(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveDishDto): Promise<AdminDishResponse[]> {
    return this.dishes.save(user, id, dto);
  }

  @Get('courses')
  @ApiOperation({ summary: 'Rice, dal, curries… in serving order' })
  @ApiOkResponse({ type: [GroupResponse] })
  courses(): Promise<GroupResponse[]> {
    return this.dishes.listCourses();
  }

  @Post('courses')
  @ApiCreatedResponse({ type: [GroupResponse] })
  addCourse(@CurrentUser() user: AuthUser, @Body() dto: SaveGroupDto): Promise<GroupResponse[]> {
    return this.dishes.saveCourse(user, null, dto);
  }

  @Put('courses/:id')
  @ApiOkResponse({ type: [GroupResponse] })
  saveCourse(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveGroupDto): Promise<GroupResponse[]> {
    return this.dishes.saveCourse(user, id, dto);
  }

  @Get('menu-categories')
  @ApiOkResponse({ type: [GroupResponse] })
  menuCategories(): Promise<GroupResponse[]> {
    return this.dishes.listMenuCategories();
  }

  @Post('menu-categories')
  @ApiCreatedResponse({ type: [GroupResponse] })
  addMenuCategory(@CurrentUser() user: AuthUser, @Body() dto: SaveGroupDto): Promise<GroupResponse[]> {
    return this.dishes.saveMenuCategory(user, null, dto);
  }

  @Put('menu-categories/:id')
  @ApiOkResponse({ type: [GroupResponse] })
  saveMenuCategory(@CurrentUser() user: AuthUser, @Id() id: string, @Body() dto: SaveGroupDto): Promise<GroupResponse[]> {
    return this.dishes.saveMenuCategory(user, id, dto);
  }
}
