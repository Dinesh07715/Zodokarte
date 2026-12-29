import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { money } from '../common/response.js';
import type { Address, Prisma } from '../generated/prisma/client.js';
import { shownPurpose } from '../payments/payment-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CustomerPhotosService } from './customer-photos.service.js';
import type { AddressResponse, PaymentResponse, ProfileResponse, SaveAddressDto, SaveProfileDto } from './account.dto.js';

type Tx = Prisma.TransactionClient;
const MAX_ADDRESSES = 10;

const toAddress = (row: Address): AddressResponse => ({
  id: row.id,
  label: row.label ?? undefined,
  name: row.recipientName,
  phone: row.phone,
  addressLine: [row.line1, row.line2].filter(Boolean).join(', '),
  landmark: row.landmark ?? undefined,
  city: row.city,
  state: row.state ?? undefined,
  pincode: row.pincode,
  placeId: row.placeId ?? undefined,
  latitude: row.latitude?.toNumber(),
  longitude: row.longitude?.toNumber(),
  isDefault: row.isDefault,
});
const toColumns = ({ label, name, phone, addressLine, landmark, city, state, pincode, placeId, latitude, longitude }: SaveAddressDto) => ({
  label: label ?? null,
  recipientName: name,
  phone,
  line1: addressLine,
  line2: null,
  landmark: landmark ?? null,
  city,
  state: state ?? null,
  pincode,
  placeId: placeId ?? null,
  latitude: latitude ?? null,
  longitude: longitude ?? null,
});

/** What signed-in customers keep with us. Bookings and orders copy these details, so edits here never change them. */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: CustomerPhotosService,
  ) {}

  async getProfile(userId: string): Promise<ProfileResponse> {
    const [{ phone, googleEmail, profile }, photoUrl] = await Promise.all([this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } }), this.photos.find(userId)]);
    return { phone, googleEmail, name: profile?.fullName ?? null, email: profile?.contactEmail ?? null, photoUrl, canAddPhoto: this.photos.isConnected };
  }

  async saveProfile(userId: string, { name, email }: SaveProfileDto): Promise<ProfileResponse> {
    const data = { fullName: name, contactEmail: email ?? null };
    await this.prisma.customerProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return this.getProfile(userId);
  }

  listAddresses(userId: string): Promise<AddressResponse[]> {
    return this.list(this.prisma, userId);
  }

  addAddress(userId: string, dto: SaveAddressDto): Promise<AddressResponse[]> {
    return this.change(userId, async (tx) => {
      const existing = await tx.address.findMany({ where: { userId, deletedAt: null } });
      // Ordering to the same place again must not pile up copies.
      const { line1, city, pincode } = toColumns(dto);
      if (existing.some((a) => a.line1 === line1 && a.city === city && a.pincode === pincode)) return;
      if (existing.length >= MAX_ADDRESSES) {
        throw new ConflictException({ code: 'TOO_MANY_ADDRESSES', message: `You can save up to ${MAX_ADDRESSES} addresses. Please remove one first.` });
      }
      await tx.address.create({ data: { ...toColumns(dto), userId, isDefault: existing.length === 0 } });
    });
  }

  saveAddress(userId: string, id: string, dto: SaveAddressDto): Promise<AddressResponse[]> {
    return this.change(userId, async (tx) => {
      await this.assertOwn(tx, userId, id);
      await tx.address.update({ where: { id }, data: toColumns(dto) });
    });
  }

  makeDefault(userId: string, id: string): Promise<AddressResponse[]> {
    return this.change(userId, async (tx) => {
      await this.assertOwn(tx, userId, id);
      await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      await tx.address.update({ where: { id }, data: { isDefault: true } });
    });
  }

  removeAddress(userId: string, id: string): Promise<AddressResponse[]> {
    return this.change(userId, async (tx) => {
      const { isDefault } = await this.assertOwn(tx, userId, id);
      await tx.address.update({ where: { id }, data: { deletedAt: new Date(), isDefault: false } });
      const next = isDefault && (await tx.address.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: 'desc' } }));
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    });
  }

  async listPayments(customerId: string): Promise<PaymentResponse[]> {
    const payments = await this.prisma.payment.findMany({
      where: { OR: [{ booking: { customerId } }, { order: { customerId } }] },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { booking: { select: { bookingNumber: true, totalAmount: true, advanceAmount: true } }, order: { select: { orderNumber: true } } },
    });
    return payments.map((p) => ({
      reference: p.booking?.bookingNumber ?? p.order?.orderNumber ?? '',
      purpose: shownPurpose(p.purpose, p.booking),
      status: p.status,
      amount: money(p.amount),
      refundedAmount: money(p.refundedAmount),
      at: (p.paidAt ?? p.createdAt).toISOString(),
    }));
  }

  /** One change at a time per customer: keeps the limit and the single default exact. */
  private change(userId: string, apply: (tx: Tx) => Promise<void>): Promise<AddressResponse[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`address:${userId}`}))`;
      await apply(tx);
      return this.list(tx, userId);
    });
  }

  private async list(db: Tx, userId: string): Promise<AddressResponse[]> {
    const rows = await db.address.findMany({ where: { userId, deletedAt: null }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return rows.map(toAddress);
  }

  private async assertOwn(tx: Tx, userId: string, id: string): Promise<Address> {
    const address = await tx.address.findFirst({ where: { id, userId, deletedAt: null } });
    if (!address) throw new NotFoundException({ code: 'ADDRESS_NOT_FOUND', message: 'We could not find this address.' });
    return address;
  }
}
