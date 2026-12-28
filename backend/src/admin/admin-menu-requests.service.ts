import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import type { AuthUser } from '../auth/access.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { bookingInclude, type PolicySnapshot } from '../bookings/booking.mapper.js';
import type { DecideMenuRequestDto } from '../bookings/bookings.dto.js';
import { changedDishes, menuRequestOf, strayChange, type MenuRequest } from '../bookings/menu-request.js';

const ZERO = new Prisma.Decimal(0);

/** Staff decide on the changes a customer asked for. Only this can alter the menu and price of a booking. */
@Injectable()
export class AdminMenuRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** May be decided again until payment is asked for: each time the booking starts from the original package. */
  async decide(user: AuthUser, bookingNumber: string, dto: DecideMenuRequestDto): Promise<void> {
    const isApproved = dto.decision === 'APPROVED';
    if (!isApproved && !dto.note) throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Tell the customer why the changes are not possible.' });
    await this.prisma.$transaction(async (tx) => {
      // Payments and status changes lock the booking too, so nobody pays while the price changes.
      await tx.$queryRaw`SELECT id FROM bookings WHERE booking_number = ${bookingNumber} FOR UPDATE`;
      const booking = await tx.booking.findUnique({ where: { bookingNumber }, include: bookingInclude });
      if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'We could not find this booking.' });
      const request = menuRequestOf(booking);
      if (!request) throw new ConflictException({ code: 'NO_MENU_REQUEST', message: 'The customer asked for no changes to this menu.' });
      if (booking.status !== 'PENDING') throw new ConflictException({ code: 'MENU_REQUEST_CLOSED', message: 'The menu can only be changed until you ask for payment or confirm the booking.' });

      if (request.isOwn && !isApproved) throw new ConflictException({ code: 'NO_PACKAGE', message: 'The customer chose these dishes, so there is no package to go back to. Change the dishes, or cancel the booking.' });

      const changes = isApproved ? dto.changes.map(({ dish, replacement }) => ({ dish, replacement: replacement ?? null })) : [];
      const stray = strayChange(request.package, changes);
      if (stray) throw new UnprocessableEntityException({ code: 'MENU_REQUEST_INVALID', message: `${stray.dish} is not a dish of this package, or is changed twice.` });
      const dishes = changedDishes(request.package, changes);
      if (dishes.length === 0) throw new UnprocessableEntityException({ code: 'MENU_EMPTY', message: 'Keep at least one dish.' });

      const before = booking.customizations.filter((line) => request.chargeIds.includes(line.id));
      const charges = (isApproved ? dto.charges : []).map(({ name, chargeType, price }) => {
        const unitPrice = new Prisma.Decimal(price);
        return { bookingId: booking.id, type: 'ADDON' as const, name, chargeType, unitPrice, totalPrice: chargeType === 'FLAT' ? unitPrice : unitPrice.mul(booking.guestCount) };
      });
      if (request.isOwn && charges.every((charge) => charge.unitPrice.isZero())) throw new UnprocessableEntityException({ code: 'PRICE_REQUIRED', message: 'Set the price of this menu: the dishes have none of their own.' });
      const sum = (lines: { chargeType: string; unitPrice: Prisma.Decimal }[], type: string) => lines.reduce((total, line) => (line.chargeType === type ? total.add(line.unitPrice) : total), ZERO);
      const pricePerPerson = booking.pricePerPerson.sub(sum(before, 'PER_PERSON')).add(sum(charges, 'PER_PERSON'));
      const additionalCharges = booking.additionalCharges.sub(sum(before, 'FLAT')).add(sum(charges, 'FLAT'));
      const totalAmount = pricePerPerson.mul(booking.guestCount).add(additionalCharges);
      if (totalAmount.lt(booking.amountPaid)) throw new ConflictException({ code: 'ALREADY_PAID_MORE', message: 'The customer has already paid more than this total. Refund the difference first.' });
      if (pricePerPerson.gte(1e8) || additionalCharges.gte(1e8) || totalAmount.gte(1e10)) throw new UnprocessableEntityException({ code: 'PRICE_TOO_HIGH', message: 'This total is too high. Please check the charges.' });

      await tx.bookingCustomization.deleteMany({ where: { id: { in: before.map((line) => line.id) } } });
      const added = await tx.bookingCustomization.createManyAndReturn({ data: charges, select: { id: true } });
      // Extras come after the package, and stay.
      await tx.bookingItem.deleteMany({ where: { bookingId: booking.id, sortOrder: { lt: request.package.length } } });
      await tx.bookingItem.createMany({ data: dishes.map((dish) => ({ ...dish, bookingId: booking.id })) });
      const decided: MenuRequest = {
        ...request,
        state: dto.decision,
        agreed: isApproved ? { changes, requirements: dto.requirements ?? null } : null,
        chargeIds: added.map((line) => line.id),
        note: dto.note ?? null,
        decidedAt: new Date().toISOString(),
      };
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          pricePerPerson,
          additionalCharges,
          totalAmount,
          advanceAmount: totalAmount,
          policySnapshot: { ...(booking.policySnapshot as PolicySnapshot), menuRequest: decided } satisfies PolicySnapshot,
        },
      });
      const shown = ({ state, agreed, note }: MenuRequest) => ({ state, agreed, note });
      await this.audit.record(tx, user, {
        action: 'booking.menu_decided',
        entityType: 'booking',
        entityId: bookingNumber,
        before: { ...shown(request), totalAmount: booking.totalAmount },
        after: { ...shown(decided), charges: charges.map(({ name, chargeType, unitPrice }) => ({ name, chargeType, unitPrice })), totalAmount },
      });
      await this.notifications.queue(tx, isApproved ? 'booking.menu_approved' : 'booking.menu_rejected', { bookingId: booking.id }, { note: dto.note });
    });
  }
}
