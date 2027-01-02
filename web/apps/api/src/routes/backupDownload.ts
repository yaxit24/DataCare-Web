import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  lastCompanyBackup,
  recordCompanyBackup,
  streamCompanyBackup,
} from '../modules/ops/backup.js';
import { startBackupDownload } from '../modules/ops/backupDownload.js';
import { loadBackupCompanyType } from '../modules/ops/backupFilename.js';

interface BackupDownloadRouteDeps {
  prisma: any;
  sess: (req: FastifyRequest) => { tenantId: string; coCode: string; coYear?: string; sub: string };
  requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /**
   * The clock the file name is made from (UT_BKP.cs:1216-1248 takes the shop PC's `Now`). The app passes the API
   * process's own clock, as it did when this route was in `app.ts`; the business-clock guard keeps `new Date()` out of
   * the route files.
   */
  filenameClock: () => Date;
}

/** Each running backup keeps a database connection for as long as its download takes. */
export const MOST_AT_ONCE = 3;
/**
 * Backups of one shop at once, inside MOST_AT_ONCE. Where many shops share the server (APP_MODE=saas) one, so one shop's
 * backups wait for each other and not for the other shops'; a shop of its own (single) may use every place.
 */
export const backupsPerShop = (env: Record<string, string | undefined>): number =>
  env.APP_MODE?.trim() === 'saas' ? 1 : MOST_AT_ONCE;

/** The backups being made: one per company, `mostPerShop` per shop, MOST_AT_ONCE in all. */
export class BackupDownloadSlots {
  private readonly running = new Set<string>();
  private readonly perShop = new Map<string, number>();

  constructor(private readonly mostPerShop: number = backupsPerShop(process.env)) {}

  /** A place for this company's backup, or the sentence that refuses it. */
  take(tenantId: string, coCode: string): { release: () => void } | { refused: string } {
    const company = JSON.stringify([tenantId, coCode]);
    const ofShop = this.perShop.get(tenantId) ?? 0;
    if (this.running.has(company))
      return {
        refused:
          'A backup of this company is already being made. Wait until it has finished, then try again.',
      };
    if (this.running.size >= MOST_AT_ONCE)
      return { refused: 'Other backups are being made now. Try again in a few minutes.' };
    if (ofShop >= this.mostPerShop)
      return {
        refused:
          'Another backup of this shop is being made. Wait until it has finished, then try again.',
      };
    this.running.add(company);
    this.perShop.set(tenantId, ofShop + 1);
    let released = false;
    return {
      release: () => {
        if (released) return;
        released = true;
        this.running.delete(company);
        const left = (this.perShop.get(tenantId) ?? 1) - 1;
        if (left > 0) this.perShop.set(tenantId, left);
        else this.perShop.delete(tenantId);
      },
    };
  }
}

/**
 * Company → Data Backup, the Backup button (UT_BKP.cs:1198-1251): `GET /backup` hands the signed-in company's archive to
 * the browser as a download, written while it is read from the database (B275), so there is no size at which a company
 * cannot be backed up. The right is the caption's Print right (routePolicyBackup.ts). `GET /backup/last` answers which file
 * was made last: the screen compares it before and after, and shows its checksum, which a repair by the server command
 * asks for (src/data-refresh.ts).
 */
export function registerBackupDownloadRoute(
  app: FastifyInstance,
  deps: BackupDownloadRouteDeps,
): void {
  const { prisma, sess, requireAuth, filenameClock } = deps;
  const slots = new BackupDownloadSlots();
  app.get(
    '/backup',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const session = sess(req);
      const slot = slots.take(session.tenantId, session.coCode);
      if ('refused' in slot)
        return reply.code(409).send({ error: 'backup-running', message: slot.refused });
      let finished: Promise<unknown> | undefined;
      try {
        const filenameTime = filenameClock();
        const download = await startBackupDownload(session.coYear ?? '', {
          now: () => filenameTime,
          generate: (write) => streamCompanyBackup(prisma, session.tenantId, session.coCode, write),
          loadCompanyType: () => loadBackupCompanyType(prisma, session.tenantId, session.coCode),
          // Recorded once every row has been taken and before the last line, without which the file is not accepted
          // anywhere. This proves generation and handing out; the browser/OS remains responsible for the physical save.
          record: (run) => recordCompanyBackup(prisma, run, session.sub),
        });
        finished = download.finished;
        return reply
          .header('content-type', 'application/gzip')
          .header('content-disposition', `attachment; filename="${download.filename}"`)
          .header('cache-control', 'no-store')
          .send(download.stream);
      } finally {
        void (finished ?? Promise.resolve()).then((failure) => {
          slot.release();
          if (failure)
            req.log.error({ err: failure }, 'backup download ended before it was complete');
        });
      }
    },
  );
  app.get('/backup/last', { preHandler: requireAuth }, async (req: FastifyRequest) => {
    const session = sess(req);
    return { last: await lastCompanyBackup(prisma, session.tenantId, session.coCode) };
  });
}
