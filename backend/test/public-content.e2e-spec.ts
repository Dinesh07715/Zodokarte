import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { DailyMenuResponse, MenuResponse } from '../src/catering/catering.responses.js';
import { CateringService } from '../src/catering/catering.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let app: NestExpressApplication;
let prisma: PrismaService;
const get = async <T>(path: string, status = 200) =>
  (await request(app.getHttpServer()).get(`/api/v1${path}`).expect(status)).body as T;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
});
afterAll(() => app.close());

describe('catering menus', () => {
  it('lists all eight, and the three featured ones', async () => {
    expect(await get<MenuResponse[]>('/catering/menus')).toHaveLength(8);
    const featured = await get<MenuResponse[]>('/catering/menus?featured=true');
    expect(featured.map((m) => m.name)).toEqual(['Everyday Veg Meal', 'Festive Veg Spread', 'Grand Wedding Spread']);
  });

  it('returns prices as strings, the effective guest limit, and dishes in course order', async () => {
    const menu = await get<MenuResponse>('/catering/menus/classic-andhra-thali');
    expect(menu).toMatchObject({ pricePerPerson: '180.00', minGuests: 10, maxGuests: 2000, image: null });
    expect(menu.dishes.map((d) => d.name)).toEqual(['White Rice', 'Pappu (Dal)', 'Veg Curry', 'Rasam / Sambar', 'Sweet', 'Curd', 'Papad']);
    expect(menu).not.toHaveProperty('id');
  });

  it('hides inactive menus', async () => {
    const where = { slug: 'pulihara-feast' };
    await prisma.cateringMenu.update({ where, data: { isActive: false } });
    expect(await get('/catering/menus/pulihara-feast', 404)).toMatchObject({ error: { code: 'MENU_NOT_FOUND' } });
    expect(await get<MenuResponse[]>('/catering/menus')).toHaveLength(7);
    await prisma.cateringMenu.update({ where, data: { isActive: true } });
  });

  it('rejects a malformed filter', () => get('/catering/menus?featured=maybe', 400));
});

describe("today's menu", () => {
  it('says so when nothing is published, and keeps drafts private', async () => {
    const { date } = await get<DailyMenuResponse>('/catering/daily-menu/today');
    const { id } = await prisma.dailyMenu.create({ data: { date: new Date(date) } });
    expect(await get('/catering/daily-menu/today')).toEqual({ date, isPublished: false, note: null, dishes: [] });
    await prisma.dailyMenu.delete({ where: { id } });
  });

  it("switches at midnight in India, not in UTC", async () => {
    const dish = await prisma.dish.findUniqueOrThrow({ where: { slug: 'tomato-pappu' } });
    await prisma.dailyMenu.create({
      data: { date: new Date('2030-05-02'), status: 'PUBLISHED', items: { create: { dishId: dish.id } } },
    });
    const service = app.get(CateringService);
    expect(await service.getTodaysMenu(new Date('2030-05-01T18:29:00Z'))).toMatchObject({ date: '2030-05-01', isPublished: false });
    expect(await service.getTodaysMenu(new Date('2030-05-01T18:31:00Z'))).toMatchObject({
      date: '2030-05-02',
      isPublished: true,
      dishes: [{ name: 'Tomato Pappu', isAvailable: true }],
    });
    await prisma.dailyMenu.deleteMany();
  });
});

describe('snacks', () => {
  it('shows only published products that have a price', async () => {
    expect(await get('/snacks/products')).toEqual([]);
    const where = { slug: 'placeholder-snack-1' };
    await prisma.product.update({ where, data: { status: 'ACTIVE' } });
    expect(await get('/snacks/products')).toEqual([]);
    const variant = await prisma.productVariant.create({
      data: { product: { connect: where }, sku: 'T', label: '250 g', price: '99.5', inventory: { create: { quantity: 2, reserved: 2 } } },
    });
    expect(await get('/snacks/products')).toMatchObject([{ fromPrice: '99.50', packs: ['250 g'], inStock: false }]);
    await prisma.productVariant.delete({ where: { id: variant.id } });
    await prisma.product.update({ where, data: { status: 'DRAFT' } });
  });
});

it('lists the delivery bands nearest first, without internal pricing', async () => {
  const zones = await get<{ minKm: number; maxKm: number | null }[]>('/delivery/zones');
  expect(zones.map((z) => [z.minKm, z.maxKm])).toEqual([[0, 30], [30, 200], [200, null]]);
  expect(zones[0]).not.toHaveProperty('baseCharge');
});

it('publishes only approved, featured reviews and no customer data', async () => {
  const review = { authorName: 'Test', body: 'Text', isOwnerProvided: true };
  await prisma.review.createMany({
    data: [
      { ...review, isFeatured: true },
      { ...review, status: 'APPROVED' },
      { ...review, status: 'APPROVED', isFeatured: true, body: 'Shown' },
    ],
  });
  expect(await get('/reviews/featured')).toEqual([{ id: expect.any(String) as string, authorName: 'Test', rating: null, body: 'Shown' }]);
  await prisma.review.deleteMany();
});
