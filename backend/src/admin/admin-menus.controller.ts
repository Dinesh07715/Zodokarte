import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, UnprocessableEntityException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../auth/access.js';
import { MEALS, mealsOf, type Meal } from '../common/meals.js';
import { money } from '../common/response.js';
import { IsMoney, OptionalText, Text } from '../common/validators.js';
import { ChargeType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AdminMenusService } from './admin-menus.service.js';
import { AuditService } from './audit.service.js';
import { SaveMenuDto, SetMenuActiveDto, SetMenuDishesDto } from './menus.dto.js';

class UpdateMenuDto {
  @ApiProperty() @IsBoolean() isCustomizable!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'null: use the general minimum' })
  @ValidateIf((o: UpdateMenuDto) => o.customizationMinGuests !== null) @IsInt() @Min(1) @Max(100_000)
  customizationMinGuests!: number | null;
}
class CreateSwapDto {
  @ApiProperty() @IsUUID() menuItemId!: string;
  @ApiProperty() @IsUUID() replacementDishId!: string;
  @ApiProperty({ example: '15.00', description: 'Required: write 0 for a free swap' }) @IsMoney() extraPerPerson!: string;
}
class CreateAddonDto {
  @ApiProperty() @Text() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(300) description?: string;
  @ApiProperty({ enum: ChargeType }) @IsEnum(ChargeType) chargeType!: ChargeType;
  @ApiProperty({ example: '20.00' }) @IsMoney() price!: string;
  @ApiProperty({ description: 'Offer it on every menu' }) @IsBoolean() onEveryMenu!: boolean;
}

class NamedResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
class AdminMenuSummaryResponse {
  @ApiProperty({ type: String, nullable: true }) imageUrl!: string | null;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() pricePerPerson!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() isFeatured!: boolean;
  @ApiProperty() dishCount!: number;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty() isCustomizable!: boolean;
  @ApiProperty({ description: 'Swaps and extras set up so far. 0 on a customisable menu means pending configuration.' }) optionCount!: number;
}
class AdminSwapResponse extends NamedResponse {
  @ApiProperty() extraPerPerson!: string;
}
class AdminMenuItemResponse extends NamedResponse {
  @ApiProperty() dishId!: string;
  @ApiProperty({ description: 'false: the dish is hidden, so customers do not see it here' }) isActive!: boolean;
  @ApiProperty() course!: string;
  @ApiProperty({ type: [AdminSwapResponse] }) swaps!: AdminSwapResponse[];
}
class AdminAddonResponse extends NamedResponse {
  @ApiProperty({ enum: ChargeType }) chargeType!: ChargeType;
  @ApiProperty() price!: string;
  @ApiProperty() onEveryMenu!: boolean;
}
class AdminMenuResponse extends AdminMenuSummaryResponse {
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) categoryId!: string | null;
  @ApiProperty({ enum: MEALS, isArray: true, description: 'What it can be booked for' }) meals!: Meal[];
  @ApiProperty() minGuests!: number;
  @ApiProperty({ type: Number, nullable: true }) maxGuests!: number | null;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ type: String, nullable: true }) imageAlt!: string | null;
  @ApiProperty({ type: Number, nullable: true }) customizationMinGuests!: number | null;
  @ApiProperty({ type: [AdminMenuItemResponse] }) items!: AdminMenuItemResponse[];
  @ApiProperty({ type: [AdminAddonResponse] }) addons!: AdminAddonResponse[];
  @ApiProperty({ type: [AdminMenuItemResponse], description: 'Every dish that can be served or offered as a replacement' }) dishes!: { id: string; name: string; course: string }[];
}

