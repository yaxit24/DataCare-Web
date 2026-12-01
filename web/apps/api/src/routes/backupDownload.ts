import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { backupCompany, recordCompanyBackup } from '../modules/ops/backup.js';
import { prepareBackupDownload } from '../modules/ops/backupDownload.js';
import { loadBackupCompanyType } from '../modules/ops/backupFilename.js';
import { BackupTooLargeError, companyBackupMaxBytes } from '../modules/ops/backupLimits.js';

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

/**
 * Company → Data Backup, the Backup button (UT_BKP.cs:1198-1251): `GET /backup` hands the signed-in company's archive to
 * the browser as a download. The right is the caption's Print right (routePolicyBackup.ts). The size limit is read once,
 * when the API starts, and is the same one the restore routes use (modules/ops/backupLimits.ts): a company too large for
 * it is refused with 413 and nothing is recorded, instead of being handed a file that could not be restored.
 */
export function registerBackupDownloadRoute(
  app: FastifyInstance,
  deps: BackupDownloadRouteDeps,
): void {
  const { prisma, sess, requireAuth, filenameClock } = deps;
  const maxBytes = companyBackupMaxBytes();
  app.get(
    '/backup',
    { preHandler: requireAuth },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const session = sess(req);
      const filenameTime = filenameClock();
      try {
        const { serialized, filename } = await prepareBackupDownload(session.coYear ?? '', {
          now: () => filenameTime,
          maxBytes,
          generate: () => backupCompany(prisma, session.tenantId, session.coCode),
          loadCompanyType: () => loadBackupCompanyType(prisma, session.tenantId, session.coCode),
          // Record the completed v2 snapshot before response handoff. This proves generation and admission to the
          // download response; the browser/OS remains responsible for the physical save.
          record: (document) => recordCompanyBackup(prisma, document, session.sub),
        });
        return reply
          .header('content-type', 'application/json')
          .header('content-disposition', `attachment; filename="${filename}"`)
          .send(serialized);
      } catch (error) {
        if (error instanceof BackupTooLargeError)
          return reply.code(error.statusCode).send({
            error: error.code,
            message: error.message,
            limitBytes: error.limitBytes,
          });
        throw error;
      }
    },
  );
}
