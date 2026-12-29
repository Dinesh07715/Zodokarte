import { Injectable, NotFoundException } from '@nestjs/common';
import { businessDay } from '../common/business-time.js';
import { mealsOf, type Meal } from '../common/meals.js';
import { image, money } from '../common/response.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CustomizationResponse, DailyMenuResponse, DishResponse, MenuResponse } from './catering.responses.js';

const servable = { isActive: true, deletedAt: null } satisfies Prisma.DishWhereInput;

/** Dishes in course order, then the owner's order. */
const dishLines = {
  where: { dish: servable },
  orderBy: [{ dish: { category: { sortOrder: 'asc' } } }, { sortOrder: 'asc' }],
  include: { dish: { include: { category: true } } },
} satisfies Prisma.MenuItemFindManyArgs & Prisma.DailyMenuItemFindManyArgs;

type DishRow = Prisma.DishGetPayload<{ include: { category: true } }>;
type MenuRow = Prisma.CateringMenuGetPayload<{ include: { items: typeof dishLines; category: true } }>;

@Injectable()
export class CateringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async listMenus(featured?: boolean): Promise<MenuResponse[]> {
    const [menus, maxGuests, meals] = await Promise.all([
      this.prisma.cateringMenu.findMany({
        where: { isActive: true, deletedAt: null, isFeatured: featured },
        // As the owner ordered the categories. Menus without one come last.
        orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
        include: { items: dishLines, category: true },
      }),
      this.settings.get('catering.maxGuests'),
      this.settings.get('catering.menuMeals'),
    ]);
    return menus.map((menu) => toMenu(menu, maxGuests, meals));
  }

  async getMenu(slug: string): Promise<MenuResponse> {
    const [menu, maxGuests, meals] = await Promise.all([
      this.prisma.cateringMenu.findFirst({ where: { slug, isActive: true, deletedAt: null }, include: { items: dishLines, category: true } }),
      this.settings.get('catering.maxGuests'),
      this.settings.get('catering.menuMeals'),
    ]);
    if (!menu) throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'This menu is not available.' });
    return toMenu(menu, maxGuests, meals);
  }

  /** What a customer may change on this menu, as far as the owner has configured it. */
  async getCustomization(slug: string): Promise<CustomizationResponse> {
    const menu = await this.prisma.cateringMenu.findFirst({ where: { slug, isActive: true, deletedAt: null } });
    if (!menu) throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'This menu is not available.' });
    if (!menu.isCustomizable) return { swaps: [], addons: [] };
    const [items, addons, businessMinimum] = await Promise.all([
      this.prisma.menuItem.findMany({
        where: { menuId: menu.id, isSwappable: true, dish: servable },
        orderBy: dishLines.orderBy,
        include: {
          dish: { include: { category: true } },
          swapOptions: { where: { isActive: true, replacementDish: servable }, include: { replacementDish: true }, orderBy: { extraPerPerson: 'asc' } },
        },
      }),
      this.prisma.menuAddon.findMany({
        where: { isActive: true, AND: [{ OR: [{ menuId: menu.id }, { menuId: null }] }, { OR: [{ dishId: null }, { dish: servable }] }] },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.settings.get('catering.customizationMinGuests'),
    ]);
    const minimum = menu.customizationMinGuests ?? businessMinimum;
    return {
      swaps: items
        .filter((item) => item.swapOptions.length > 0)
        .map((item) => ({
          name: item.dish.name,
          course: item.dish.category.name,
          options: item.swapOptions.map((option) => ({
            id: option.id,
            name: option.replacementDish.name,
            extraPerPerson: money(option.extraPerPerson),
            minGuests: option.minGuests ?? minimum,
          })),
        })),
      addons: addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
        description: addon.description,
        chargeType: addon.chargeType,
        price: money(addon.price),
        minGuests: addon.minGuests ?? minimum,
      })),
    };
  }

  async listDishes(featured?: boolean): Promise<DishResponse[]> {
    const dishes = await this.prisma.dish.findMany({
      where: { ...servable, isFeatured: featured },
      orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }],
      include: { category: true },
    });
    return dishes.map(toDish);
  }

  async getTodaysMenu(now = new Date()): Promise<DailyMenuResponse> {
    const date = businessDay(await this.settings.get('business.timezone'), now);
    const menu = await this.prisma.dailyMenu.findFirst({
      where: { date: new Date(date), status: 'PUBLISHED' },
      include: { items: dishLines },
    });
    return {
      date,
      isPublished: menu !== null,
      note: menu?.note ?? null,
      dishes: menu?.items.map((item) => ({ ...toDish(item.dish), isAvailable: item.isAvailable })) ?? [],
    };
  }
}

const toDish = (dish: DishRow): DishResponse => ({
  name: dish.name,
  description: dish.description,
  image: image(dish.imageUrl, dish.name),
  course: { slug: dish.category.slug, name: dish.category.name },
  rotatesDaily: dish.rotatesDaily,
});

const toMenu = (menu: MenuRow, businessMaxGuests: number, meals: Record<string, Meal[]>): MenuResponse => ({
  slug: menu.slug,
  name: menu.name,
  category: menu.category?.name ?? null,
  description: menu.description,
  pricePerPerson: money(menu.pricePerPerson),
  minGuests: menu.minGuests,
  maxGuests: menu.maxGuests ?? businessMaxGuests,
  meals: mealsOf(meals, menu.id),
  image: image(menu.coverImageUrl, menu.coverImageAlt ?? menu.name),
  dishes: menu.items.map((item) => toDish(item.dish)),
});