/** Menus: what is on them, what they cost, and what customers may change. */
@Roles('ADMIN', 'SUPER_ADMIN')
@ApiTags('admin')
@Controller('admin/menus')
export class AdminMenusController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly menus: AdminMenusService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  @ApiOkResponse({ type: [AdminMenuSummaryResponse] })
  async list(): Promise<AdminMenuSummaryResponse[]> {
    const [menus, shared] = await Promise.all([
      this.prisma.cateringMenu.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { category: true, items: { include: { _count: { select: { swapOptions: true } } } }, _count: { select: { addons: true } } },
      }),
      this.prisma.menuAddon.count({ where: { menuId: null } }),
    ]);
    return menus.map((menu) => ({
      slug: menu.slug,
      name: menu.name,
      pricePerPerson: money(menu.pricePerPerson),
      imageUrl: menu.coverImageUrl,
      isActive: menu.isActive,
      isFeatured: menu.isFeatured,
      dishCount: menu.items.length,
      category: menu.category?.name ?? null,
      isCustomizable: menu.isCustomizable,
      optionCount: menu.items.reduce((sum, item) => sum + item._count.swapOptions, menu._count.addons + shared),
    }));
  }

  @Get(':slug')
  @ApiOkResponse({ type: AdminMenuResponse })
  async get(@Param('slug') slug: string): Promise<AdminMenuResponse> {
    const menu = await this.prisma.cateringMenu.findFirst({
      where: { slug, deletedAt: null },
      include: {
        category: true,
        items: {
          orderBy: [{ dish: { category: { sortOrder: 'asc' } } }, { sortOrder: 'asc' }],
          include: { dish: { include: { category: true } }, swapOptions: { include: { replacementDish: true }, orderBy: { extraPerPerson: 'asc' } } },
        },
      },
    });
    if (!menu) throw new NotFoundException();
    const [addons, dishes, meals] = await Promise.all([
      this.prisma.menuAddon.findMany({ where: { OR: [{ menuId: menu.id }, { menuId: null }] }, orderBy: { name: 'asc' } }),
      this.prisma.dish.findMany({ where: { isActive: true, deletedAt: null }, orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }], include: { category: true } }),
      this.settings.get('catering.menuMeals'),
    ]);
    return {
      meals: mealsOf(meals, menu.id),
      slug: menu.slug,
      name: menu.name,
      description: menu.description,
      categoryId: menu.categoryId,
      category: menu.category?.name ?? null,
      pricePerPerson: money(menu.pricePerPerson),
      minGuests: menu.minGuests,
      maxGuests: menu.maxGuests,
      isActive: menu.isActive,
      isFeatured: menu.isFeatured,
      sortOrder: menu.sortOrder,
      imageUrl: menu.coverImageUrl,
      imageAlt: menu.coverImageAlt,
      dishCount: menu.items.length,
      isCustomizable: menu.isCustomizable,
      customizationMinGuests: menu.customizationMinGuests,
      optionCount: menu.items.reduce((sum, item) => sum + item.swapOptions.length, addons.length),
      items: menu.items.map((item) => ({
        id: item.id,
        dishId: item.dishId,
        isActive: item.dish.isActive && !item.dish.deletedAt,
        name: item.dish.name,
        course: item.dish.category.name,
        swaps: item.swapOptions.map((o) => ({ id: o.id, name: o.replacementDish.name, extraPerPerson: money(o.extraPerPerson) })),
      })),
      addons: addons.map((a) => ({ id: a.id, name: a.name, chargeType: a.chargeType, price: money(a.price), onEveryMenu: a.menuId === null })),
      dishes: dishes.map((dish) => ({ id: dish.id, name: dish.name, course: dish.category.name })),
    };
  }

  @Post()
  @ApiOperation({ summary: 'Add a menu. It stays hidden until it has dishes and is shown.' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: SaveMenuDto): Promise<AdminMenuResponse> {
    return this.get(await this.menus.create(user, dto));
  }

  @Put(':slug')
  @ApiOperation({ summary: 'Name, price, guests and photograph' })
  @ApiOkResponse({ type: AdminMenuResponse })
  async save(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() dto: SaveMenuDto): Promise<AdminMenuResponse> {
    await this.menus.save(user, slug, dto);
    return this.get(slug);
  }

  @Delete(':slug')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a menu. Bookings of it stay as they are.' })
  remove(@CurrentUser() user: AuthUser, @Param('slug') slug: string): Promise<void> {
    return this.menus.remove(user, slug);
  }

  @Patch(':slug/status')
  @ApiOperation({ summary: 'Show or hide a menu' })
  @ApiOkResponse({ type: AdminMenuResponse })
  async setActive(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() { isActive }: SetMenuActiveDto): Promise<AdminMenuResponse> {
    await this.menus.setActive(user, slug, isActive);
    return this.get(slug);
  }

  @Put(':slug/dishes')
  @ApiOperation({ summary: 'Set which dishes are on the menu, in order' })
  @ApiOkResponse({ type: AdminMenuResponse })
  async setDishes(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() { dishIds }: SetMenuDishesDto): Promise<AdminMenuResponse> {
    await this.menus.setDishes(user, slug, dishIds);
    return this.get(slug);
  }

  @Patch(':slug')
  @ApiOperation({ summary: 'Allow or stop changes to a menu' })
  @ApiOkResponse({ type: AdminMenuResponse })
  async update(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() dto: UpdateMenuDto): Promise<AdminMenuResponse> {
    const { isCustomizable, customizationMinGuests } = await this.get(slug);
    await this.prisma.$transaction(async (tx) => {
      await tx.cateringMenu.update({ where: { slug }, data: dto });
      await this.audit.record(tx, user, { action: 'menu.customization_changed', entityType: 'menu', entityId: slug, before: { isCustomizable, customizationMinGuests }, after: dto });
    });
    return this.get(slug);
  }

  @Post(':slug/swaps')
  @ApiOperation({ summary: 'Offer a replacement for one dish' })
  async addSwap(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() dto: CreateSwapDto): Promise<AdminMenuResponse> {
    const item = await this.prisma.menuItem.findFirst({ where: { id: dto.menuItemId, menu: { slug } } });
    const dish = await this.prisma.dish.findFirst({ where: { id: dto.replacementDishId, isActive: true, deletedAt: null } });
    if (!item || !dish) throw new NotFoundException();
    if (item.dishId === dish.id) throw new UnprocessableEntityException({ code: 'SAME_DISH', message: 'Choose a different dish as the replacement.' });
    await this.prisma.$transaction(async (tx) => {
      const option = await tx.menuCustomizationOption.create({ data: dto });
      await tx.menuItem.update({ where: { id: item.id }, data: { isSwappable: true } });
      await this.audit.record(tx, user, { action: 'menu.swap_added', entityType: 'menu', entityId: slug, after: option });
    });
    return this.get(slug);
  }

  @Delete(':slug/swaps/:id')
  @HttpCode(200)
  async removeSwap(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('id', ParseUUIDPipe) id: string): Promise<AdminMenuResponse> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.menuCustomizationOption.delete({ where: { id, menuItem: { menu: { slug } } } });
      await this.audit.record(tx, user, { action: 'menu.swap_removed', entityType: 'menu', entityId: slug, before });
    });
    return this.get(slug);
  }

  @Post(':slug/addons')
  @ApiOperation({ summary: 'Offer an extra on this menu or on all' })
  async addAddon(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Body() { onEveryMenu, ...dto }: CreateAddonDto): Promise<AdminMenuResponse> {
    const menu = await this.prisma.cateringMenu.findFirst({ where: { slug, deletedAt: null } });
    if (!menu) throw new NotFoundException();
    await this.prisma.$transaction(async (tx) => {
      const addon = await tx.menuAddon.create({ data: { ...dto, menuId: onEveryMenu ? null : menu.id } });
      await this.audit.record(tx, user, { action: 'menu.addon_added', entityType: 'menu', entityId: slug, after: addon });
    });
    return this.get(slug);
  }

  @Delete(':slug/addons/:id')
  @HttpCode(200)
  async removeAddon(@CurrentUser() user: AuthUser, @Param('slug') slug: string, @Param('id', ParseUUIDPipe) id: string): Promise<AdminMenuResponse> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.menuAddon.delete({ where: { id, OR: [{ menuId: null }, { menu: { slug } }] } });
      await this.audit.record(tx, user, { action: 'menu.addon_removed', entityType: 'menu', entityId: slug, before });
    });
    return this.get(slug);
  }
}
