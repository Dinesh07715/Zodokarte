import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { cateringMenus, deliveryZones, dishCategories, placeholderProducts, productCategories } from './seed-data.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is not set');
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const ordered = <T extends object>(rows: T[]) => rows.map((row, i) => ({ ...row, sortOrder: i }));

/**
 * Safe to run on a live database: each table is filled only while it is empty, so
 * a re-run neither overwrites the owner's edits nor brings back rows they removed.
 */
await prisma.$transaction(async (tx) => {
  const report: Record<string, number> = {};
  if ((await tx.cateringMenu.count()) === 0)
    report.menus = (await tx.cateringMenu.createMany({ data: ordered(cateringMenus) })).count;
  if ((await tx.dishCategory.count()) === 0)
    report.dishCategories = (await tx.dishCategory.createMany({ data: ordered(dishCategories) })).count;
  if ((await tx.productCategory.count()) === 0)
    report.productCategories = (await tx.productCategory.createMany({ data: ordered(productCategories) })).count;
  if ((await tx.product.count()) === 0)
    report.draftProducts = (await tx.product.createMany({ data: ordered(placeholderProducts) })).count;
  if ((await tx.deliveryZone.count()) === 0)
    report.deliveryZones = (await tx.deliveryZone.createMany({ data: deliveryZones })).count;
  console.log('Seeded:', Object.keys(report).length ? report : 'nothing (already populated)');
});

await prisma.$disconnect();
