import { Injectable } from '@nestjs/common';
import { Prisma, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GoogleIdentity } from './google-oauth.service.js';

const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Which customer a Google account belongs to. Only Google's own account id decides. An address that merely equals
 * a customer's contact email is no proof: they typed it themselves, so joining on it would let someone enter
 * another person's address and wait for them to sign in. Customers join the two by connecting Google while signed in.
 */
@Injectable()
export class GoogleAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The customer, created on first sign-in. null: this account may not sign in. */
  async signIn({ subject, email, name }: GoogleIdentity): Promise<User | null> {
    const where = { googleSubject: subject };
    const user =
      (await this.prisma.user.findUnique({ where })) ??
      (await this.prisma.user.create({ data: { ...where, googleEmail: email, profile: { create: { fullName: name, contactEmail: email } } } }).catch((error: unknown) => {
        if (!isDuplicate(error)) throw error;
        return this.prisma.user.findUniqueOrThrow({ where }); // Two sign-ins at once: the other one made it.
      }));
    if (user.role !== 'CUSTOMER' || user.status !== 'ACTIVE' || user.deletedAt) return null;
    return this.prisma.user.update({ where: { id: user.id }, data: { googleEmail: email, lastLoginAt: new Date() } });
  }

  /** Adds Google to a customer who is signed in. false: one of the two already belongs with something else. */
  async connect(userId: string, { subject, email }: GoogleIdentity): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const other = await tx.user.findUnique({ where: { googleSubject: subject }, include: { _count: { select: { bookings: true, orders: true, addresses: true } } } });
        if (other?.id === userId) return true;
        if (other) {
          // They pressed "Continue with Google" before connecting. An account that was never used makes way.
          const { bookings, orders, addresses } = other._count;
          if (other.phone || other.status !== 'ACTIVE' || other.deletedAt || bookings + orders + addresses > 0) return false;
          await tx.user.delete({ where: { id: other.id } });
        }
        const { count } = await tx.user.updateMany({ where: { id: userId, role: 'CUSTOMER', googleSubject: null }, data: { googleSubject: subject, googleEmail: email } });
        if (count === 0 && other) throw new NotConnected(); // Keeps the other account.
        return count === 1;
      });
    } catch (error) {
      if (error instanceof NotConnected || isDuplicate(error)) return false;
      throw error;
    }
  }
}

class NotConnected extends Error {}
