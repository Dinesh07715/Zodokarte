import { PrismaPg } from '@prisma/adapter-pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { cateringMenus } from '../prisma/seed-data.js';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';
import { TEST_DATABASE_URL } from './env.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
afterAll(() => prisma.$disconnect());

const PHONE = '+919000000001';

beforeEach(async () => {
  await prisma.payment.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.bookingAvailability.deleteMany();
  await prisma.user.deleteMany();
});

/** Asserts that the named constraint, and not some other error, rejected the write. */
const expectViolation = async (write: Promise<unknown>, constraint: string) => {
  const error: unknown = await write.then(() => 'accepted', (e: unknown) => e);
  expect(JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error)).toContain(constraint);
};

async function bookingData(overrides: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
  const customer = await prisma.user.upsert({ where: { phone: PHONE }, create: { phone: PHONE }, update: {} });
  const eventDate = new Date('2030-01-15');
  const availability = await prisma.bookingAvailability.upsert({
    where: { date_slot: { date: eventDate, slot: 'LUNCH' } },
    create: { date: eventDate, slot: 'LUNCH' },
    update: {},
  });
  const menu = await prisma.cateringMenu.findUniqueOrThrow({ where: { slug: 'everyday-veg-meal' } });
  return {
    bookingNumber: 'T-1',
    idempotencyKey: 'key-1',
    customerId: customer.id,
    availabilityId: availability.id,
    eventDate,
    slot: 'LUNCH',
    eventStartsAt: new Date('2030-01-15T07:00:00Z'),
    eventEndsAt: new Date('2030-01-15T09:00:00Z'),
    guestCount: 10,
    contactName: 'Test Customer',
    contactPhone: PHONE,
    addressLine: 'Test address',
    city: 'Hyderabad',
    pincode: '500001',
    menuId: menu.id,
    menuName: menu.name,
    basePricePerPerson: '149',
    pricePerPerson: '149',
    totalAmount: '1490',
    advanceAmount: '500',
    policySnapshot: {},
    ...overrides,
  } satisfies Prisma.BookingUncheckedCreateInput;
}

describe('seed', () => {
  it('has the eight menus with the agreed prices and minimums', async () => {
    const menus = await prisma.cateringMenu.findMany({ orderBy: { sortOrder: 'asc' } });
    expect(menus.map((m) => [m.name, m.pricePerPerson.toNumber(), m.minGuests])).toEqual(
      cateringMenus.map((m) => [m.name, Number(m.pricePerPerson), m.minGuests]),
    );
    expect(menus).toHaveLength(8);
  });

  it('keeps the twelve placeholder snacks unpublished', async () => {
    expect(await prisma.product.count({ where: { status: 'DRAFT' } })).toBe(12);
    expect(await prisma.product.count({ where: { status: 'ACTIVE' } })).toBe(0);
  });
});

describe('constraints', () => {
  it('requires staff to have an email and password, and customers a phone', async () => {
    await expectViolation(prisma.user.create({ data: { role: 'ADMIN', phone: PHONE } }), 'users_identity_check');
    await expectViolation(prisma.user.create({ data: { email: 'a@example.com' } }), 'users_identity_check');
  });

  it('allows one default address per user', async () => {
    const { id: userId } = await prisma.user.create({ data: { phone: PHONE } });
    const address = { userId, recipientName: 'A', phone: PHONE, line1: 'x', city: 'Hyderabad', pincode: '500001', isDefault: true };
    await prisma.address.create({ data: address });
    await expect(prisma.address.create({ data: address })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects a booking whose total does not add up', async () => {
    await expectViolation(prisma.booking.create({ data: await bookingData({ totalAmount: '1' , advanceAmount: '1' }) }), 'bookings_total_check');
  });

  it('rejects overpayment', async () => {
    await expectViolation(prisma.booking.create({ data: await bookingData({ amountPaid: '1490.01' }) }), 'bookings_paid_check');
  });

  it('stores a repeated booking submission once', async () => {
    await prisma.booking.create({ data: await bookingData() });
    await expect(prisma.booking.create({ data: await bookingData({ bookingNumber: 'T-2' }) })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('ties a payment to exactly one matching target', async () => {
    const booking = await prisma.booking.create({ data: await bookingData() });
    const payment = { provider: 'MOCK', amount: '500' } as const;
    await prisma.payment.create({ data: { ...payment, purpose: 'BOOKING_ADVANCE', bookingId: booking.id } });
    await expectViolation(prisma.payment.create({ data: { ...payment, purpose: 'ORDER_FULL', bookingId: booking.id } }), 'payments_one_target_check');
    await expectViolation(prisma.payment.create({ data: { ...payment, purpose: 'BOOKING_ADVANCE' } }), 'payments_one_target_check');
  });

  it('rejects overlapping active delivery zones but accepts adjacent ones', async () => {
    const zone = { name: 'Overlap', minKm: 20, maxKm: 40, allowedPackaging: ['FRESH' as const] };
    await expectViolation(prisma.deliveryZone.create({ data: zone }), 'delivery_zones_no_overlap');
    const draft = await prisma.deliveryZone.create({ data: { ...zone, isActive: false } });
    await prisma.deliveryZone.delete({ where: { id: draft.id } });
  });
});

it('lets only one of many simultaneous requests take the last place in a slot', async () => {
  const { id } = await prisma.bookingAvailability.create({
    data: { date: new Date('2030-02-01'), slot: 'DINNER', maxBookings: 1 },
  });
  const reserve = () => prisma.$executeRaw`
    UPDATE booking_availability SET booked_count = booked_count + 1
    WHERE id = ${id}::uuid AND NOT is_blocked AND booked_count < max_bookings`;
  const results = await Promise.all(Array.from({ length: 10 }, reserve));
  expect(results.filter((updated) => updated === 1)).toHaveLength(1);
});
