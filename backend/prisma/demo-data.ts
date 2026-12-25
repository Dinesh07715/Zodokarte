import type { PackagingType, PrismaClient } from '../src/generated/prisma/client.js';

/**
 * INVENTED sample values, so that developers and automated tests can use online booking and snack ordering.
 * They are not the owner's limits, products, prices, distances or terms and must never reach a live database.
 */
export const demoSettings = {
  'catering.maxBookingsPerSlot': 2,
  'catering.maxGuestsPerSlot': 300,
  'payments.advance': { type: 'PERCENTAGE', value: 25 },
  'payments.cancellationPolicy': 'SAMPLE TEXT FOR DEVELOPMENT ONLY. The real cancellation and refund policy has not been written yet.',
  'catering.onlineBookingEnabled': true,
  'snacks.cancellationPolicy': 'SAMPLE TEXT FOR DEVELOPMENT ONLY. The real cancellation policy for snack orders has not been written yet.',
  'snacks.onlineOrderingEnabled': true,
  'payments.onlineEnabled': true,
};

export const DEMO_MENU = 'grand-wedding-spread';
export const demoAddon = { name: 'Sample live counter', description: 'Development sample', chargeType: 'FLAT', price: '1500' } as const;
export const demoSwap = { from: 'Veg Curry', to: 'Guthuvankaya Curry', extraPerPerson: '15' };

const sample = 'Development sample, not a real product.';
export const demoProducts = [
  { slug: 'sample-fresh-snack', name: 'Sample fresh snack', packagingOptions: ['FRESH'], description: sample, packs: [['250 g', '90']] },
  { slug: 'sample-dry-mixture', name: 'Sample dry mixture', packagingOptions: ['TRAVEL_SAFE'], description: sample, ingredients: 'Sample ingredients', packs: [['250 g', '110'], ['500 g', '200']] },
  { slug: 'sample-vacuum-snack', name: 'Sample vacuum-packed snack', packagingOptions: ['TRAVEL_SAFE', 'VACUUM_SEALED'], description: sample, packs: [['400 g', '180.50']] },
  { slug: 'sample-sold-out-snack', name: 'Sample sold-out snack', packagingOptions: ['TRAVEL_SAFE'], description: sample, packs: [['250 g', '100']], stock: 0 },
] satisfies { slug: string; name: string; packagingOptions: PackagingType[]; description: string; ingredients?: string; packs: [label: string, price: string][]; stock?: number }[];
export const DEMO_STOCK = 1000;

/** By distance band. The distances are made up. */
export const demoPincodes = { local: '500001', regional: '506002', far: '530001' };
const demoDistances: Record<keyof typeof demoPincodes, string> = { local: '10', regional: '150', far: '620' };
export const demoCharges = [
  { minKm: 0, baseCharge: '40', perKmCharge: '2', freeAboveAmount: '1000', minOrderAmount: '100' },
  { minKm: 30, baseCharge: '120', perKmCharge: '0', freeAboveAmount: null, minOrderAmount: '200' },
  { minKm: 200, baseCharge: '180', perKmCharge: '0', freeAboveAmount: null, minOrderAmount: '300' },
];

async function loadDemoSnacks(prisma: PrismaClient): Promise<void> {
  const category = await prisma.productCategory.findFirst({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
  for (const { packs, stock = DEMO_STOCK, ...product } of demoProducts) {
    if (await prisma.product.findUnique({ where: { slug: product.slug } })) continue;
    await prisma.product.create({
      data: {
        ...product,
        status: 'ACTIVE',
        categoryId: category?.id,
        variants: { create: packs.map(([label, price]) => ({ label, price, sku: `${product.slug}-${label}`, inventory: { create: { quantity: stock } } })) },
      },
    });
  }
  for (const { minKm, ...charges } of demoCharges) await prisma.deliveryZone.updateMany({ where: { minKm }, data: charges });
  for (const [band, pincode] of Object.entries(demoPincodes) as [keyof typeof demoPincodes, string][]) {
    const data = { distanceKm: demoDistances[band], note: 'Sample distance' };
    await prisma.deliveryPincode.upsert({ where: { pincode }, create: { pincode, ...data }, update: data });
  }
}

export async function loadDemoData(prisma: PrismaClient): Promise<void> {
  for (const [key, value] of Object.entries(demoSettings)) {
    await prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  await loadDemoSnacks(prisma);
  const menu = await prisma.cateringMenu.update({ where: { slug: DEMO_MENU }, data: { isCustomizable: true } });
  const replacement = await prisma.dish.findFirstOrThrow({ where: { name: demoSwap.to } });
  const item = await prisma.menuItem.findFirstOrThrow({ where: { menuId: menu.id, dish: { name: demoSwap.from } } });
  await prisma.menuItem.update({ where: { id: item.id }, data: { isSwappable: true } });
  const option = { menuItemId: item.id, replacementDishId: replacement.id };
  await prisma.menuCustomizationOption.upsert({
    where: { menuItemId_replacementDishId: option },
    create: { ...option, extraPerPerson: demoSwap.extraPerPerson },
    update: {},
  });
  if (!(await prisma.menuAddon.findFirst({ where: { name: demoAddon.name } }))) {
    await prisma.menuAddon.create({ data: { ...demoAddon, menuId: menu.id } });
  }
}
