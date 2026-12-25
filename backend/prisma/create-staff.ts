import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../src/auth/password.js';
import { PrismaClient, UserRole } from '../src/generated/prisma/client.js';

/**
 * Creates the first staff account. A SUPER_ADMIN adds everyone else under Admin, Staff. Nobody can register.
 * With --reset: a new password for an existing account, for an owner who is locked out.
 */
const { values } = parseArgs({ options: { email: { type: 'string' }, role: { type: 'string', default: 'STAFF' }, reset: { type: 'boolean', default: false } } });
const email = values.email?.toLowerCase();
const role = Object.values(UserRole).find((r) => r === values.role && r !== 'CUSTOMER');
const password = process.env.STAFF_PASSWORD ?? '';

if (!email?.includes('@') || !role || password.length < 12) {
  console.error('Usage: STAFF_PASSWORD=<12+ characters> npm run staff:create -- --email name@example.com --role STAFF|ADMIN|SUPER_ADMIN\n   or: STAFF_PASSWORD=<12+ characters> npm run staff:create -- --email name@example.com --reset');
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const passwordHash = await hashPassword(password);
if (values.reset) {
  const account = { email, role: { not: UserRole.CUSTOMER }, deletedAt: null };
  const [{ count }] = await prisma.$transaction([
    prisma.user.updateMany({ where: account, data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null } }),
    prisma.session.updateMany({ where: { user: account, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  console.log(count ? `New password set for ${email}. All their sessions were ended.` : `No staff account has the address ${email}.`);
  if (!count) process.exitCode = 1;
} else {
  await prisma.user.create({ data: { email, role, passwordHash } });
  console.log(`Created ${role} ${email}`);
}
await prisma.$disconnect();
