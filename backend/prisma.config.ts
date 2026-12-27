import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * `migrate` takes a lock that belongs to one connection, which Neon's pooled address ("-pooler")
 * cannot keep: it then times out with P1002. The same database without the pooler can.
 */
const direct = (url: string) => url.replace(/(@ep-[^./]+)-pooler\./, '$1.');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // Not env(): `prisma generate` must work at build time without a database.
  datasource: { url: direct(process.env.DATABASE_URL ?? '') },
});
