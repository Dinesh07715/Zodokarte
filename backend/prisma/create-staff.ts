import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../src/auth/password.js';
import { PrismaClient, UserRole } from '../src/generated/prisma/client.js';

/** Creates the first staff account. A SUPER_ADMIN adds everyone else under Admin, Staff. Nobody can register. */
const { values } = parseArgs({ options: { email: { type: 'string' }, role: { type: 'string', default: 'STAFF' } } });
const email = values.email?.toLowerCase();
const role = Object.values(UserRole).find((r) => r === values.role && r !== 'CUSTOMER');
const password = process.env.STAFF_PASSWORD ?? '';

if (!email?.includes('@') || !role || password.length < 12) {
  console.error('Usage: STAFF_PASSWORD=<12+ characters> npm run staff:create -- --email name@example.com --role STAFF|ADMIN|SUPER_ADMIN');
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
await prisma.user.create({ data: { email, role, passwordHash: await hashPassword(password) } });
await prisma.$disconnect();
console.log(`Created ${role} ${email}`);
