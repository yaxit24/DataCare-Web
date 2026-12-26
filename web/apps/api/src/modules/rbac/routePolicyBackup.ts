/**
 * The Data Backup form's routes (desktop UT_BKP) and their policy, kept out of routePolicy.ts, which may not grow.
 * routePolicy.ts registers them with its own `route()` and spreads each list into the set it belongs to.
 */
export const BACKUP_POLICY = {
  form: 'Utilities/Backup',
  routes: [
    'GET /backup',
    'GET /backup/last',
    'POST /backup/restore/uploads',
    'PUT /backup/restore/uploads/:id',
    'GET /backup/restore/uploads/:id',
    'DELETE /backup/restore/uploads/:id',
    'POST /backup/restore/preview',
    'POST /backup/restore',
  ],
  /**
   * UT_BKP.cs:942-965, :1203-1210: Backup reads USER_SET FRM_PRINT under the caption Data Backup and answers "You Have
   * No Print Rights....." without it (G225). The checksum of the newest file (B275) belongs to the same button.
   */
  print: ['GET /backup', 'GET /backup/last'],
  /** B12: the check of a backup file before a restore only reads. */
  readPost: ['POST /backup/restore/preview'],
  /**
   * B12, UT_BKP.cs:1253-1273 (the hidden Restore): a restore deletes and rewrites the company's rows, so it is a delete,
   * not an update or a create (the same classification as the company reset and the data repair).
   */
  deletePost: ['POST /backup/restore'],
  /**
   * Administrator-only, refused with the desktop's Print-right text (utilityRefusal.ts). They carry no business scope:
   * the company comes from the signed-in session and from the archive, which must be that company's. The parts of the
   * file (B275) go to a temporary file of the server and change nothing of the company.
   */
  adminOnly: [
    'POST /backup/restore/uploads',
    'PUT /backup/restore/uploads/:id',
    'GET /backup/restore/uploads/:id',
    'DELETE /backup/restore/uploads/:id',
    'POST /backup/restore/preview',
    'POST /backup/restore',
  ],
} as const;
