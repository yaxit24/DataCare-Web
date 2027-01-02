import { PrismaClient } from '@datacare/db';
import {
  DataRefreshCommandError,
  parseDataRefreshArgs,
  runDataRefreshCommand,
} from './modules/utilities/dataRefreshCommand.js';
// The server command that keeps Data Refresh's checks and repairs (modules/utilities/dataRefreshCommand.ts); run on the
// server itself, with the service's own database credentials from the environment. No network route reaches it.
const prisma = new PrismaClient();
try {
  process.exitCode = await runDataRefreshCommand(
    prisma,
    parseDataRefreshArgs(process.argv.slice(2)),
    process.env,
    (line) => console.log(line),
  );
} catch (error) {
  if (!(error instanceof DataRefreshCommandError) && (error as Error)?.name !== 'RepairError')
    throw error;
  console.error(`data-refresh: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
