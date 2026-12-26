/** A refusal of a restore, or of the file sent for it, with a text the operator can act on. */
export class BackupRestoreError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'BackupRestoreError';
  }
}
