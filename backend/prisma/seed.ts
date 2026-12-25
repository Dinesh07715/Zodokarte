import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { businessSettings, cateringMenus, deliveryZones, dishCategories, placeholderProducts, productCategories, rotatingDishes } from './seed-data.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const ordered = <T extends object>(rows: T[]) => rows.map((row, i) => ({ ...row, sortOrder: i }));

const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Safe to run on a live database: each table is filled only while it is empty, so
 * a re-run neither overwrites the owner's edits nor brings back rows they removed.
 */
await prisma.$transaction(async (tx) => {
  const report: Record<string, number> = {};
  if ((await tx.cateringMenu.count()) === 0 && (await tx.dishCategory.count()) === 0) {
    const dishIds = new Map<string, string>();
    for (const [sortOrder, { dishes, ...category }] of dishCategories.entries()) {
      const { id: categoryId } = await tx.dishCategory.create({ data: { ...category, sortOrder } });
      const rows = await tx.dish.createManyAndReturn({ data: dishes.map((name) => ({ name, slug: slugify(name), categoryId, rotatesDaily: rotatingDishes.includes(name) })) });
      for (const dish of rows) dishIds.set(dish.name, dish.id);
    }
    for (const [sortOrder, { dishes, ...menu }] of cateringMenus.entries()) {
      const items = dishes.map((name, i) => {
        const dishId = dishIds.get(name);
        if (!dishId) throw new Error(`"${name}" in ${menu.name} has no category`);
        return { dishId, sortOrder: i };
      });
      await tx.cateringMenu.create({ data: { ...menu, sortOrder, items: { create: items } } });
    }
    report.menus = cateringMenus.length;
    report.dishes = dishIds.size;
  }
  if ((await tx.businessSetting.count()) === 0)
    report.settings = (await tx.businessSetting.createMany({ data: businessSettings })).count;
  if ((await tx.productCategory.count()) === 0)
    report.productCategories = (await tx.productCategory.createMany({ data: ordered(productCategories) })).count;
  if ((await tx.product.count()) === 0)
    report.draftProducts = (await tx.product.createMany({ data: ordered(placeholderProducts) })).count;
  if ((await tx.deliveryZone.count()) === 0)
    report.deliveryZones = (await tx.deliveryZone.createMany({ data: deliveryZones })).count;
  console.log('Seeded:', Object.keys(report).length ? report : 'nothing (already populated)');
});

await prisma.$disconnect();
