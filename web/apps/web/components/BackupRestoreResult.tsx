'use client';
import { abandonEntries } from '../lib/keptScreens';

export interface RestoreResult {
  runId: string;
  company: string;
  restored: number;
  cleared: number;
  archived: number;
  keptSecrets: number;
  tenantConfig: { loaded: Record<string, number>; kept: string[] };
}

const COMPLETE = 'Restore Process Complete.'; // the Backup button's "Backup Process Complete." (UT_BKP.cs:1250)
const count = (n: number) => n.toLocaleString('en-IN');

/** What a restore did, and the reload that every screen needs after it (components/BackupRestorePanel.tsx). */
export function BackupRestoreResult({ result }: { result: RestoreResult }) {
  return (
    <div data-testid="backup-restore-result">
      <p className="msg ok" role="status">
        {COMPLETE}
      </p>
      <p>
        Company {result.company}: {count(result.restored)} rows restored in place of{' '}
        {count(result.cleared)}. The replaced rows are in the protected archive (restore run{' '}
        {result.runId}); {result.keptSecrets} password(s) and key(s) were kept. Reload the page
        before you continue.
      </p>
      <button
        type="button"
        className="ghost"
        onClick={() => {
          abandonEntries();
          window.location.reload();
        }}
      >
        Reload
      </button>
    </div>
  );
}
