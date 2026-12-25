import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { TEST_DATABASE_URL } from './env.js';

export default async function setup() {
  // Start from nothing, so migrations and the seed are tested too. env.ts has checked the name ends in _test.
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await client.end();

  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  execFileSync('npx', ['prisma', 'db', 'seed'], { env, stdio: 'pipe' });
}
