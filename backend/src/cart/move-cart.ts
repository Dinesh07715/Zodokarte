import type { Prisma } from '../generated/prisma/client.js';

/** Puts what is in one cart into the customer's own. Its PIN code, chosen last, goes along. */
export async function moveCart(tx: Prisma.TransactionClient, from: { id: string; pincode: string | null; placeId: string | null }, userId: string): Promise<void> {
  const pincode = from.pincode ? { pincode: from.pincode, placeId: from.placeId } : {};
  const { id } = await tx.cart.upsert({ where: { userId }, create: { userId, ...pincode }, update: pincode });
  await tx.$executeRaw`
    INSERT INTO cart_items (id, cart_id, variant_id, quantity)
    SELECT gen_random_uuid(), ${id}::uuid, variant_id, quantity FROM cart_items WHERE cart_id = ${from.id}::uuid
    ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = LEAST(1000, cart_items.quantity + EXCLUDED.quantity)`;
  await tx.cart.delete({ where: { id: from.id } });
}
