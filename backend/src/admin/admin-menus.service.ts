import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { freeSlug, retired } from '../common/reference.js';
import { mealsOf, type Meal } from '../common/meals.js';
import type { CateringMenu, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AuditService } from './audit.service.js';
import type { SaveMenuDto } from './menus.dto.js';

type Tx = Prisma.TransactionClient;
const MEALS_KEY = 'catering.menuMeals';

@Injectable()
export class AdminMenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** New menus start hidden: they have no dishes yet. */
  async create(actor: AuthUser, dto: SaveMenuDto): Promise<string> {
    checkGuests(dto);
    return this.prisma.$transaction(async (tx) => {
      const slug = await freeSlug(dto.name, 'menu', (slug) => tx.cateringMenu.findUnique({ where: { slug }, select: { name: true } }));
      const row = await tx.cateringMenu.create({ data: { ...toData(dto), slug, isActive: false } });
      await this.audit.record(tx, actor, { action: 'menu.added', entityType: 'menu', entityId: slug, after: row });
      await this.saveMeals(tx, actor, row.id, dto.meals);
      return slug;
    });
  }

  /** The web address stays, because links to it may exist. Bookings already made keep their name and price. */
  save(actor: AuthUser, slug: string, dto: SaveMenuDto): Promise<void> {
    checkGuests(dto);
    return this.change(actor, slug, 'menu.changed', async (tx, { id }) => {
      await tx.cateringMenu.update({ where: { id }, data: toData(dto) });
      await this.saveMeals(tx, actor, id, dto.meals);
    });
  }

  /** The meals of all menus are one setting, so the others in it are kept. */
  private async saveMeals(tx: Tx, actor: AuthUser, id: string, meals: Meal[] | undefined): Promise<void> {
    if (!meals) return;
    // One change at a time, or two menus saved at once would undo each other.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${MEALS_KEY}))`;
    const before = (await this.settings.getAll(tx))[MEALS_KEY];
    if (mealsOf(before, id).join() === meals.join()) return;
    const value = { ...before, [id]: meals };
    await tx.businessSetting.upsert({ where: { key: MEALS_KEY }, create: { key: MEALS_KEY, value }, update: { value } });
    await this.audit.record(tx, actor, { action: 'setting.changed', entityType: 'setting', entityId: MEALS_KEY, before, after: value });
  }

  setActive(actor: AuthUser, slug: string, isActive: boolean): Promise<void> {
    return this.change(actor, slug, 'menu.status_changed', async (tx, { id }) => {
      if (isActive && (await tx.menuItem.count({ where: { menuId: id, dish: { isActive: true, deletedAt: null } } })) === 0) {
        throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: 'Add at least one dish before showing this menu.' });
      }
      await tx.cateringMenu.update({ where: { id }, data: { isActive } });
    });
  }

  /** Dishes that stay keep their swaps; dishes that go take theirs with them. */
  setDishes(actor: AuthUser, slug: string, dishIds: string[]): Promise<void> {
    return this.change(actor, slug, 'menu.dishes_changed', async (tx, menu) => {
      if (menu.isActive && dishIds.length === 0) throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: 'A menu on sale needs at least one dish. Hide it first.' });
      if ((await tx.dish.count({ where: { id: { in: dishIds }, deletedAt: null } })) !== dishIds.length) throw new NotFoundException();
      await tx.menuItem.deleteMany({ where: { menuId: menu.id, dishId: { notIn: dishIds } } });
      for (const [sortOrder, dishId] of dishIds.entries()) {
        await tx.menuItem.upsert({ where: { menuId_dishId: { menuId: menu.id, dishId } }, create: { menuId: menu.id, dishId, sortOrder }, update: { sortOrder } });
      }
    });
  }

  /** Gone for everyone. Its bookings keep it, with the name, dishes and price they were made with. */
  async remove(actor: AuthUser, slug: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.cateringMenu.findFirst({ where: { slug, deletedAt: null } });
      if (!before) throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'This menu does not exist.' });
      await tx.cateringMenu.update({ where: { id: before.id }, data: { deletedAt: new Date(), isActive: false, categoryId: null, slug: retired(slug, before.id) } });
      await this.audit.record(tx, actor, { action: 'menu.deleted', entityType: 'menu', entityId: slug, before });
    });
  }

  private async change(actor: AuthUser, slug: string, action: string, apply: (tx: Tx, before: CateringMenu) => Promise<void>): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const load = () => tx.cateringMenu.findFirst({ where: { slug, deletedAt: null }, include: { items: { select: { dish: { select: { name: true } } }, orderBy: { sortOrder: 'asc' } } } });
      const before = await load();
      if (!before) throw new NotFoundException({ code: 'MENU_NOT_FOUND', message: 'This menu does not exist.' });
      await apply(tx, before);
      await this.audit.record(tx, actor, { action, entityType: 'menu', entityId: slug, before, after: await load() });
    });
  }
}

const toData = ({ imageUrl, imageAlt, description, meals: _meals, ...rest }: SaveMenuDto) => ({
  ...rest,
  description: description ?? null,
  coverImageUrl: imageUrl,
  coverImageAlt: imageUrl ? (imageAlt ?? rest.name) : null,
});

function checkGuests({ minGuests, maxGuests }: SaveMenuDto): void {
  if (maxGuests !== null && maxGuests < minGuests) {
    throw new UnprocessableEntityException({ code: 'GUESTS_INVALID', message: 'The most guests must be at least the fewest guests.' });
  }
}
