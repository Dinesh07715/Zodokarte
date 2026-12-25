import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { loadDemoData } from './demo-data.js';

const url = process.env.DATABASE_URL ?? '';
// NODE_ENV alone is easy to forget, so the database must also be on this machine.
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(URL.parse(url)?.hostname ?? '')) {
  console.error('Refusing: demo data contains invented limits, prices and terms. It is only for a local database.');
  process.exit(1);
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
await loadDemoData(prisma);
await prisma.$disconnect();
console.log('Demo data loaded: online booking and snack ordering are open with INVENTED limits, products, prices, distances and terms.');
