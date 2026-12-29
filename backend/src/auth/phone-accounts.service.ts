import { ConflictException, Injectable } from '@nestjs/common';
import { moveCart } from '../cart/move-cart.js';
import { Prisma, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpSender } from './otp-sender.js';

const inUse = () =>
  new ConflictException({ code: 'PHONE_IN_USE', message: 'This number cannot be used here. Please contact us.' });
const history = { _count: { select: { bookings: true, orders: true, addresses: true } } };
const isUnused = ({ _count: { bookings, orders, addresses } }: { _count: { bookings: number; orders: number; addresses: number } }) => bookings + orders + addresses === 0;

/** The counterpart of connecting Google: a customer who signed in with Google adds their number, so that both open one account. */
@Injectable()
export class PhoneAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: OtpSender,
  ) {}

  /** Before a booking or order. Where no code can be sent, nobody could prove a number, so the typed one has to do. */
  async assertProven(userId: string): Promise<void> {
    const { phone } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { phone: true } });
    if (phone || !Object.values(await this.codes.ways()).includes(true)) return;
    throw new ConflictException({ code: 'PHONE_NEEDED', message: 'Please verify your mobile number first.' });
  }

  exists = async (id: string): Promise<boolean> => (await this.prisma.user.count({ where: { id } })) > 0;

  /**
   * `phone` must have been proven with a code just now. Whoever does this has shown that both are theirs, so of
   * two accounts the one that was never used makes way. Where that cannot be, they continue in the account of the
   * number, as if they had signed in with it. Returns the account to continue in.
   */
  async connect(userId: string, phone: string): Promise<User> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const own = await tx.user.findUniqueOrThrow({ where: { id: userId }, include: { ...history, cart: true, profile: true } });
        if (own.phone === phone) return own;
        if (own.phone) throw new ConflictException({ code: 'PHONE_SET', message: 'Your account already has a mobile number. Please contact us to change it.' });
        const other = await tx.user.findUnique({ where: { phone }, include: { ...history, profile: true } });
        if (other) {
          if (other.role !== 'CUSTOMER' || other.status !== 'ACTIVE' || other.deletedAt) throw inUse();
          if (other.googleSubject || (!isUnused(other) && !isUnused(own))) {
            // Both stay as they are: it has another Google account, or each has a history. Only the cart comes along.
            if (own.cart) await moveCart(tx, own.cart, other.id);
            return tx.user.update({ where: { id: other.id }, data: { lastLoginAt: new Date() } });
          }
          if (!isUnused(other)) {
            // A customer we know, who came with Google for the first time: back to their own bookings.
            if (own.cart) await moveCart(tx, own.cart, other.id);
            await tx.user.delete({ where: { id: own.id } });
            if (own.profile?.fullName) await tx.customerProfile.updateMany({ where: { userId: other.id, fullName: null }, data: { fullName: own.profile.fullName } });
            return tx.user.update({
              where: { id: other.id, AND: { googleSubject: null, status: 'ACTIVE' } },
              data: { googleSubject: own.googleSubject, googleEmail: own.googleEmail, phoneVerifiedAt: other.phoneVerifiedAt ?? new Date(), lastLoginAt: new Date() },
            });
          }
          await tx.user.delete({ where: { id: other.id } });
        }
        return tx.user.update({ where: { id: userId, AND: { role: 'CUSTOMER', phone: null } }, data: { phone, phoneVerifiedAt: new Date() } });
      });
    } catch (error) {
      // Somebody used the number, booked with it, or removed its account at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003', 'P2025'].includes(error.code)) throw inUse();
      throw error;
    }
  }
}
