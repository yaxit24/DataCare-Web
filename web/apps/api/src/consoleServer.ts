import { PrismaClient } from '@datacare/db';
import { createInterface } from 'node:readline/promises';
import { buildConsole } from './modules/console/app.js';
import { setOperator } from './modules/console/operators.js';

/**
 * Our own console (S5), a process of its own:
 *   node dist/consoleServer.js                     serves it on CONSOLE_HOST:CONSOLE_PORT (127.0.0.1:4100)
 *   node dist/consoleServer.js operator <name>     makes an operator or gives one a new password, read from stdin
 *   node dist/consoleServer.js operator-off <name> switches one off
 */
async function main() {
  const url = process.env.PLATFORM_DATABASE_URL?.trim();
  if (!url) throw new Error('PLATFORM_DATABASE_URL is not set (the role platform_user).');
  const db = new PrismaClient({ datasources: { db: { url } } });
  const [step, name = ''] = process.argv.slice(2);
  if (step === 'operator' || step === 'operator-off') {
    let password: string | null = null;
    if (step === 'operator') {
      const input = createInterface({ input: process.stdin });
      password = (await input[Symbol.asyncIterator]().next()).value ?? '';
      input.close();
    }
    await setOperator(db, name, password);
    console.log(step === 'operator' ? `${name} can sign in.` : `${name} is switched off.`);
    await db.$disconnect();
    return;
  }
  if (step) throw new Error(`unknown step ${step}`);
  const app = await buildConsole({
    db,
    logger: true,
    secureCookies: process.env.NODE_ENV === 'production',
  });
  await app.listen({
    host: process.env.CONSOLE_HOST?.trim() || '127.0.0.1',
    port: Number(process.env.CONSOLE_PORT ?? 4100),
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
