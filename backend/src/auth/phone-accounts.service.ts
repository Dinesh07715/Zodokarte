import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const inUse = () =>
  new ConflictException({ code: 'PHONE_IN_USE', message: 'This number already has an account. Sign in with the number to use it, or contact us to join the two.' });

/** The counterpart of connecting Google: a customer who signed in with Google adds their number, so that both open one account. */
@Injectable()
export class PhoneAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `phone` must have been proven with a code just now. */
  async connect(userId: string, phone: string): Promise<void> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const other = await tx.user.findUnique({ where: { phone }, include: { _count: { select: { bookings: true, orders: true, addresses: true } } } });
        if (other?.id === userId) return;
        if (other) {
          // They signed in with a code before adding the number. An account that was never used makes way.
          const { bookings, orders, addresses } = other._count;
          if (other.role !== 'CUSTOMER' || other.googleSubject || other.status !== 'ACTIVE' || other.deletedAt || bookings + orders + addresses > 0) throw inUse();
          await tx.user.delete({ where: { id: other.id } });
        }
        const { count } = await tx.user.updateMany({ where: { id: userId, role: 'CUSTOMER', phone: null }, data: { phone, phoneVerifiedAt: new Date() } });
        if (count === 0) throw new ConflictException({ code: 'PHONE_SET', message: 'Your account already has a mobile number. Please contact us to change it.' });
      });
    } catch (error) {
      // Somebody used the number, booked with it, or removed its account at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003', 'P2025'].includes(error.code)) throw inUse();
      throw error;
    }
  }
}
