import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { retired, freeSlug } from '../common/reference.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';
import type { AdminDishResponse, GroupResponse, SaveDishDto, SaveGroupDto } from './menus.dto.js';

const include = {
  category: true,
  menuItems: { where: { menu: { deletedAt: null } }, include: { menu: { select: { name: true, isActive: true } } } },
} satisfies Prisma.DishInclude;

const toDish = (dish: Prisma.DishGetPayload<{ include: typeof include }>): AdminDishResponse => ({
  id: dish.id,
  name: dish.name,
  description: dish.description ?? undefined,
  categoryId: dish.categoryId,
  course: dish.category.name,
  isPremium: dish.isPremium,
  isFeatured: dish.isFeatured,
  rotatesDaily: dish.rotatesDaily,
  isActive: dish.isActive,
  imageUrl: dish.imageUrl,
  menus: dish.menuItems.map((item) => item.menu.name),
});

@Injectable()
export class AdminDishesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<AdminDishResponse[]> {
    const rows = await this.prisma.dish.findMany({ where: { deletedAt: null }, orderBy: [{ category: { sortOrder: 'asc' } }, { name: 'asc' }], include });
    return rows.map(toDish);
  }

  /** `id` is null for a new dish. */
  async save(actor: AuthUser, id: string | null, { description, ...dto }: SaveDishDto): Promise<AdminDishResponse[]> {
    const data = { ...dto, description: description ?? null };
    await this.prisma.$transaction(async (tx) => {
      const before = id ? await tx.dish.findFirst({ where: { id, deletedAt: null }, include }) : undefined;
      if (before === null) throw new NotFoundException({ code: 'DISH_NOT_FOUND', message: 'This dish does not exist.' });
      if (before?.isActive && !dto.isActive) await this.checkMenusSurvive(tx, before.id);
      const row = before ? await tx.dish.update({ where: { id: before.id }, data, include }) : await tx.dish.create({ data: { ...data, slug: await freeSlug(dto.name, 'dish', (slug) => tx.dish.findUnique({ where: { slug }, select: { name: true } })) }, include });
      await this.audit.record(tx, actor, { action: before ? 'dish.changed' : 'dish.added', entityType: 'dish', entityId: row.id, before: before && toDish(before), after: toDish(row) });
    });
    return this.list();
  }

  /** Gone from every menu and every day. Bookings keep the names of their dishes. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.dish.findFirst({ where: { id, deletedAt: null }, include });
      if (!before) throw new NotFoundException({ code: 'DISH_NOT_FOUND', message: 'This dish does not exist.' });
      await this.checkMenusSurvive(tx, id);
      await tx.menuCustomizationOption.deleteMany({ where: { replacementDishId: id } });
      await tx.menuItem.deleteMany({ where: { dishId: id } });
      await tx.dailyMenuItem.deleteMany({ where: { dishId: id } });
      await tx.dish.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, isFeatured: false, slug: retired(before.slug, id) } });
      await this.audit.record(tx, actor, { action: 'dish.deleted', entityType: 'dish', entityId: id, before: toDish(before) });
    });
  }

  /** Every dish has a course, so only an empty one can go. */
  async removeCourse(actor: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.dishCategory.findUniqueOrThrow({ where: { id }, include: { dishes: { where: { deletedAt: null }, select: { name: true }, orderBy: { name: 'asc' } } } });
      if (before.dishes.length > 0) {
        throw new ConflictException({ code: 'CATEGORY_IN_USE', message: `${before.name} still has ${before.dishes.map(({ name }) => name).join(', ')}. Delete these, or give them another category, under Catering, Products.` });
      }
      // Deleted dishes, which old bookings point to, need some course too.
      const other = await tx.dishCategory.findFirst({ where: { id: { not: id } } });
      if (other) await tx.dish.updateMany({ where: { categoryId: id }, data: { categoryId: other.id } });
      else if ((await tx.dish.count({ where: { categoryId: id } })) > 0) throw new ConflictException({ code: 'CATEGORY_IN_USE', message: 'This is the last category. Add another one first.' });
      await tx.dishCategory.delete({ where: { id } });
      await this.audit.record(tx, actor, { action: 'course.deleted', entityType: 'course', entityId: id, before });
    });
  }

  /** Its menus stay, without a category. */
  async removeMenuCategory(actor: AuthUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.menuCategory.delete({ where: { id } });
      await this.audit.record(tx, actor, { action: 'menu_category.deleted', entityType: 'menu_category', entityId: id, before });
    });
  }

  /** A hidden dish vanishes from menus. No menu on sale may end up without any. */
  private async checkMenusSurvive(tx: Prisma.TransactionClient, dishId: string): Promise<void> {
    const emptied = await tx.cateringMenu.findFirst({
      where: { isActive: true, deletedAt: null, items: { some: { dishId }, none: { dishId: { not: dishId }, dish: { isActive: true, deletedAt: null } } } },
    });
    if (emptied) throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: `${emptied.name} would have no dishes left. Change or hide that menu first.` });
  }

  async listCourses(): Promise<GroupResponse[]> {
    const rows = await this.prisma.dishCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { dishes: { where: { deletedAt: null } } } } } });
    return rows.map(({ id, name, sortOrder, _count }) => ({ id, name, sortOrder, count: _count.dishes }));
  }

  async saveCourse(actor: AuthUser, id: string | null, dto: SaveGroupDto): Promise<GroupResponse[]> {
    await this.prisma.$transaction(async (tx) => {
      const before = id ? await tx.dishCategory.findUniqueOrThrow({ where: { id } }) : undefined;
      const row = id ? await tx.dishCategory.update({ where: { id }, data: dto }) : await tx.dishCategory.create({ data: { ...dto, slug: await freeSlug(dto.name, 'category', (slug) => tx.dishCategory.findUnique({ where: { slug }, select: { name: true } })) } });
      await this.audit.record(tx, actor, { action: id ? 'course.changed' : 'course.added', entityType: 'course', entityId: row.id, before, after: row });
    });
    return this.listCourses();
  }

  async listMenuCategories(): Promise<GroupResponse[]> {
    const rows = await this.prisma.menuCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { menus: { where: { deletedAt: null } } } } } });
    return rows.map(({ id, name, sortOrder, _count }) => ({ id, name, sortOrder, count: _count.menus }));
  }

  async saveMenuCategory(actor: AuthUser, id: string | null, dto: SaveGroupDto): Promise<GroupResponse[]> {
    await this.prisma.$transaction(async (tx) => {
      const before = id ? await tx.menuCategory.findUniqueOrThrow({ where: { id } }) : undefined;
      const row = id ? await tx.menuCategory.update({ where: { id }, data: dto }) : await tx.menuCategory.create({ data: { ...dto, slug: await freeSlug(dto.name, 'category', (slug) => tx.menuCategory.findUnique({ where: { slug }, select: { name: true } })) } });
      await this.audit.record(tx, actor, { action: id ? 'menu_category.changed' : 'menu_category.added', entityType: 'menu_category', entityId: row.id, before, after: row });
    });
    return this.listMenuCategories();
  }
}
