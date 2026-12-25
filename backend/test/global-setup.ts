import { execFileSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './env.js';

export default function setup() {
  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  execFileSync('npx', ['prisma', 'db', 'seed'], { env, stdio: 'pipe' });
}
