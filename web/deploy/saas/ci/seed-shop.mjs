// Test site only: makes one shop's company, books and the user `admin` through the same path as the demo seed
// (apps/api/src/modules/ops/demoSeed.ts), as app_user, under row security. Read on standard input by seed-shop.sh inside
// the api image; the tenant and the password come from the environment (SEED_TENANT, SEED_PASSWORD).
// TODO(S2): once the sign-up is in, the CI job makes its shop through the sign-up instead and this file goes.
import { PrismaClient } from '@datacare/db';
import { seedDemo } from 'file:///repo/apps/api/dist/modules/ops/demoSeed.js';

const tenant = process.env.SEED_TENANT;
const password = process.env.SEED_PASSWORD;
if (!tenant || !password) throw new Error('SEED_TENANT and SEED_PASSWORD are required');

const prisma = new PrismaClient();
try {
  await seedDemo(prisma, { seedDemo: true, demoPassword: password, demoTenant: tenant });
} finally {
  await prisma.$disconnect();
}
