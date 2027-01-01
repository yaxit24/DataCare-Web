import { PrismaClient } from '@datacare/db';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { buildApp } from './app.js';
import { resolveRuntimeConfig } from './modules/ops/runtimeConfig.js';
import { seedDemo } from './modules/ops/demoSeed.js';
import { warmPostingMetadata } from './modules/posting/posting.js';

async function main() {
  const config = resolveRuntimeConfig();
  const prisma = new PrismaClient();
  const app = await buildApp({
    prisma,
    secret: config.jwtSecret,
    logger: config.logger,
    secureCookies: config.secureCookies,
    defaultTenantId: config.tenantId,
    allowTenantHeader: config.allowTenantHeader,
    edition: config.edition,
    mode: config.mode,
    signUp: config.signUp,
    signUpLimits: config.signUpLimits,
    trustProxy: process.env.TRUST_PROXY?.trim() || undefined,
  });
  // One catalog query now, so no posting or numbering transaction queries information_schema (N53). If the
  // database is not reachable yet, start anyway as before: the first posting then loads the catalog once.
  await warmPostingMetadata(prisma).then(
    (tables) => console.log(`[datacare-api] schema catalog warmed: ${tables} tables`),
    (error) => console.warn('[datacare-api] schema catalog not warmed:', error.message),
  );
  if (!config.isProduction) {
    const harness = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/test-harness.html');
    app.get('/', async (_req, reply) =>
      reply
        .type('text/html')
        .header('Content-Security-Policy', "default-src 'self' 'unsafe-inline'")
        .send(readFileSync(harness, 'utf8')),
    );
    await seedDemo(prisma, config).catch((error) => console.warn('[seed] skipped:', error.message));
  }
  await app.listen({ port: config.port, host: '0.0.0.0' });
  console.log(
    `[datacare-api] http://localhost:${config.port}  ${
      config.isProduction ? '' : '(visual test harness at /)'
    }`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
