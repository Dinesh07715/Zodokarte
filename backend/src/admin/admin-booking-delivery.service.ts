import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/access.js';
import { deliveryLine, type PolicySnapshot } from '../bookings/booking.mapper.js';
import { money } from '../common/response.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

/** A booking whose distance nobody knew has no delivery charge. Staff add it before they ask for the payment. */
@Injectable()
export class AdminBookingDeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async setCharge(user: AuthUser, bookingNumber: string, amount: string): Promise<void> {
    const charge = new Prisma.Decimal(amount);
    await this.prisma.$transaction(async (tx) => {
      // Payments and status changes lock the booking too, so nobody pays while the price changes.
      await tx.$queryRaw`SELECT id FROM bookings WHERE booking_number = ${bookingNumber} FOR UPDATE`;
      const booking = await tx.booking.findUnique({ where: { bookingNumber } });
      if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'We could not find this booking.' });
      const snapshot = booking.policySnapshot as PolicySnapshot;
      // What was agreed with the customer is never priced again.
      if (snapshot.delivery?.charge !== null) throw new ConflictException({ code: 'DELIVERY_AGREED', message: 'The delivery of this booking already has its price.' });
      if (booking.status !== 'PENDING') throw new ConflictException({ code: 'DELIVERY_CLOSED', message: 'The delivery charge can only be set until you ask for payment or confirm the booking.' });
      const additionalCharges = booking.additionalCharges.add(charge);
      const totalAmount = booking.totalAmount.add(charge);
      if (additionalCharges.gte(1e8) || totalAmount.gte(1e10)) throw new UnprocessableEntityException({ code: 'PRICE_TOO_HIGH', message: 'This total is too high. Please check the charge.' });
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          additionalCharges,
          totalAmount,
          advanceAmount: totalAmount,
          policySnapshot: { ...snapshot, delivery: { ...snapshot.delivery, charge: money(charge) } } satisfies PolicySnapshot,
          customizations: { create: deliveryLine(charge) },
        },
      });
      await this.audit.record(tx, user, { action: 'booking.delivery_charged', entityType: 'booking', entityId: bookingNumber, before: { charge: null, totalAmount: booking.totalAmount }, after: { charge, totalAmount } });
    });
  }
}
