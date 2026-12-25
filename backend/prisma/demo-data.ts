import type { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * INVENTED sample values, so that developers and automated tests can use online booking.
 * They are not the owner's limits, prices or terms and must never reach a live database.
 */
export const demoSettings = {
  'catering.maxBookingsPerSlot': 2,
  'catering.maxGuestsPerSlot': 300,
  'payments.advance': { type: 'PERCENTAGE', value: 25 },
  'payments.cancellationPolicy': 'SAMPLE TEXT FOR DEVELOPMENT ONLY. The real cancellation and refund policy has not been written yet.',
  'catering.onlineBookingEnabled': true,
};

export const DEMO_MENU = 'grand-wedding-spread';
export const demoAddon = { name: 'Sample live counter', description: 'Development sample', chargeType: 'FLAT', price: '1500' } as const;
export const demoSwap = { from: 'Veg Curry', to: 'Guthuvankaya Curry', extraPerPerson: '15' };

export async function loadDemoData(prisma: PrismaClient): Promise<void> {
  for (const [key, value] of Object.entries(demoSettings)) {
    await prisma.businessSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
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
